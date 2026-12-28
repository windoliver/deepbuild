use deep_canvas::document::{check_in, expands};
use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;

#[test]
fn an_animation_layer_is_a_kind_a_build_with_motion_knows() {
    let doc = json!({
        "format": 1, "id": "doc-1", "profile": "film", "title": "T", "description": "D",
        "size": [10, 10],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "walk": {"id": "walk", "kind": "anim.layer@1", "layer": "main", "name": "Walk",
                "order": "a0",
                "params": {"target": "walk", "order": "a0", "blend": "add", "mute": true,
                    "placements": []}}
        }
    });
    let core = check_in(
        &doc,
        &Registry::new(BuildSet::Core).seal().expect("core seals"),
    );
    assert!(
        core.issues.iter().any(|i| i.code == "module_missing"),
        "{:?}",
        core.issues
    );
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .seal()
        .expect("motion seals");
    let result = check_in(&doc, &sealed);
    assert!(result.ok, "{:?}", result.issues);
    assert!(
        result.notices.iter().all(|n| n.code != "unknown_kind"),
        "{:?}",
        result.notices
    );
}

fn moves(channels: Value) -> Value {
    let channels: Value = (channels.as_object().into_iter().flatten())
        .map(|(path, to)| {
            let from = if to.is_array() { json!([0, 0, 0]) } else { json!(0) };
            let ty = if to.is_array() { "vec3" } else { "f32" };
            let keys = json!({"a": {"t": 0, "value": from, "ease": "linear"}, "b": {"t": "1s", "value": to}});
            let target = format!("slot:who/at/{path}");
            (path.replace('/', "-"), json!({"target": target, "type": ty, "keys": keys}))
        })
        .collect();
    json!({"slots": {"who": {"type": "item", "required": true}}, "span": "1s", "channels": channels})
}

fn layer(id: &str, target: &str, order: &str, clip: &str, more: Value) -> Value {
    let placement =
        json!({"clip": clip, "slots": {"who": target}, "start": "0s", "extend": {"after": "hold"}});
    let mut params = json!({"target": target, "order": order, "placements": [placement]});
    for (field, value) in more.as_object().into_iter().flatten() {
        params[field] = value.clone();
    }
    json!({"id": id, "kind": "anim.layer@1", "layer": "main", "name": id, "order": id, "params": params})
}

fn stands(doc: &Value, t: i64) -> Value {
    let doc = doc.as_object().expect("an object");
    let program = Program::compile(doc).expect("the document plays");
    let mut state = program.state();
    program.evaluate(t, Validity::Full, &mut state);
    let items = items(doc, &program, &state);
    json!([items["card"]["at"], items["pin"]["at"]])
}

#[test]
fn the_form_a_document_is_drawn_in_holds_what_its_layers_play_and_no_layer() {
    let mark = |id: &str| {
        json!({"id": id, "kind": "rect@1", "layer": "main", "name": id, "order": id,
        "params": {"box": [0, 0, 4, 4]}, "at": {"pos": [0, 0, 0], "rot": [0, 0, 0]}})
    };
    let rows = [
        mark("card"),
        mark("pin"),
        layer("over", "card", "c", "right", json!({})),
        layer("under", "card", "a", "down", json!({})),
        layer(
            "added",
            "card",
            "d",
            "down",
            json!({"blend": "add", "influence": 0.5}),
        ),
        layer("quiet", "card", "e", "down", json!({"mute": true})),
        layer(
            "alone",
            "pin",
            "a",
            "turn",
            json!({"solo": true, "mask": ["items/pin/at/rot"]}),
        ),
        layer("silenced", "pin", "b", "right", json!({})),
    ];
    let items: Value = rows
        .into_iter()
        .map(|i| (i["id"].as_str().expect("an ID").to_string(), i))
        .collect();
    let doc = json!({"format": 1, "id": "doc-1", "profile": "figure", "title": "T", "description": "D",
        "size": [100, 100], "transport": {"span": "2s"},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "clips": {"right": moves(json!({"pos": [40, 0, 0]})), "down": moves(json!({"pos": [0, 20, 0]})),
            "turn": moves(json!({"pos": [8, 8, 0], "rot/2": 90}))},
        "items": items});
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .seal()
        .expect("motion seals");
    let result = check_in(&doc, &sealed);
    assert!(result.ok, "{:?}", result.issues);
    let drawn = expands::drawn(&doc, &result.expansions);
    let kinds: Vec<&Value> = (drawn["items"].as_object().into_iter().flatten())
        .map(|(_, item)| &item["kind"])
        .collect();
    assert_eq!(kinds, ["rect@1", "rect@1"], "a layer is no item to draw");
    for (t, card, turned) in [
        (SECOND / 2, [20.0, 5.0, 0.0], 45.0),
        (SECOND, [40.0, 10.0, 0.0], 90.0),
    ] {
        let played =
            json!([{"pos": card, "rot": [0, 0, 0]}, {"pos": [0, 0, 0], "rot": [0, 0, turned]}]);
        for (form, doc) in [("as written", &doc), ("as drawn", &drawn)] {
            let numbers = |v: &Value| -> Vec<f64> {
                let vector = |p: &str| v.pointer(p).and_then(Value::as_array).cloned();
                (["/0/pos", "/0/rot", "/1/pos", "/1/rot"].into_iter())
                    .flat_map(|p| vector(p).unwrap_or_else(|| panic!("{p} in {v}")))
                    .map(|n| n.as_f64().expect("a number"))
                    .collect()
            };
            assert_eq!(numbers(&stands(doc, t)), numbers(&played), "{form} at {t}");
        }
    }
}
