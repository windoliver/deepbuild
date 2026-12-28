fn main() {
    let lock = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../Cargo.lock");
    println!("cargo:rerun-if-changed={}", lock.display());
    let text =
        std::fs::read_to_string(&lock).expect("deep-codecs reads the workspace's Cargo.lock");
    let version = text
        .split("[[package]]")
        .find(|p| p.contains("\nname = \"basisu\"\n"))
        .and_then(|p| p.lines().find_map(|l| l.strip_prefix("version = \"")))
        .and_then(|v| v.strip_suffix('"'))
        .expect("Cargo.lock pins basisu");
    println!("cargo:rustc-env=DEEP_BASISU_VERSION={version}");
}
