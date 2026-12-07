set -eu
W=$(cd "$(dirname "$0")/../../../.." && pwd)
X=$W/target/linux-4382
E=$W/docs/evidence/4382/linux
mkdir -p "$X/src" "$X/target" "$X/cargo/registry" "$X/cargo/git" "$X/out"
I=deepbuild-headless-builder:vulkan-4382
docker --context colima image inspect "$I" >/dev/null 2>&1 || {
  docker --context colima run --name deep4382-vk deepbuild-headless-builder:6eff3bc035b8 sh -c 'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends libvulkan1 vulkan-tools && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends -t bookworm-backports mesa-vulkan-drivers'
  docker --context colima commit deep4382-vk "$I"
  docker --context colima rm deep4382-vk
}
rsync -a --delete --exclude target --exclude node_modules --exclude .git "$W/" "$X/src/"
docker --context colima run --rm \
  -v "$X/src:/src" -v "$X/target:/target" -v "$X/out:/out" \
  -v "$X/cargo/registry:/usr/local/cargo/registry" -v "$X/cargo/git:/usr/local/cargo/git" \
  -e CARGO_TARGET_DIR=/target -e CARGO_PROFILE_DEV_DEBUG=0 -e CARGO_PROFILE_RELEASE_DEBUG=0 -w /src \
  -e CARGO_PROFILE_RELEASE_LTO=thin -e CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 ${CARGO_BUILD_JOBS:+-e CARGO_BUILD_JOBS=$CARGO_BUILD_JOBS} \
  "$I" sh -euc '
    uname -a
    env | grep -E "^CARGO_(PROFILE|BUILD)_" | sort
    vulkaninfo 2>/dev/null | grep -E "deviceName|deviceType|driverInfo|shaderFloat16 " | sort -u
    cargo build --locked -p deep-replica --bin deep-replica
    cp /usr/lib/aarch64-linux-gnu/libvulkan_lvp.so /target/debug/
    rm -rf /out/run && mkdir -p /out/run
    HOME=/out/run/home /target/debug/deep-replica --first-screen --scene3d --out /out/run
    cat /out/run/render.json
    node --test --test-name-pattern "on linux" tests/acceptance/4382/platforms.test.mjs
  ' 2>&1 | tee "$E/run.log"
cp "$X/out/run/render.json" "$E/render.json"
cp "$X/out/run/screens/first-screen.png" "$E/first-screen.png"
