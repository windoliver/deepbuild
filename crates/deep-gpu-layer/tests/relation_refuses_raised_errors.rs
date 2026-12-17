use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Map, Value};

fn exposure_doubles_through_glass(dir: &std::path::Path) -> Value {
    let fixture: Value = serde_json::from_str(include_str!(
        "../fixtures/parity/relation/exposure-doubles.json"
    ))
    .expect("the fixture parses");
    let mut sides = Map::new();
    for (name, side) in fixture["sides"].as_object().expect("the fixture has sides") {
        let mut doc = side["doc"].clone();
        for item in doc["items"]
            .as_object_mut()
            .expect("the side has items")
            .values_mut()
        {
            if item["kind"] == "material@1" {
                item["params"]["transmission"] = json!(0.9);
            }
        }
        let path = dir.join(format!("{name}.json"));
        std::fs::write(&path, doc.to_string()).expect("the side's document writes");
        sides.insert(name.clone(), json!({"doc": path, "look": side["look"]}));
    }
    let call = json!({
        "call": "relation", "relation": "exposure-doubles", "size": fixture["size"],
        "frame": fixture["frame"], "fps": fixture["fps"], "sides": sides,
    });
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    child
        .stdin
        .take()
        .expect("deep-gpu takes input")
        .write_all(format!("{line}\n").as_bytes())
        .expect("the call writes");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let first = out.stdout.split(|b| *b == b'\n').next().unwrap_or_default();
    let reply: Value = serde_json::from_slice(first).expect("deep-gpu answers one line");
    reply["replies"][0].clone()
}

#[test]
fn a_relation_reading_the_exposed_frame_refuses_a_side_whose_draw_raised_device_errors() {
    let dir = std::env::temp_dir().join(format!("deep-5816-raised-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the folder makes");
    let reply = exposure_doubles_through_glass(&dir);
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(reply["code"], "render_failed", "{reply}");
    assert!(
        reply.to_string().contains("raised an error"),
        "the refusal names the device's error: {reply}"
    );
}
