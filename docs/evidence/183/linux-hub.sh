set -e
W=$(cd "$(dirname "$0")/../../.." && pwd)
N=${1:-183}
X=$W/target/linux-x64-$N
mkdir -p "$X/out"
rm -rf "$X/proof"
cp -R "${TMPDIR:-/tmp}/deep-$N-proof" "$X/proof"
cat > "$X/run-in-vm.sh" <<RUN
sudo docker run --rm --pull never --privileged --network none \
 -v "$W/packages:/opt/deepbuild/packages:ro" -v "$W/crates:/opt/deepbuild/crates:ro" \
 -v "$X/helper:/opt/deepbuild/packages/supervisor/dist/helper:ro" -v "$X/release:/opt/deepbuild/target/release:ro" \
 -v "$W/node_modules/undici:/opt/deepbuild/node_modules/undici:ro" -v "$W/adapters:/opt/deepbuild/adapters:ro" \
 -v "$W/packs:/opt/deepbuild/packs:ro" -v "$W/contracts:/opt/deepbuild/contracts:ro" -v "$W/package.json:/opt/deepbuild/package.json:ro" \
 -v "$X/proof:/proof:ro" -v "$X/out:/out" -v "$W/docs/evidence/183/linux-hub.mjs:/drive.mjs:ro" \
 deep183-linux-hub:bwrap sh -c '/opt/deepbuild/runtime/bin/node /drive.mjs'
RUN
colima ssh -p x64 -- sh "$X/run-in-vm.sh"
