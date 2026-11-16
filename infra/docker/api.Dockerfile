# syntax=docker/dockerfile:1.7
# Imagen de la API (NestJS + Prisma). Se construye en CI y Dokploy solo la despliega.
FROM node:24-alpine AS build
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/scene/package.json packages/scene/
COPY apps/api/package.json apps/api/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --filter api... --filter @kanimasave/shared
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @kanimasave/shared build && pnpm --filter api build
RUN pnpm --filter api deploy --prod --legacy /out && cp -r apps/api/dist /out/dist && cp -r apps/api/prisma /out/prisma && cp apps/api/prisma.config.ts /out/ \
 && mkdir -p /out/src && cp -r apps/api/src/generated /out/src/generated
# prisma/seed.ts + src/generated (fuente TS del cliente) y tsx (dependencia de producción) permiten el
# botón «Reiniciar datos de prueba» de administración (DEMO_RESET_ENABLED, ver src/dev/dev.module.ts).

FROM node:24-alpine AS runtime
ENV NODE_ENV=production API_PORT=3100
RUN addgroup -S kanimasave && adduser -S kanimasave -G kanimasave
WORKDIR /app
COPY --from=build --chown=kanimasave:kanimasave /out ./
USER kanimasave
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3100/api/v1/health/live || exit 1
# Las migraciones se ejecutan como paso de release (ver infra/dokploy/README.md), no en cada arranque.
CMD ["node", "dist/main.js"]
