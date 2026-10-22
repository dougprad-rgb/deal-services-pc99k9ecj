FROM alpine:3.20

ARG PB_VERSION=0.40.4
ARG TARGETARCH

RUN apk add --no-cache unzip ca-certificates curl \
    && ARCH=$(if [ "$TARGETARCH" = "arm64" ]; then echo arm64; else echo amd64; fi) \
    && curl -sL "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${ARCH}.zip" -o /tmp/pb.zip \
    && unzip -q /tmp/pb.zip pocketbase -d /usr/local/bin \
    && chmod +x /usr/local/bin/pocketbase \
    && rm /tmp/pb.zip

WORKDIR /pb

COPY migrations ./migrations
COPY hooks ./hooks

EXPOSE 8090

ENTRYPOINT ["pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/migrations", "--hooksDir=/pb/hooks"]
