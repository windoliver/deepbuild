set -u
W=$(cd "$(dirname "$0")/../../../.." && pwd)
E=$W/docs/evidence/4382/windows
cd "$W"
rustup target list --installed
CARGO_TARGET_DIR=target/windows-4382 scripts/lease cargo check --locked -p deep-app --target x86_64-pc-windows-msvc --message-format=short > "$E/check-msvc.txt" 2>&1
CARGO_FEATURE_PURE=1 CARGO_TARGET_DIR=target/windows-4382 scripts/lease cargo check --locked --keep-going -p deep-app --target x86_64-pc-windows-msvc --message-format=short > "$E/check-msvc-portable-blake3.txt" 2>&1
CARGO_FEATURE_PURE=1 CARGO_TARGET_DIR=target/windows-4382 scripts/lease cargo check --locked -p deep-shell --target x86_64-pc-windows-msvc --message-format=short > "$E/check-msvc-deep-shell.txt" 2>&1
sed -i '' "s#$HOME#~#g" "$E"/*.txt
