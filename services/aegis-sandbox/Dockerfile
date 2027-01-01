# SYNTRA AEGIS evidence parser sandbox image (AEG-12).
# Minimal runtime: Node 22 plus one read-only parser module and one entry script.
# No package manager install, no secrets, no bind mounts, non-root user.
FROM node:22-bookworm

WORKDIR /app

COPY --chown=root:root apps/api/src/aegis/evidence-sandbox.js /app/evidence-sandbox.js
COPY --chown=root:root services/aegis-sandbox/entry.mjs /app/entry.mjs
RUN chmod 0444 /app/evidence-sandbox.js /app/entry.mjs

USER 1000:1000

ENTRYPOINT ["node", "/app/entry.mjs"]
