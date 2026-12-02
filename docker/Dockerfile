# syntax=docker/dockerfile:1.7
# ==============================================================================
# Multi-stage Dockerfile for IMS (Next.js Standalone + Prisma + Argon2id)
# Optimized for fast on-server builds with BuildKit cache mounts
# ==============================================================================

FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate
RUN --mount=type=cache,target=/app/.next/cache \
    npm run build
RUN npx esbuild prisma/seed.ts --bundle --platform=node --outfile=prisma/seed.cjs \
    --external:@prisma/client --external:@node-rs/argon2
RUN npx esbuild scripts/rotate-kek.ts --bundle --platform=node --outfile=scripts/rotate-kek.cjs \
    --external:@prisma/client

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs

# Install Prisma CLI sesuai versi eksak yang terpasang di deps (hindari version drift)
COPY --from=deps /app/node_modules/prisma/package.json /tmp/prisma-pkg.json
RUN --mount=type=cache,target=/root/.npm \
    PRISMA_VER=$(node -p "require('/tmp/prisma-pkg.json').version") \
 && rm -f /tmp/prisma-pkg.json \
 && npm install --prefix /opt/prisma-cli --no-save "prisma@${PRISMA_VER}" \
 && ln -sf /opt/prisma-cli/node_modules/.bin/prisma /usr/local/bin/prisma

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/scripts/rotate-kek.cjs ./scripts/rotate-kek.cjs
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/pdfkit/js/standard-fonts ./node_modules/pdfkit/js/standard-fonts
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/pdfkit/js/data ./node_modules/pdfkit/js/data
COPY --chown=nextjs:nodejs docker/entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh

USER nextjs
EXPOSE 3000

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["node", "server.js"]
