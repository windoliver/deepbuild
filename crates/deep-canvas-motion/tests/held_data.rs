use deep_canvas_motion::eval::{shown_doc, shown_values, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

const S: i64 = 705_600_000;

fn doc() -> Map<String, Value> {
    let Value::Object(d) = json!({"format": 1, "id": "tags", "size": [100, 100],
        "transport": {"span": "4s"},
        "data": {"tag": {"source": "story", "value": "0.1 J"}, "lit": {"source": "story", "value": false}},
        "items": {},
        "channels": {
            "tag": {"target": "data/tag", "type": "enum", "keys": {
                "a": {"t": "0s", "value": "0.1 J"}, "b": {"t": "2s", "value": "no number"}}},
            "lit": {"target": "data/lit", "type": "bool", "keys": {
                "a": {"t": "0s", "value": false}, "b": {"t": "2s", "value": true}}}}})
    else {
        unreachable!()
    };
    d
}

#[test]
fn a_keyed_enum_or_bool_data_value_shows_as_its_label_or_bool() {
    let d = doc();
    let p = Program::compile(&d).expect("the document reads");
    let at = |t: i64| {
        let mut s = p.state();
        p.evaluate(t, Validity::Full, &mut s);
        s
    };
    let shown = |t: i64| {
        let v = shown_values(&d, &p, &at(t));
        (v["data"]["tag"].clone(), v["data"]["lit"].clone())
    };
    assert_eq!(shown(S), (json!("0.1 J"), json!(false)));
    assert_eq!(shown(3 * S), (json!("no number"), json!(true)));
    let drawn = shown_doc(&d, &p, &at(3 * S));
    assert_eq!(drawn["data"]["tag"]["value"], json!("no number"));
}
