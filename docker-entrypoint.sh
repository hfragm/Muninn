#!/bin/sh
# Hand the writable folders to the unprivileged user, then run as that user.
# Mounted volumes created by an older, root-run container are owned by root.
set -e
if [ "$(id -u)" = "0" ]; then
  for d in /app/public/uploads /app/.next/cache "${MUNINN_MEDIA_DIR:-/data/media}"; do
    mkdir -p "$d"
    chown -R node:node "$d" 2>/dev/null || echo "[entrypoint] could not chown $d" >&2
  done
  exec su-exec node "$@"
fi
exec "$@"
