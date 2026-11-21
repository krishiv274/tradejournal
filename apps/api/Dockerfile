# Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:26-alpine AS base
RUN npm install -g pnpm@10.34.9
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tradejournal/api... build
RUN pnpm deploy --filter @tradejournal/api --prod --legacy /out

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
