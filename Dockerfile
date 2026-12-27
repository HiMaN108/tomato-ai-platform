# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS manifests
WORKDIR /srv/tomato
ENV NEXT_TELEMETRY_DISABLED=1 ONNXRUNTIME_NODE_INSTALL=skip
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS model
COPY apps/api/scripts apps/api/scripts
RUN node apps/api/scripts/download-model.mjs

FROM manifests AS api-build
RUN --mount=type=cache,target=/root/.npm npm ci --workspace api --no-audit --no-fund
COPY apps/api apps/api
RUN npm run build -w api

FROM manifests AS api-deps
RUN --mount=type=cache,target=/root/.npm npm ci --workspace api --omit=dev --no-audit --no-fund && mkdir -p apps/api/node_modules

FROM node:24-bookworm-slim AS api
WORKDIR /srv/tomato
ENV NODE_ENV=production ORT_DISABLE_TELEMETRY=1 HOST=0.0.0.0 PORT=8080
COPY --from=api-deps /srv/tomato/node_modules ./node_modules
COPY --from=api-deps /srv/tomato/apps/api ./apps/api
COPY --from=api-build /srv/tomato/apps/api/dist ./apps/api/dist
COPY --from=model /srv/tomato/apps/api/.models ./apps/api/.models
WORKDIR /srv/tomato/apps/api
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]

FROM manifests AS web-build
RUN --mount=type=cache,target=/root/.npm npm ci --workspace web --no-audit --no-fund
COPY apps/web apps/web
ENV STANDALONE=true API_URL=http://api:8080
RUN npm run build -w web

FROM node:24-bookworm-slim AS web
WORKDIR /srv/tomato
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 API_URL=http://api:8080
COPY --from=web-build --chown=node:node /srv/tomato/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /srv/tomato/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
