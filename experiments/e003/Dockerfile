FROM node:22.16.0-bookworm-slim AS node
WORKDIR /deps
RUN npm install --ignore-scripts --no-audit --no-fund wabt@1.0.37
FROM rust:1.90.0-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /deps/node_modules /judge/node_modules
COPY ir.mjs sandbox-runner.mjs wasm-execute.mjs /judge/
ENV HOME=/tmp TMPDIR=/tmp
WORKDIR /judge
USER 65534:65534
ENTRYPOINT ["node","/judge/sandbox-runner.mjs"]
