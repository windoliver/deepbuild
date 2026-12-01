use std::path::PathBuf;

fn main() {
    let record = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("a manifest folder"))
        .join("../../spikes/245/record.json");
    println!("cargo:rerun-if-changed={}", record.display());
    let text = std::fs::read_to_string(&record)
        .unwrap_or_else(|e| panic!("the step-block spike's record, {}: {e}", record.display()));
    let stored: Vec<&str> = ["one_instance", "copy_on_write"]
        .into_iter()
        .filter(|verdict| text.contains(&format!("\n \"verdict\": \"{verdict}\"")))
        .collect();
    let [verdict] = stored[..] else {
        panic!(
            "{} stores {} verdicts, not one",
            record.display(),
            stored.len()
        );
    };
    println!("cargo:rustc-env=DEEP_LOGIC_STEP_BLOCKS_VERDICT={verdict}");
}
