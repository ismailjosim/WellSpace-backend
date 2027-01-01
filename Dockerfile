# ==========================================
# Stage 1: Base Node + pnpm setup
# ==========================================
# এখানে base naming kora hoiche
FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

# ==========================================
# Stage 2: Install ALL deps & generate Prisma
# ==========================================
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
ENV DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"
ENV DIRECT_URL="postgresql://dummy:dummy@localhost:5432/dummy"
RUN pnpm install --frozen-lockfile

# ==========================================
# Stage 3: Compile TypeScript (tsc + tsc-alias)
# ==========================================
FROM deps AS builder
COPY tsconfig.json ./
COPY src ./src
RUN pnpm run build
RUN pnpm prune --prod --ignore-scripts


# ==========================================
# Stage 4: Minimal Production Runtime
# ==========================================
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 expressjs

COPY --from=builder --chown=expressjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=expressjs:nodejs /app/dist ./dist
COPY --from=builder --chown=expressjs:nodejs /app/package.json ./package.json

USER expressjs

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.js"]
