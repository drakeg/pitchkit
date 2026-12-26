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

FROM node:26-alpine AS mailer
WORKDIR /app/selfhost/mailer
COPY selfhost/mailer/package.json selfhost/mailer/package-lock.json ./
RUN npm ci
COPY selfhost/mailer/*.js ./
COPY selfhost/lib /app/selfhost/lib
COPY supabase/functions/send-reminders/message.js /app/supabase/functions/send-reminders/
USER node
# The loop touches this file every minute and before each message.
HEALTHCHECK --interval=60s --start-period=20s CMD [ -n "$(find /tmp/mailer-alive -mmin -5 2>/dev/null)" ]
CMD ["node", "index.js"]

FROM node:26-alpine AS functions
WORKDIR /app/selfhost/functions
COPY selfhost/functions/package.json selfhost/functions/package-lock.json ./
RUN npm ci
COPY selfhost/functions/*.js ./
COPY selfhost/lib /app/selfhost/lib
COPY supabase/functions/_shared/billing.js supabase/functions/_shared/discover.js supabase/functions/_shared/stripe-setup.js /app/supabase/functions/_shared/
COPY src/brand/model.js /app/src/brand/
USER node
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD wget -q -O /dev/null http://127.0.0.1:8000/health
CMD ["node", "index.js"]

FROM nginx:1.31-alpine AS web
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 TRUSTED_PROXY=127.0.0.1 SMTP_HOST= DISCOVERY=on
COPY selfhost/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/livez
