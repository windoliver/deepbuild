use serde_json::{json, Value};

fn lamp() -> Value {
    json!({"params": {"circuit": {"nodes": ["neutral", "live", "lamp_in"], "parts": [
        {"id": "mains", "kind": "source_ac", "from": "live", "to": "neutral", "v_rms": 230, "f": 50},
        {"id": "sw", "kind": "switch", "from": "live", "to": "lamp_in", "closed_by": "sw"},
        {"id": "lamp", "kind": "load", "from": "lamp_in", "to": "neutral", "p_rated": 60, "v_rated": 230}
    ]}}})
}

fn elements(parts: Value, part: &str) -> Result<Vec<Value>, String> {
    let doc = json!({"items": {}, "inputs": {"parts": parts}});
    deep_logic::wiring::elements(&doc, "power", &lamp(), part, "", None)
}

#[test]
fn a_diagram_left_without_the_source_draws_the_switch_and_lamp_and_the_wire_between_them() {
    let shown = json!(["sw", "lamp"]);
    let ids = |part: &str| -> Vec<Value> {
        elements(shown.clone(), part)
            .unwrap()
            .iter()
            .map(|e| e["id"].clone())
            .collect()
    };
    assert_eq!(ids("nodes"), [json!("sw"), json!("lamp")]);
    assert_eq!(ids("edges"), [json!("wire:lamp_in")]);
    let wires = elements(shown.clone(), "wires").unwrap();
    assert_eq!(wires[0]["part"], json!(1));
    assert_eq!(wires[0]["vars"]["i"], json!("power.i_rms[2]"));
    let sets = elements(shown, "ladder").unwrap();
    assert!(!json!(sets).to_string().contains("mains"));
}

#[test]
fn a_diagram_with_every_part_draws_the_three_wires_of_the_lamp() {
    let edges = elements(json!([]), "edges").unwrap();
    assert_eq!(edges.len(), 3);
}

#[test]
fn parts_naming_no_part_of_the_circuit_is_refused_naming_it() {
    let refused = elements(json!(["mains", "bell"]), "nodes").unwrap_err();
    assert!(refused.contains("`bell`"), "{refused}");
}
