# Deal Services — Oficina Digital SaaS 🚗⚡

Sistema SaaS web e mobile (Progressive Web App - PWA) completo para gestão de pós-venda automotivo, recepção veicular e oficina digital inteligente.

O projeto foi projetado com foco em agilidade na pista/oficina (consultor técnico com tablet/smartphone ou mecânico no box), oferecendo recepção com checklist visual inteligente, quadro kanban em tempo real, orçamentos com aprovação com 1 clique via WhatsApp (com geração de PDF), operação offline resiliente (Service Worker + IndexedDB) e integração bidirecional com o DMS **Dealernet Workflow**.

---

## 📑 Índice

1. [Visão Geral e Funcionalidades](#-visão-geral-e-funcionalidades)
2. [Stack Tecnológica](#-stack-tecnológica)
3. [Estrutura de Pastas](#-estrutura-de-pastas)
4. [Como Rodar Localmente (VS Code / Visual Studio)](#-como-rodar-localmente-vs-code--visual-studio)
5. [Configuração de Variáveis de Ambiente](#-configuração-de-variáveis-de-ambiente)
6. [Scripts Disponíveis](#-scripts-disponíveis)
7. [Credenciais de Demonstração (Demo)](#-credenciais-de-demonstração-demo)
8. [Arquitetura do Backend (PocketBase / Skip Cloud)](#-arquitetura-do-backend-pocketbase--skip-cloud)
9. [Endpoints Customizados sob `/backend/v1/`](#-endpoints-customizados-sob-backendv1)
10. [Fluxo de Trabalho Sugerido e Conexão GitHub](#-fluxo-de-trabalho-sugerido-e-conexão-github)

---

## 🎯 Visão Geral e Funcionalidades

- **Multi-empresa / Multi-tenant**: isolamento de dados por empresa (`empresa_id`), permitindo gerenciar redes de concessionárias ou oficinas independentes.
- **Recepção com Checklist Inteligente**:
  - Registro ágil de cliente e veículo (com formatação de placa Mercosul/antiga e telefone).
  - Inspeção visual de itens (avaria, atenção, ok), registro de quilometragem e fotos de avarias.
  - Planos de manutenção preventiva integrados (revisões de 10k, 20k, 40k, 60k km).
- **Oficina Digital Kanban**:
  - Acompanhamento visual em colunas: *Recepção*, *Aguardando Orçamento*, *Aguardando Aprovação*, *Aprovado*, *Em Execução*, *Aguardando Peças*, *Controle de Qualidade*, *Concluído* e *Entregue*.
  - Atualização em tempo real via PocketBase Realtime Subscriptions (`useRealtime`).
- **Orçamentos com Aprovação via WhatsApp**:
  - Composição de itens por serviços (mão de obra), peças e kits preventivos.
  - Disparo de mensagem no WhatsApp com link seguro de aprovação (`/o/:id?token=...`).
  - Geração de proposta em HTML/PDF pronta para impressão no endpoint `/backend/v1/orcamento/{id}/pdf`.
  - Página pública de aprovação com aprovação/recusa em 1 clique e justificativa.
- **Catálogo Inteligente**:
  - Gestão de serviços, peças (com código OEM, fabricante e estoque mínimo) e kits de revisão combinados.
- **Modo Offline Resiliente (PWA)**:
  - Fila de sincronização offline (`offlineSync.ts`) usando `IndexedDB`.
  - Service Worker registrado para funcionamento offline e instalação em smartphones/tablets.
  - Sincronização automática em lote quando a conexão for restabelecida via `/backend/v1/sincronizar`.
- **Integração Dealernet Workflow DMS**:
  - Enfileiramento automático de eventos (O.S. criada, O.S. atualizada, O.S. aprovada, cliente criado, veículo criado).
  - Envio e recebimento bidirecional via API REST com suporte a tokens/headers de autorização (`X-API-Key`, `X-Concessionaria`).
  - Monitoramento de fila, reprocessamento de falhas e logs detalhados de requisição/resposta.

---

## 🛠️ Stack Tecnológica

### Frontend
- **React 19** + **TypeScript**
- **Vite 8** (bundler ultrarrápido)
- **Tailwind CSS v3** + **Tailwind Animate**
- **shadcn/ui** (biblioteca completa de componentes acessíveis sobre Radix UI)
- **React Router Dom v7** (navegação SPA)
- **React Hook Form** + **Zod** (validações)
- **Sonner** & **Lucide React** (notificações e ícones)
- **Recharts** (dashboards e métricas)
- **PocketBase SDK (`pocketbase ~0.26.9`)**

### Backend
- **PocketBase (Skip Cloud)**: backend em Go embarcado com banco de dados SQLite, sistema de autenticação, controle de permissões (Rules), Realtime WebSocket e storage de arquivos.
- **JS Migrations (`pocketbase/migrations/`)**: schema versionado declarativamente.
- **pb_hooks (`pocketbase/hooks/`)**: rotas e hooks acionados por eventos do banco ou chamadas HTTP sob `/backend/v1/`.

---

## 📁 Estrutura de Pastas

```
├── pocketbase/
│   ├── hooks/                     # Regras de negócio do backend (pb_hooks)
│   │   ├── gerar_pdf.js           # Rota GET /backend/v1/orcamento/{id}/pdf
│   │   ├── integracao_dispatch.js # Hooks acionados ao criar/alterar OS, clientes e veículos
│   │   ├── integracao_webhook.js  # Rota POST /backend/v1/integracao/receber (DMS -> Oficina)
│   │   ├── integracao_worker.js   # Rota POST /backend/v1/integracao/enviar (Fila -> DMS / Ping)
│   │   ├── sincronizar_offline.js # Rota POST /backend/v1/sincronizar (Lote offline do PWA)
│   │   ├── whatsapp_send.js       # Rota POST /backend/v1/whatsapp/send (Disparo ou link wa.me)
│   │   └── whatsapp_webhook.js    # Rota GET/POST /backend/v1/whatsapp/webhook (Meta Cloud API)
│   └── migrations/                # Migrações versionadas do PocketBase
│       ├── 0001_create_schema.js  # Coleções base (empresas, users, clientes, veiculos, os, pecas, etc.)
│       ├── 0002_seed_demo_data.js # Carga inicial de dados de demonstração
│       ├── 0003_create_catalogo.js# Coleções do catálogo de peças, serviços e kits
│       └── 0004_create_integracoes.js # Fila, logs e configurações do Dealernet Workflow
├── public/                        # Arquivos públicos, ícones, manifest.json e Service Worker (sw.js)
├── src/
│   ├── components/                # Componentes compartilhados
│   │   ├── Layout.tsx             # Shell da aplicação (Sidebar, Topbar, seleção de empresa, status offline)
│   │   └── ui/                    # Primitivas shadcn/ui (Button, Card, Dialog, Table, Tabs, etc.)
│   ├── contexts/
│   │   └── AuthContext.tsx        # Contexto de autenticação, sessão do PocketBase e empresa ativa
│   ├── hooks/
│   │   ├── use-mobile.tsx         # Detecção responsiva de dispositivos móveis
│   │   ├── use-realtime.ts        # Hook para realtime subscriptions de coleções PocketBase
│   │   └── use-toast.ts           # Hook de notificações toast
│   ├── lib/
│   │   ├── formatters.ts          # Utilitários de formatação (moeda BRL, placa, telefone, datas)
│   │   ├── pocketbase/
│   │   │   ├── client.ts          # Instância inicializada do PocketBase SDK
│   │   │   ├── errors.ts          # Tratamento padronizado de erros da API
│   │   │   └── schema.json        # Espelho descritivo das coleções
│   │   └── utils.ts               # Auxiliar `cn()` para fusão de classes Tailwind
│   ├── pages/                     # Telas principais da aplicação
│   │   ├── Index.tsx              # Dashboard de métricas, OS em aberto e gráficos
│   │   ├── Recepcao.tsx           # Check-in de veículos, checklist visual e abertura de O.S.
│   │   ├── Oficina.tsx            # Kanban operacional da oficina em tempo real
│   │   ├── Orcamentos.tsx         # Gestão de orçamentos, cálculo de itens e envio WhatsApp
│   │   ├── Catalogo.tsx           # Catálogo de peças, serviços e kits preventivos
│   │   ├── Clientes.tsx           # Cadastro e histórico de clientes e veículos
│   │   ├── Integracao.tsx         # Configuração e monitoramento do Dealernet Workflow
│   │   ├── AprovacaoPublica.tsx   # Página pública de aprovação de orçamento pelo cliente
│   │   ├── Login.tsx              # Autenticação e troca de conta
│   │   └── NotFound.tsx           # Rota 404
│   ├── services/                  # Camadas de serviço frontend
│   │   ├── catalogo.ts            # Operações de catálogo e montagem de kits
│   │   ├── integracao.ts          # Comunicação com endpoints de integração Dealernet
│   │   └── offlineSync.ts         # Fila local IndexedDB e sincronizador offline
│   ├── types/
│   │   └── index.ts               # Definições de tipos TypeScript do domínio
│   ├── App.tsx                    # Rotas da aplicação e proteção de rotas autenticadas
│   └── main.tsx                   # Ponto de entrada React e registro do Service Worker
├── package.json                   # Dependências e scripts npm
├── tailwind.config.ts             # Configurações do Tailwind CSS
└── vite.config.ts                 # Configurações do Vite
```

---

## 💻 Como Rodar Localmente (VS Code / Visual Studio)

### Pré-requisitos
- **Node.js LTS** (versão 18 ou superior, recomendado Node.js 20+)
- Gerenciador de pacotes **npm** (ou pnpm / yarn)
- **Git** instalado

### Passo a Passo

1. **Clonar o repositório** (quando o repositório Git estiver conectado):
   ```bash
   git clone <URL_DO_REPOSITORIO>
   cd deal-services-oficina-digital
   ```

2. **Abrir na sua IDE preferida**:
   - **VS Code**:
     ```bash
     code .
     ```
     *(Dica: instale as extensões recomendadas: **Tailwind CSS IntelliSense**, **ESLint** ou **Oxlint**, e **TypeScript**)*.
   - **Visual Studio**:
     Abra a pasta clonada usando `Arquivo -> Abrir -> Pasta...`.

3. **Instalar as dependências**:
   ```bash
   npm install
   ```

4. **Configurar a variável de ambiente do backend**:
   Crie um arquivo `.env` na raiz do projeto (ou `.env.local`) informando a URL do PocketBase remoto disponibilizado pelo Skip Cloud:
   ```env
   VITE_POCKETBASE_URL=https://sua-instancia.cloud.goskip.dev
   ```
   *(Consulte a seção seguinte para entender como o frontend lê essa variável).*

5. **Iniciar o servidor de desenvolvimento**:
   ```bash
   npm run dev
   # ou
   npm start
   ```
   Acesse a aplicação no navegador em [http://localhost:5173](http://localhost:5173).

---

## ⚙️ Configuração de Variáveis de Ambiente

O cliente do PocketBase no frontend é inicializado em `src/lib/pocketbase/client.ts` através de:

```typescript
const pb = new PocketBase(import.meta.env.VITE_POCKETBASE_URL)
```

Variáveis suportadas:

| Variável | Obrigatória? | Descrição | Exemplo |
| :--- | :---: | :--- | :--- |
| `VITE_POCKETBASE_URL` | **Sim** | URL base da instância remota do PocketBase (Skip Cloud) ou local (`http://127.0.0.1:8090`). | `https://sua-instancia.cloud.goskip.dev` |
| `VITE_PUBLIC_URL` | Opcional | URL pública do frontend usada pelos hooks do backend na criação do link seguro de aprovação no WhatsApp. | `http://localhost:5173` ou `https://meuapp.com.br` |

> **Nota para o ambiente local:** Crie o arquivo `.env.local` na raiz do projeto com o conteúdo:
> ```env
> VITE_POCKETBASE_URL=https://sua-instancia.cloud.goskip.dev
> ```
> O Vite carrega automaticamente arquivos `.env.local` sem necessidade de reinicializar processos de compilação complexos.

---

## 📜 Scripts Disponíveis

Definidos no `package.json`:

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor de desenvolvimento do Vite com Hot Module Replacement (HMR). |
| `npm start` | Atalho equivalente a `vite dev`. |
| `npm run build` | Compila o TypeScript e gera o bundle de produção otimizado na pasta `dist/`. |
| `npm run build:dev` | Gera o build com modo de desenvolvimento ativado (`--mode development`). |
| `npm run preview` | Sobe um servidor HTTP local para testar o bundle de produção gerado em `dist/`. |
| `npm run lint` | Executa o linter rápido **Oxlint** sobre os arquivos em `src/`. |
| `npm run lint:fix` | Executa o Oxlint corrigindo automaticamente os problemas passíveis de autofix. |
| `npm run format` | Formata o código-fonte utilizando o formatador **Oxfmt**. |
| `npm run format:check`| Verifica conformidade de formatação sem alterar os arquivos. |
| `npm test` | Script de teste padrão do template. |

---

## 🔑 Credenciais de Demonstração (Demo)

A base de dados possui uma carga inicial pré-configurada (migração `0002_seed_demo_data.js`):

- **E-mail de acesso:** `contato@dealsys.com.br`
- **Senha:** `Skip@Pass`
- **Empresa Demonstração:** `Oficina Demo Motors` (Slug: `demo`)
- **Dados incluídos para teste:**
  - Clientes cadastrados: *João Silva*, *Maria Oliveira* e *Carlos Santos*.
  - Veículos com placas: `ABC-1D23` (Gol), `BRA-2E45` (Argo), `COR-3F67` (Corolla), `CIV-4G89` (Civic).
  - Planos de manutenção preventiva: 20.000km, 40.000km e 60.000km.
  - Ordem de Serviço de demonstração (`demo-token-aprovacao-1234`) no estado `aguardando_aprovacao` com peças e serviços vinculados.

---

## 🏛️ Arquitetura do Backend (PocketBase / Skip Cloud)

O backend é gerenciado pelo ecossistema **Skip Cloud / PocketBase**:

1. **Migrações (`pocketbase/migrations/`)**:
   - Arquivos JavaScript executados ordenadamente na inicialização do servidor.
   - Criam e atualizam coleções, campos, regras de acesso (Access Rules) e sementes de dados.
   - Exemplo: `0001_create_schema.js` cria as coleções `empresas`, `clientes`, `veiculos`, `ordens_servico`, `pecas_os`, `servicos_os`, `planos_manutencao`, `mensagens_whatsapp`.
   - `0003_create_catalogo.js` adiciona o catálogo de itens e serviços.
   - `0004_create_integracoes.js` adiciona a infraestrutura do Dealernet Workflow (`integracoes_config`, `integracoes_fila`, `integracoes_logs`).

2. **Server Hooks (`pocketbase/hooks/`)**:
   - Executados pelo motor JS integrado do PocketBase (`pb_hooks`).
   - Reagem a eventos de banco (`onRecordAfterCreateSuccess`, `onRecordAfterUpdateSuccess`) ou registram rotas HTTP com `routerAdd(method, path, handler)`.

---

## 🔌 Endpoints Customizados sob `/backend/v1/`

Todos os endpoints de regras de negócio customizadas residem sob o prefixo `/backend/v1/`:

| Método | Rota | Arquivo Hook | Descrição |
| :---: | :--- | :--- | :--- |
| **POST** | `/backend/v1/whatsapp/send` | `whatsapp_send.js` | Dispara mensagem de orçamento para o cliente via Meta Cloud API (se configurada) ou gera o link formatado para abertura direta no `wa.me`. Vincula token seguro e atualiza status da O.S. |
| **GET** | `/backend/v1/whatsapp/webhook` | `whatsapp_webhook.js` | Endpoint de verificação do Webhook da Meta (`hub.mode`, `hub.verify_token`, `hub.challenge`). |
| **POST** | `/backend/v1/whatsapp/webhook` | `whatsapp_webhook.js` | Recebe atualizações de status de entrega/leitura do WhatsApp ou mensagens do cliente (ex.: respostas "aprovo", "recuso"). |
| **GET** | `/backend/v1/orcamento/{id}/pdf` | `gerar_pdf.js` | Retorna página HTML estilizada e pronta para impressão/PDF do orçamento com dados da empresa, cliente, veículo, lista de peças e mão de obra. |
| **POST** | `/backend/v1/sincronizar` | `sincronizar_offline.js` | Recebe lote de operações gravadas em modo offline pelo PWA e executa a persistência atômica no banco de dados. |
| **POST** | `/backend/v1/integracao/enviar` | `integracao_worker.js` | Processa a fila de saída para o Dealernet Workflow DMS ou dispara ping de teste de conectividade. |
| **POST** | `/backend/v1/integracao/receber` | `integracao_webhook.js` | Webhook público para receber eventos disparados pelo Dealernet Workflow (DMS -> Oficina), autenticado por `X-API-Key`. |

---

## 🚀 Fluxo de Trabalho Sugerido e Conexão GitHub

### Fluxo de Trabalho Local
1. Crie uma branch para a funcionalidade:
   ```bash
   git checkout -b feature/minha-melhoria
   ```
2. Realize as alterações no código, aproveitando o hot reload do Vite (`npm run dev`).
3. Valide a consistência do código antes de commitar:
   ```bash
   npm run lint
   npm run build
   ```
4. Faça o commit e envie para a branch remota:
   ```bash
   git add .
   git commit -m "feat: adiciona nova funcionalidade"
   git push origin feature/minha-melhoria
   ```

### Conectando ao GitHub via Painel Skip Cloud
Quando você conectar o repositório GitHub através do painel do **Skip Cloud**:
1. No painel do projeto no Skip Cloud, clique na opção **Connect GitHub** / **Conectar Repositório**.
2. Selecione sua organização e repositório (ou autorize a criação de um novo).
3. Uma vez conectado:
   - Todo commit enviado para a branch principal (`main`) disparará o deploy contínuo do frontend.
   - As migrações em `pocketbase/migrations/` e os hooks em `pocketbase/hooks/` são sincronizados e aplicados automaticamente na sua instância em nuvem do PocketBase.

---

Desenvolvido para modernizar e acelerar as operações de pós-venda e oficinas automotivas. Dúvidas ou sugestões? Consulte a equipe técnica da **Deal Services**.
