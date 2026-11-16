FROM node:24-alpine

WORKDIR /app

RUN addgroup -S wow-companion && adduser -S wow-companion -G wow-companion

RUN corepack enable

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.json ./
COPY patches/ ./patches/
COPY server/apps/auth server/apps/auth
COPY server/packages/auth-shared server/packages/auth-shared
COPY server/packages/http-error-shared server/packages/http-error-shared

RUN pnpm install --frozen-lockfile --ignore-scripts --filter @wow-companion/auth-server...

RUN pnpm -F @wow-companion/auth-server run build

EXPOSE 3000

USER wow-companion

CMD ["pnpm", "-F", "@wow-companion/auth-server", "start"]
