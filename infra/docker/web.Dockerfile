# syntax=docker/dockerfile:1.7
# Frontends estáticos (admin-web o field-pwa) servidos por nginx. ARG APP=admin-web|field-pwa
FROM node:24-alpine AS build
ARG APP=admin-web
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/scene/package.json packages/scene/
COPY apps/${APP}/package.json apps/${APP}/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --filter ${APP}...
COPY packages packages
COPY apps/${APP} apps/${APP}
RUN pnpm --filter @kanimasave/shared build && pnpm --filter @kanimasave/scene build && pnpm --filter ${APP} build

FROM nginx:1.29-alpine AS runtime
ARG APP=admin-web
COPY infra/nginx/spa.conf /etc/nginx/conf.d/default.conf
COPY infra/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/apps/${APP}/dist/${APP}/browser /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
