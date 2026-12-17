FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
COPY --from=builder /app/target/release/cdarm-relay /usr/local/bin/cdarm-relay
EXPOSE 21117
ENV CDARM_RELAY_ADDR=0.0.0.0:21117
CMD ["cdarm-relay"]
