# Static app + reverse proxy. No secrets or site URLs are baked in: the browser
# reads /config.js, which nginx renders from the environment at start.
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public public
COPY src src
RUN npm run build

FROM nginx:1.31-alpine
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 TRUSTED_PROXY=127.0.0.1 SMTP_HOST=
COPY selfhost/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/livez
