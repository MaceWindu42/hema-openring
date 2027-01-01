# Builds the app into one small image. Nothing here is specific to one kind
# of processor, so the same file builds on an ordinary PC (amd64) and on a
# Raspberry Pi 5 (arm64).

# ---- Stage 1: install what the build needs --------------------------------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
# Only used if the database library has no ready-made build for this
# processor and has to be compiled. They do not end up in the final image.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma
RUN npm ci

# ---- Stage 2: build the app ------------------------------------------------
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- Stage 3: the image that runs -----------------------------------------
FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  PORT=3400 \
  HOSTNAME=0.0.0.0 \
  DATA_DIR=/data
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma/migrations ./prisma/migrations
# The guides the desk shows under Help, so they can be read with no internet.
COPY --from=build /app/docs/FIRST-TOURNAMENT.md /app/docs/USER-GUIDE.md ./docs/
COPY --from=build /app/docs/setup/*.md ./docs/setup/
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# A reset code for a forgotten organiser password, made at the server:
#   docker compose exec openring openring-reset-password
COPY scripts/reset-password.mjs ./reset-password.mjs
COPY docker/openring-reset-password /usr/local/bin/openring-reset-password
RUN chmod +x /usr/local/bin/docker-entrypoint.sh /usr/local/bin/openring-reset-password && mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3400
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3400/api/device/me').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
