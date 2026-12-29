# The `data` image: the data build (`hd data`) the orchestrator runs as a
# Hangar job. Build from the repository root, with a user npmrc that can read
# GitHub Packages:
# docker build --secret id=npmrc,src=$HOME/.npmrc -f packages/game-data/Dockerfile .
# The build stage runs on the build machine's own architecture, once for every
# target platform: its output is JavaScript only, which the last line checks.
FROM --platform=$BUILDPLATFORM node:26-slim AS build
# Node images from 25 on come without Corepack.
RUN npm install -g corepack@0.37.0 && corepack enable
ENV CI=true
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
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm install --frozen-lockfile --offline --filter '@holodori/game-data...' \
 && pnpm exec tsc -b packages/game-data/tsconfig.build.json \
 && pnpm --filter @holodori/game-data deploy --prod /out \
 && rm -rf /out/src /out/test /out/tsconfig*.json /out/Dockerfile \
 && test -f /out/dist/main.js \
 && ! find /out -name '*.node' | grep .

FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
USER node
# Jobs on Hangar get their credentials from a mounted file, not their spec.
ENTRYPOINT ["node", "--conditions=production", "--env-file-if-exists=/secrets/env", "dist/main.js"]
