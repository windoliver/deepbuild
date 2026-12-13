ARG BASE
FROM ${BASE}
ARG CROSS_GNU
ARG CROSS_DEB
ARG NODE_VERSION
ARG NODE_ARCH
ARG NODE_SHA256
ARG TOOLCHAIN
RUN echo "deb http://deb.debian.org/debian bookworm-backports main" > /etc/apt/sources.list.d/backports.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends clang libclang-dev xz-utils gcc-${CROSS_GNU} g++-${CROSS_GNU} libc6-dev-${CROSS_DEB}-cross \
 && apt-get install -y --no-install-recommends -t bookworm-backports linux-libc-dev \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSLo /tmp/node.tar.xz https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz \
 && echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c - \
 && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
 && rm /tmp/node.tar.xz \
 && rustup target add --toolchain ${TOOLCHAIN} x86_64-unknown-linux-gnu aarch64-unknown-linux-gnu \
 && rustup component add --toolchain ${TOOLCHAIN} clippy
ENV RUSTUP_TOOLCHAIN=${TOOLCHAIN}
