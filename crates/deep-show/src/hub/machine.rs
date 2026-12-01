use serde_json::{Map, Value};

pub(super) fn machine_factor(machine: Option<&Map<String, Value>>) -> f64 {
    let model = match machine.and_then(|m| m.get("model")).and_then(Value::as_str) {
        Some(m) => m.to_string(),
        None => std::process::Command::new("sysctl")
            .args(["-n", "hw.model"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default(),
    };
    let macs = include_str!("../../reference-macs.json");
    let macs: Vec<String> = serde_json::from_str(macs).expect("the reference Macs' list parses");
    [1.6, 1.0][usize::from(macs.contains(&model))]
}
