# Publicar o sistema web

Um servidor Linux com Docker roda tudo. O Caddy atende o domínio com HTTPS automático
(Let's Encrypt), serve o sistema web e encaminha `/api`, `/_` e `/backend` para o PocketBase.
PocketBase e o serviço de visão não ficam expostos na internet.

## O que é preciso

- Um servidor (VPS) Linux com Docker e Docker Compose, 2 vCPU e 4 GB de RAM ou mais
  (o serviço de visão usa um modelo de recorte de imagem).
- Um domínio ou subdomínio, por exemplo `dealsys.suaempresa.com.br`, com um registro DNS do
  tipo A apontando para o IP do servidor.
- Portas 80 e 443 liberadas no firewall do servidor.
- Se o Dealernet só aceitar conexões de IPs conhecidos (ou só pela VPN), peça para liberar o
  IP do servidor.

## Primeira publicação

```bash
git clone <repositório> dealsys && cd dealsys
cp producao.env.example producao.env      # preencha DOMINIO e EMAIL_ACME
docker compose -f docker-compose.producao.yml --env-file producao.env up -d --build
```

Em 1 a 2 minutos o certificado é emitido e o sistema abre em `https://DOMINIO`.

Crie o administrador do PocketBase (painel em `https://DOMINIO/_/`):

```bash
docker compose -f docker-compose.producao.yml --env-file producao.env \
  exec pocketbase pocketbase superuser upsert seu@email.com.br 'SENHA-FORTE' --dir /pb/pb_data
```

No sistema, configure como no ambiente de testes: empresas (com o "Código no DMS"),
usuários e a tela **Integração Dealernet** (endereço, usuário e senha do webservice de
**produção**).

## Servidor que já tem nginx (outros sites nas portas 80/443)

Caso do `dealservices.dealsys.com.br` (191.252.38.85). O sistema sobe numa porta local (8095)
e o nginx do servidor encaminha o domínio para ela; os outros sites não são alterados.

```bash
docker compose -f docker-compose.producao.yml -f docker-compose.atras-nginx.yml \
  --env-file producao.env up -d --build
sudo cp deploy/nginx-dealservices.conf /etc/nginx/sites-available/dealservices.dealsys.com.br
sudo ln -s /etc/nginx/sites-available/dealservices.dealsys.com.br /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d dealservices.dealsys.com.br      # HTTPS + redirecionamento
```

Nos comandos de atualização e de criar o administrador, use os mesmos dois `-f`.

## Banco em outro servidor (como está hoje)

- **191.252.38.85** (site): nginx do servidor → Caddy (sistema web) → serviço `pocketbase`, que
  aqui é só um túnel SSH (`deploy/tunel`), sem dados.
- **191.252.200.223** (banco): PocketBase em `/opt/dealservices-banco`, escutando só em
  `127.0.0.1:8090`. Nenhuma porta nova aberta na internet.
- O túnel usa a chave `/opt/dealservices/tunel/id_ed25519` (servidor do site) e o usuário
  `tunel` do servidor do banco, que não tem shell, só aceita conexão vinda do 191.252.38.85 e
  só encaminha para `127.0.0.1:8090`.

No servidor do site, todos os comandos usam os três arquivos:

```bash
F="-f docker-compose.producao.yml -f docker-compose.atras-nginx.yml -f docker-compose.banco-remoto.yml --env-file producao.env"
docker compose $F up -d --no-build
```

No servidor do banco (`cd /opt/dealservices-banco`):

```bash
docker compose --env-file producao.env up -d          # subir/atualizar o banco
docker exec dealsys-banco-pocketbase-1 pocketbase superuser upsert email 'SENHA' --dir /pb/pb_data
docker run --rm -v dealsys-banco_pocketbase_data:/d:ro -v /opt/dealservices-banco/backups:/b \
  alpine tar czf /b/pb_data-$(date +%Y%m%d-%H%M).tgz -C /d .   # backup
```

Hooks e migrações rodam no PocketBase do servidor do banco: atualização de backend é lá
(`docker load` da imagem nova + `up -d`). Atualização do sistema web é no servidor do site.

**Voltar o banco para o servidor do site** (o banco antigo continua guardado no volume
`dealsys_pocketbase_data` do 191.252.38.85): rode o `up -d --no-build` sem o terceiro arquivo.

## Atualizar

```bash
git pull
docker compose -f docker-compose.producao.yml --env-file producao.env up -d --build
```

As migrações do banco rodam sozinhas ao iniciar. Os dados ficam nos volumes do Docker e não
se perdem na atualização.

Antes de atualizar quando houver migração nova:

1. Faça uma cópia do banco:
   `docker run --rm -v dealsys_pocketbase_data:/d:ro -v /opt/dealservices/backups:/b alpine tar czf /b/pb_data-$(date +%Y%m%d-%H%M).tgz -C /d .`
2. Guarde a imagem atual para poder voltar: `docker tag dealsys/pocketbase:latest dealsys/pocketbase:anterior`.
3. Só rode `docker image prune` depois de conferir `https://DOMINIO/api/health`.

Migração que falha não altera o banco (roda em transação), mas o PocketBase fica reiniciando
até subir uma versão que funcione: volte com `docker tag dealsys/pocketbase:anterior
dealsys/pocketbase:latest` e `up -d --no-build`.

## Backup

No painel do PocketBase (`/_/` › Settings › Backups) ative o backup automático diário e,
de preferência, envio para um armazenamento S3. Teste a restauração ao menos uma vez.

## Já feito automaticamente

- HTTPS com renovação automática e redirecionamento de http para https.
- Cache longo para os arquivos versionados do build e sem cache para `index.html` e `sw.js`
  (cada publicação chega a todos sem precisar limpar o navegador).
- O IP real do cliente (gravado nas assinaturas) vem do proxy (`ATRAS_DE_PROXY=1`).
- O endereço público vai para o PocketBase (links e e-mails).
- A câmera do navegador funciona, porque exige HTTPS.

## Ainda falta (depende de vocês)

- **E-mail:** configure o SMTP no painel do PocketBase (Settings › Mail settings). Hoje o
  SMTP do Dealernet de homologação falha e o envio por e-mail usa o do sistema.
- **WhatsApp:** os tokens da API do WhatsApp (`WHATSAPP_API_TOKEN`,
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`), quando houver contrato.
- **Política de privacidade:** uma página pública (as lojas de aplicativo exigem o link).

# Publicar o aplicativo (Android e iOS)

O passo a passo está no README do projeto `dealsys-mobile`. Ele depende de o sistema web já
estar publicado com HTTPS, porque o app de loja só fala com `https://DOMINIO`.
