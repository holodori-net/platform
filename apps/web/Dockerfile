# Build from the repository root, with a user npmrc that can read GitHub Packages:
# docker build --secret id=npmrc,src=$HOME/.npmrc -f apps/web/Dockerfile .
# The build stage runs on the build machine's own architecture, once for every
# target platform: its output is JavaScript only, which the last line checks.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
# Node images from 25 on come without Corepack.
RUN npm install -g corepack@0.37.0 && corepack enable
ENV CI=true NUXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
# Only the lockfile decides this layer, so it stays cached until dependencies change.
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm fetch
# Only the files this image builds from: a change anywhere else in the
# repository leaves the layers below cached.
COPY tsconfig.json tsconfig.package.json ./
COPY scripts/install-git-hooks.mjs scripts/
COPY packages/core packages/core
COPY packages/game-data packages/game-data
COPY packages/og packages/og
COPY packages/ui packages/ui
COPY apps/web apps/web
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm install --frozen-lockfile --offline --filter '@holodori/web...' \
 && pnpm --filter @holodori/web build \
 && ! find /repo/apps/web/.output -name '*.node' | grep .

FROM node:24-slim
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
# Nitro bundles every dependency into .output.
COPY --from=build /repo/apps/web/.output .output
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA NUXT_PUBLIC_APP_VERSION=$GIT_SHA
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
