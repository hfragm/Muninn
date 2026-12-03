# One Dockerfile for every architecture: node:22-alpine exists for amd64 and
# arm64, and package-lock.json lists the musl builds of the native packages
# (sharp, Next's compiler, Tailwind, lightningcss) for both. The published
# image (.github/workflows/docker.yml) is built from it for linux/amd64 and
# linux/arm64.
FROM node:25-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Exactly what package-lock.json lists: two builds of the same commit get
# the same dependencies.
RUN npm ci --no-audit --no-fund

FROM node:25-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# The sidebar's source link. Next writes NEXT_PUBLIC_* variables into the
# browser code at build time, so setting it on the running container does
# nothing: a fork passes it here (docker build --build-arg, or build.args in
# docker-compose.yml). Empty keeps the upstream repository.
ARG NEXT_PUBLIC_SOURCE_URL=
ENV NEXT_PUBLIC_SOURCE_URL=$NEXT_PUBLIC_SOURCE_URL
RUN npm run build

FROM node:25-alpine AS runner
LABEL org.opencontainers.image.title="Muninn" \
      org.opencontainers.image.description="Muninn, a visual memory: links, images, notes, photos and videos, found again by colour." \
      org.opencontainers.image.source="https://github.com/hfragm/Muninn" \
      org.opencontainers.image.licenses="PolyForm-Shield-1.0.0"
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app/public ./public
RUN mkdir -p ./public/uploads /data/media
# Videos (lib/media.ts). Mount a volume here, or they go with the container.
ENV MUNINN_MEDIA_DIR=/data/media

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# The server runs as the unprivileged `node` user (uid 1000, shipped with the
# image): the process that parses untrusted HTML and downloads remote images
# cannot rewrite its own code, which stays owned by root.
#
# It writes to three places only. The entrypoint starts as root just long
# enough to hand those to `node` (volumes mounted from an older, root-run
# container are owned by root), then drops privileges with su-exec.
RUN apk add --no-cache su-exec \
    && mkdir -p ./.next/cache \
    && chown -R node:node ./public/uploads ./.next/cache /data/media
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# « Listening » is not « working »: /api/health runs a real query and answers
# 503 without the database. No redirect following, so a 307 to /login can
# never pass for healthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "require('http').get({host:'127.0.0.1',port:process.env.PORT||3000,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
