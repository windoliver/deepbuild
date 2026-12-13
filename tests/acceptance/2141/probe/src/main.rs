use std::path::Path;
use std::sync::Arc;

use deep_fonts as _;
use deep_gpu::device::{Backend, Gpu};
use deep_marks_vello::tables::tables;
use deep_text::atlas::Atlas;
use deep_text::{Shaper, Spec};
use serde_json::{json, Map, Value};

const DEVICE_SIZE: f32 = 48.;

fn gpu_opens() -> Value {
    match Gpu::open(Backend::Gpu) {
        Ok(_) => json!({ "opened": true }),
        Err(said) => json!({ "opened": false, "said": said }),
    }
}

fn read_document(path: &str) -> Map<String, Value> {
    let text = std::fs::read_to_string(path).expect("the document file reads");
    serde_json::from_str(&text).expect("the document file is a JSON object")
}

fn inline_tables(doc_path: &str, evidence: &str) -> Value {
    let mut doc = read_document(doc_path);
    match tables(&mut doc, Some(Path::new(evidence))) {
        Ok(()) => json!({ "inlined": true }),
        Err(refused) => json!({ "refused": { "code": refused.code, "path": refused.path } }),
    }
}

fn inline_tables_slicing_bytes(doc_path: &str, evidence: &str) -> Value {
    let doc = read_document(doc_path);
    let evidence = Some(Path::new(evidence));
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        for (name, column) in item["params"]["columns"].as_object().into_iter().flatten() {
            let hash = doc["assets"][column["from"].as_str().unwrap_or("")]["sha256"]
                .as_str()
                .unwrap_or("");
            let file = evidence
                .filter(|_| hash.len() == 64)
                .and_then(|e| std::fs::read(e.join(&hash[..2]).join(&hash[2..])).ok());
            if file.is_none() {
                let path = format!("items/{id}/params/columns/{name}: {hash}");
                return json!({ "refused": { "code": "asset_missing", "path": path } });
            }
        }
    }
    json!({ "inlined": true })
}

fn placed_width(atlas: &mut Atlas, font: &deep_text::FontData, glyph: u32, coords: &Arc<[i16]>) -> Value {
    match atlas.glyph(font, glyph, coords, DEVICE_SIZE) {
        Some(p) => json!({ "w": p.w, "h": p.h }),
        None => Value::Null,
    }
}

fn place_heavy_m(drop_coords: bool) -> Value {
    let mut shaper = Shaper::new();
    let shaped = shaper.shape(&Spec {
        family: "Inter",
        size: DEVICE_SIZE,
        weight: 900,
        ..Spec::label("M")
    });
    let Some(g) = shaped.glyphs.first() else {
        return json!({ "shaped": 0 });
    };
    let none: Arc<[i16]> = Arc::from(Vec::new());
    let given = if drop_coords { none.clone() } else { g.coords.clone() };
    let mut atlas = Atlas::new();
    let with = placed_width(&mut atlas, &g.font, g.id, &given);
    let without = placed_width(&mut atlas, &g.font, g.id, &none);
    json!({ "shaped": shaped.glyphs.len(), "coords": g.coords.to_vec(), "with": with, "without": without })
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |i: usize| args.get(i).map(String::as_str).unwrap_or("");
    let answer = match arg(0) {
        "gpu" => gpu_opens(),
        "table" => inline_tables(arg(1), arg(2)),
        "table-planted-byte-slice" => inline_tables_slicing_bytes(arg(1), arg(2)),
        "atlas" => place_heavy_m(false),
        "atlas-planted-no-coords" => place_heavy_m(true),
        other => json!({ "unknown": other }),
    };
    println!("{answer}");
}
