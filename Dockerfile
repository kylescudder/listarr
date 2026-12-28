ARG BUN_IMAGE=oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8
FROM ${BUN_IMAGE} AS build
WORKDIR /app
ENV HUSKY=0
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run typecheck && bun run build

FROM ${BUN_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production HUSKY=0 HOST=0.0.0.0 PORT=3211
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts
COPY --from=build /app/dist ./dist
COPY server/ ./server/
COPY src/server/ ./src/server/
COPY drizzle/ ./drizzle/
ARG LISTARR_REVISION=development
ENV LISTARR_REVISION=$LISTARR_REVISION
LABEL org.opencontainers.image.source="https://github.com/kylescudder/listarr"
LABEL org.opencontainers.image.revision=$LISTARR_REVISION
USER bun
EXPOSE 3211
HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 CMD bun -e "const r = await fetch('http://127.0.0.1:' + (process.env.PORT || '3211') + '/api/health'); process.exit(r.ok ? 0 : 1)"
CMD ["bun", "server/production.ts"]
