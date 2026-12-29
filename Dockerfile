FROM node:24-alpine AS web
WORKDIR /src
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.26-alpine AS server
WORKDIR /src
COPY go.mod ./
COPY cmd/server ./cmd/server
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server
RUN mkdir /out/data

FROM gcr.io/distroless/static-debian13:nonroot
COPY --from=server /out/server /server
COPY --from=web /src/dist /static
# A new volume takes its owner from this folder, so the non-root user can save.
COPY --from=server --chown=65532:65532 /out/data /data
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD ["/server", "-healthcheck", "http://127.0.0.1:8080"]
ENTRYPOINT ["/server", "-data", "/data/game.json", "-static", "/static"]
