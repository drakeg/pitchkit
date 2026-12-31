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

FROM node:26-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY db/bootstrap.sql db/
COPY db/migrations db/migrations
COPY server server
COPY src/brand/model.js src/brand/
COPY src/starter/util.js src/starter/
USER node
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s CMD wget -q -O /dev/null http://127.0.0.1:8000/api/live
CMD ["node", "server/index.js"]

FROM nginx:1.31-alpine AS web
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 TRUSTED_PROXY=127.0.0.1 SMTP_HOST= DISCOVERY=on
COPY selfhost/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/livez
