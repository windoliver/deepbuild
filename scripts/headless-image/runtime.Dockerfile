ARG BASE
FROM ${BASE}
ARG NODE_VERSION
ARG NODE_ARCH
ARG NODE_SHA256
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl xz-utils \
    libllvm19 libdrm2 libexpat1 libzstd1 zlib1g libstdc++6 libxcb1 libxcb-randr0 libx11-xcb1 libxcb-dri3-0 libxcb-present0 libxcb-xfixes0 libxcb-sync1 libxcb-shm0 libxshmfence1 libwayland-client0 \
 && mkdir -p /opt/deepbuild/runtime /opt/deepbuild/target/debug /opt/deepbuild/bin \
 && curl -fsSLo /tmp/node.tar.xz https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz \
 && echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c - \
 && tar -xJf /tmp/node.tar.xz -C /opt/deepbuild/runtime --strip-components=1 \
 && cd /tmp && apt-get download mesa-vulkan-drivers && dpkg-deb -x mesa-vulkan-drivers_*.deb /tmp/mesa \
 && cp /tmp/mesa/usr/lib/*/libvulkan_lvp.so /opt/deepbuild/target/debug/ \
 && rm -rf /tmp/mesa /tmp/*.deb /tmp/node.tar.xz /var/lib/apt/lists/*
ENV PATH=/opt/deepbuild/bin:/opt/deepbuild/runtime/bin:${PATH}
COPY js/ /opt/deepbuild/
RUN apt-get update && apt-get install -y --no-install-recommends gcc g++ make python3 libc6-dev linux-libc-dev \
 && cd /opt/deepbuild && npm ci --omit=dev --no-audit --no-fund && npm cache clean --force \
 && apt-get purge -y gcc g++ make python3 libc6-dev linux-libc-dev curl xz-utils && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/* /root/.npm /root/.cache /tmp/*
COPY bin/ /opt/deepbuild/target/debug/
RUN cp /opt/deepbuild/target/debug/deep-supervisor /opt/deepbuild/packages/supervisor/dist/helper \
 && chmod 0755 /opt/deepbuild/packages/supervisor/dist/helper \
 && printf '#!/bin/sh\nexec /opt/deepbuild/runtime/bin/node /opt/deepbuild/packages/cli/dist/main.js "$@"\n' > /opt/deepbuild/bin/deep \
 && chmod 0755 /opt/deepbuild/bin/deep \
 && for b in deep-show deep-gpu deep-canvas-render; do if [ -e /opt/deepbuild/target/debug/$b ]; then ln -s ../target/debug/$b /opt/deepbuild/bin/$b; fi; done
