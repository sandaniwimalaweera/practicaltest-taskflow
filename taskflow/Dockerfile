# 1. Build the React app
FROM node:24-alpine AS client
WORKDIR /build
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# 2. Install production dependencies for the server
FROM node:24-alpine AS deps
WORKDIR /build
COPY server/package*.json ./
RUN npm ci --omit=dev

# 3. Final image: server source, its dependencies and the built client
FROM node:24-alpine
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/taskflow.db CLIENT_DIST=/app/client/dist
WORKDIR /app/server
COPY server/package.json ./
COPY --from=deps /build/node_modules ./node_modules
COPY server/src ./src
COPY --from=client /build/dist /app/client/dist
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "src/index.ts"]
