mod draws;

use deep_canvas_effects::fx;
use draws::{param_set, param_spec, pixels, premultiplied_image, record, SEEDED_SETS};
use serde_json::{json, Map, Value};

fn main() {
    let img = premultiplied_image();
    let mut operators = Map::new();
    for n in fx::library() {
        let spec = param_spec(&n.graph);
        let mut sets = Vec::new();
        for set in 0..=SEEDED_SETS {
            let params = param_set(&n.name, &spec, set);
            let px = pixels(&n.graph, &params, &img)
                .unwrap_or_else(|e| panic!("{} at set {set} ({}): {e}", n.name, Value::Object(params.clone())));
            sets.push(json!(record(&px)));
        }
        let mut entry = spec.as_object().cloned().unwrap_or_default();
        entry.insert("pixels".into(), Value::Array(sets));
        operators.insert(n.name.clone(), Value::Object(entry));
    }
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/3799/base-pixels.json");
    let lines: Vec<String> = operators
        .iter()
        .map(|(name, entry)| format!("  {}: {}", json!(name), entry))
        .collect();
    let text = format!("{{\n{}\n}}\n", lines.join(",\n"));
    std::fs::write(path, text).expect("the fixture is written");
    println!("wrote {} operators to tests/acceptance/3799/base-pixels.json", operators.len());
}
