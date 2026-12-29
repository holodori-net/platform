# Build from the repository root, with a user npmrc that can read GitHub Packages:
# docker build --secret id=npmrc,src=$HOME/.npmrc -f apps/render/Dockerfile .
# Unlike the other images, the build stage runs on each target platform: sharp
# and resvg are native, so their binaries must be installed for the platform
# the image runs on.
FROM node:26-slim AS build
# Node images from 25 on come without Corepack.
RUN npm install -g corepack@0.37.0 && corepack enable
ENV CI=true
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
# Only the lockfile decides this layer, so it stays cached until dependencies change.
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm fetch
# The fonts change only with the script that pins them.
COPY apps/render/scripts/fonts.mjs apps/render/scripts/
RUN node apps/render/scripts/fonts.mjs /fonts
# Only the files this image builds from: a change anywhere else in the
# repository leaves the layers below cached.
COPY tsconfig.json tsconfig.package.json ./
COPY scripts/install-git-hooks.mjs scripts/
COPY packages/core packages/core
COPY packages/game-data packages/game-data
COPY packages/og packages/og
COPY apps/render apps/render
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    pnpm install --frozen-lockfile --offline --filter '@holodori/render...' \
 && pnpm exec tsc -b apps/render/tsconfig.build.json \
 && pnpm --filter @holodori/render deploy --prod /out \
 && rm -rf /out/src /out/test /out/scripts /out/tsconfig*.json
# The website's files the images carry: the site icon, the game icons and
# the still rarity star.
COPY apps/web/public/icon-192.png /site/
COPY apps/web/public/game/*.webp /site/game/
COPY apps/render/assets/og/rare-star.png /site/og/

FROM node:26-slim
ENV NODE_ENV=production PORT=3000 RENDER_FONT_DIR=/app/fonts RENDER_SITE_DIR=/app/site
WORKDIR /app
COPY --from=build /out .
COPY --from=build /fonts fonts
COPY --from=build /site site
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
# The server; `node --conditions=production dist/cli.js pregen --master <v>`
# draws the fixed images of a data version into the store.
CMD ["node", "--conditions=production", "dist/server.js"]
