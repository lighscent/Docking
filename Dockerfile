FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
COPY views ./views
COPY server.js ./
RUN npm run build:css

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=1703
ENV DOTENV_CONFIG_QUIET=true

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder --chown=node:node /app/public/css/styles.css ./public/css/styles.css
COPY --chown=node:node server.js ./
COPY --chown=node:node routes ./routes
COPY --chown=node:node lib ./lib
COPY --chown=node:node views ./views
COPY --chown=node:node public/js ./public/js
RUN mkdir -p logs && chown node:node logs

USER node
EXPOSE 1703
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:' + (process.env.PORT || 1703) + '/', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"
CMD ["node", "server.js"]
