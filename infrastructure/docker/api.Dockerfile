# SheCare API + worker image (one image, two commands). Non-root, production dependencies only (§18.1).
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml package.json ./
COPY shecare-shared/package.json shecare-shared/
COPY shecare-backend/package.json shecare-backend/
# The workspace file sets a host-specific virtualStoreDir (iCloud workaround); containers use the default store.
RUN printf 'packages:\n  - shecare-shared\n  - shecare-backend\n' > pnpm-workspace.yaml
RUN pnpm install --frozen-lockfile=false --filter shecare-backend... 
COPY shecare-shared shecare-shared
COPY shecare-backend shecare-backend
RUN pnpm --filter shecare-shared build \
 && pnpm --filter shecare-backend exec prisma generate \
 && pnpm --filter shecare-backend build \
 && pnpm --filter shecare-backend deploy --prod --legacy /out \
 && cp -r shecare-backend/dist.nosync /out/dist.nosync \
 && cp -r shecare-backend/prisma /out/prisma \
 && cd /out && npx prisma generate

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4000/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
# Worker: override with ["node", "dist.nosync/worker.js"]. Migrations: ["npx", "prisma", "migrate", "deploy"].
CMD ["node", "dist.nosync/main.js"]
