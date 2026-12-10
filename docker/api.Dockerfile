FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --workspace=server

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies --chown=node:node /app/ ./
COPY --chown=node:node server/src server/src
COPY --chown=node:node shared shared
USER node
WORKDIR /app/server
CMD ["node", "src/server.js"]
