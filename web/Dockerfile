# 先打包前端，再交給 Caddy 提供網頁與 HTTPS
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_DATA_SOURCE=http VITE_API_BASE=/api
RUN npm run build

FROM caddy:2.11-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY tls /etc/caddy/tls
COPY --from=build /app/dist /srv
