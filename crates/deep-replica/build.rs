fn main() {
    let lock = concat!(env!("CARGO_MANIFEST_DIR"), "/../../Cargo.lock");
    println!("cargo:rerun-if-changed={lock}");
    let text = std::fs::read_to_string(lock).expect("the workspace's Cargo.lock is read");
    let naga = text.split_once("name = \"naga\"\nversion = \"");
    let version = naga.and_then(|(_, rest)| rest.split('"').next());
    println!(
        "cargo:rustc-env=DEEP_NAGA_VERSION={}",
        version.expect("Cargo.lock pins naga")
    );
}
