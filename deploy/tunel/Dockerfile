# Túnel SSH até o banco (PocketBase) no servidor de banco de dados. Dentro da rede do
# compose ele responde como "pocketbase:8090", então o Caddy não muda nada.
FROM alpine:3.20
RUN apk add --no-cache openssh-client
EXPOSE 8090
ENTRYPOINT ["ssh", "-N", "-T", \
  "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3", \
  "-o", "StrictHostKeyChecking=yes", "-o", "UserKnownHostsFile=/chave/known_hosts", \
  "-o", "IdentitiesOnly=yes", "-i", "/chave/id_ed25519", \
  "-L", "0.0.0.0:8090:127.0.0.1:8090"]
