# SPDX-License-Identifier: MIT
# The Quaso image: Node runs the server's TypeScript as it is, next to the
# built website, on a distroless base, as a non-root user with its data in /data.
# Build it from the repository's root: npm run docker
#
# Base images are pinned by digest so a rebuild pulls the same bytes. Update a tag and its
# digest together (both Node versions match .nvmrc), taking the multi-platform index digest
# that `docker buildx imagetools inspect <image>:<tag>` prints first.

# --- Build: the website with Vite, then the files the server runs. Nothing here is
# platform-specific, so it runs on the builder's own platform and a multi-platform build
# never emulates.
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build
WORKDIR /src
COPY . .
RUN npm ci --no-audit --no-fund
RUN npm run build:web
# The server's packages without their tests, the website, and the links that resolve
# `@quaso/*` imports (the server has no other dependencies). The data folder is owned by
# the runtime's non-root user (65532) when copied below.
RUN mkdir -p /out/app/packages/web /out/app/node_modules/@quaso /out/data && \
    cp package.json LICENSE /out/app/ && \
    for name in core service server; do \
      cp -r "packages/$name" /out/app/packages/ && \
      ln -s "../../packages/$name" "/out/app/node_modules/@quaso/$name"; \
    done && \
    cp -r packages/web/dist /out/app/packages/web/dist && \
    find /out/app/packages \( -name '*.test.ts' -o -name testdata \) -prune -exec rm -rf {} +

# --- Run: Node and glibc only; no shell, no package manager.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
COPY --from=build /out/app /app
COPY --from=build --chown=65532:65532 /out/data /data
ENV DATA_DIR=/data PORT=8000
EXPOSE 8000
VOLUME /data
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD ["/nodejs/bin/node", "/app/packages/server/main.ts", "healthcheck"]
ENTRYPOINT ["/nodejs/bin/node", "/app/packages/server/main.ts"]
CMD ["serve"]
