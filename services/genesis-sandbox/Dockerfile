# SYNTRA GENESIS project sandbox image (P2-02).
# Minimal runtime: Node 22 (with git) plus one bounded project operations module
# and one entry script. No package install, no secrets, non-root user.
FROM node:22-bookworm

WORKDIR /app

COPY --chown=root:root services/genesis-sandbox/project-ops.js /app/project-ops.js
COPY --chown=root:root services/genesis-sandbox/entry.mjs /app/entry.mjs
RUN chmod 0444 /app/project-ops.js /app/entry.mjs \
  && mkdir -p /workspace \
  && chown 1000:1000 /workspace \
  && chmod 0755 /workspace

USER 1000:1000

ENTRYPOINT ["node", "/app/entry.mjs"]
