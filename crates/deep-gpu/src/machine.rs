use std::process::{Command, Stdio};

use serde_json::{json, Value};

const REFERENCES: [(&str, &str, u64); 4] = [
    ("Mac15,7", "Apple M3 Pro", 36 << 30),
    ("Mac15,12", "Apple M3", 16 << 30),
    ("Mac17,10", "Apple M5 Max", 64 << 30),
    ("Mac18,1", "Apple M6", 32 << 30),
];

pub fn is_reference(e: &Value) -> bool {
    why_not_reference(e).is_none()
}

pub fn why_not_reference(e: &Value) -> Option<String> {
    if !REFERENCES.iter().any(|(model, chip, memory)| {
        e["model"] == *model && e["chip"] == *chip && e["memoryBytes"].as_u64() == Some(*memory)
    }) {
        return Some(format!(
            "not a reference Mac: model {}, chip {}, memory {}",
            e["model"], e["chip"], e["memoryBytes"]
        ));
    }
    if e["power"] != "ac" {
        return Some(format!(
            "a reference Mac off AC power: power {}",
            e["power"]
        ));
    }
    if e["lowPowerMode"] != false {
        return Some(format!(
            "a reference Mac in low power mode: {}",
            e["lowPowerMode"]
        ));
    }
    if e["thermalState"] != "nominal" {
        return Some(format!(
            "a reference Mac not at nominal thermal state: {}",
            e["thermalState"]
        ));
    }
    if !e["macosBuild"].as_str().is_some_and(|b| !b.is_empty()) {
        return Some("a reference Mac whose macOS build wasn't read".to_string());
    }
    None
}

pub fn this_machine() -> Value {
    let read = |cmd: &str, args: &[&str]| -> Option<String> {
        let o = Command::new(cmd)
            .args(args)
            .stderr(Stdio::null())
            .output()
            .ok()
            .filter(|o| o.status.success())?;
        Some(String::from_utf8_lossy(&o.stdout).trim().to_string()).filter(|s| !s.is_empty())
    };
    let ns = |expr: &str| {
        read(
            "osascript",
            &[
                "-l",
                "JavaScript",
                "-e",
                &format!("ObjC.import(\"Foundation\"); $.NSProcessInfo.processInfo.{expr}"),
            ],
        )
    };
    let source = read("pmset", &["-g", "ps"]).unwrap_or_default();
    let power = if source.contains("'AC Power'") {
        json!("ac")
    } else if source.contains("'Battery Power'") {
        json!("battery")
    } else {
        Value::Null
    };
    let low = read("pmset", &["-g"])
        .and_then(|s| {
            s.lines().find_map(|l| {
                let mut w = l.split_whitespace();
                (w.next() == Some("lowpowermode")).then(|| w.next() == Some("1"))
            })
        })
        .or_else(|| ns("isLowPowerModeEnabled").map(|v| v == "true"));
    let thermal = ns("thermalState")
        .and_then(|s| s.parse::<usize>().ok())
        .and_then(|i| ["nominal", "fair", "serious", "critical"].get(i).copied());
    json!({
        "model": read("sysctl", &["-n", "hw.model"]),
        "chip": read("sysctl", &["-n", "machdep.cpu.brand_string"]),
        "memoryBytes": read("sysctl", &["-n", "hw.memsize"]).and_then(|m| m.parse::<u64>().ok()),
        "power": power, "lowPowerMode": low, "thermalState": thermal,
        "macosBuild": read("sw_vers", &["-buildVersion"]),
    })
}

#[cfg(test)]
mod tests {
    use super::is_reference;
    use serde_json::json;

    fn mac(model: &str, chip: &str, gib: u64) -> serde_json::Value {
        json!({ "model": model, "chip": chip, "memoryBytes": gib << 30, "power": "ac",
                "lowPowerMode": false, "thermalState": "nominal", "macosBuild": "26B7131" })
    }

    #[test]
    fn counts_on_each_reference_mac_and_no_other() {
        for (model, chip, gib) in [
            ("Mac15,7", "Apple M3 Pro", 36),
            ("Mac15,12", "Apple M3", 16),
            ("Mac17,10", "Apple M5 Max", 64),
            ("Mac18,1", "Apple M6", 32),
        ] {
            assert!(
                is_reference(&mac(model, chip, gib)),
                "{model} is a reference Mac"
            );
        }
        assert!(
            !is_reference(&mac("Mac18,1", "Apple M6", 16)),
            "a Mac18,1 with 16 GB is not"
        );
        assert!(
            !is_reference(&mac("Mac18,1", "Apple M5", 32)),
            "a Mac18,1 with another chip is not"
        );
        assert!(
            !is_reference(&mac("Mac14,2", "Apple M2", 16)),
            "a Mac14,2 is not"
        );
    }
}
