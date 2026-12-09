FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=5000

WORKDIR /app

COPY package.json ./package.json
COPY backend/package.json backend/package-lock.json ./backend/

WORKDIR /app/backend
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node backend/app.js backend/server.js ./
COPY --chown=node:node backend/config ./config
COPY --chown=node:node backend/controllers ./controllers
COPY --chown=node:node backend/middleware ./middleware
COPY --chown=node:node backend/models ./models
COPY --chown=node:node backend/routes ./routes
COPY --chown=node:node backend/scripts ./scripts
COPY --chown=node:node backend/utils ./utils

USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:5000/api/ready', (res) => process.exit(res.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "server.js"]
