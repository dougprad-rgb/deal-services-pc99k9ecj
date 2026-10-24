# Sistema web em produção: build do React (Vite) servido pelo Caddy, que também faz o HTTPS
# (certificado automático) e encaminha /api, /_ e /backend para o PocketBase.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Endereço público do sistema (https://dominio). Entra no código no build.
ARG VITE_POCKETBASE_URL
RUN test -n "$VITE_POCKETBASE_URL" || (echo "Informe VITE_POCKETBASE_URL" && exit 1)
ENV VITE_POCKETBASE_URL=$VITE_POCKETBASE_URL
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
