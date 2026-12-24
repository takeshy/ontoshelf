FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY board/package.json board/
COPY packages/ontogather/package.json packages/ontogather/
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# One image for both servers. infra/cloud/compose.yaml says which one a container runs.
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production
USER node
CMD ["node", "board/server/index.ts"]
