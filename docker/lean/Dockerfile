FROM debian:stable-slim AS download
RUN apt-get update && apt-get install -y --no-install-recommends zstd
ADD --checksum=sha256:dd354d8f12414de3ca9c53290c70c38f4272bd6d6c9b659da24fd3438873bea1 \
  https://github.com/leanprover/lean4/releases/download/v4.37.1/lean-4.37.1-linux.tar.zst /lean.tar.zst
RUN mkdir /lean && tar --zstd -xf /lean.tar.zst -C /lean --strip-components=1

FROM debian:stable-slim
COPY --from=download /lean /lean
USER 65534:65534
ENTRYPOINT ["/lean/bin/lean", "--stdin", "--json"]
