use deep_canvas::document::check_in;
use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Refused};
use deep_fonts as _;
use serde_json::{json, Value};

fn an_arm() -> Value {
    json!({
        "format": 1, "profile": "scene", "size": [100, 100], "camera": "eye", "transport": {"span": "1s"},
        "layers": {"main": {"writer": "author", "title": "Main", "order": "a0"}},
        "items": {
            "eye": {"id": "eye", "kind": "camera@1", "layer": "main", "order": "a0", "name": "eye",
                "params": {"projection": "perspective", "position": [0, 1, 4], "target": [0, 1, 0], "fov": 40}},
            "arm": {"id": "arm", "kind": "mesh.asset@1", "layer": "main", "order": "a1", "name": "arm",
                "params": {"sha256": "1".repeat(64), "node": {"scene": 0}}}
        }
    })
}

fn unresolved(doc: &Value) -> Vec<String> {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .seal()
        .expect("scene3d seals");
    let issues = check_in(doc, &sealed).issues;
    let unresolved = issues.iter().filter(|i| i.code == "ref_unresolved");
    unresolved.map(|i| i.path.clone()).collect()
}

fn driven(field: &str) -> Vec<String> {
    let mut doc = an_arm();
    doc["drivers"] = json!({"turn": {"target": format!("items/arm#hand/{field}"), "expr": "1", "vars": {}, "fallback": 0}});
    unresolved(&doc)
}

fn channel(target: String, ty: &str) -> Value {
    let value = if ty == "f32" {
        json!(1)
    } else {
        json!([1, 1, 1])
    };
    json!({"target": target, "type": ty, "keys": {"a": {"t": "0s", "value": value}}})
}

#[test]
fn a_driver_writes_one_number_of_a_bones_rotation_and_of_no_other_field() {
    for field in ["at/rot/0", "at/rot/1", "at/rot/2", "at/rot/3"] {
        assert_eq!(driven(field), [""; 0], "{field}");
    }
    for field in [
        "at/rot/4",
        "at/rot/x",
        "at/rot/0/1",
        "at/pos/0",
        "at/scale/1",
    ] {
        assert_eq!(driven(field), ["drivers/turn/target"], "{field}");
    }
}

#[test]
fn a_driver_writes_no_number_of_another_kinds_part() {
    let mut doc = an_arm();
    doc["items"]["arm"] = json!({"id": "arm", "kind": "mark.box@1", "layer": "main", "order": "a1",
        "name": "arm", "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}});
    doc["drivers"] = json!({"turn": {"target": "items/arm#hand/at/rot/0", "expr": "1", "vars": {}, "fallback": 0}});
    assert_eq!(unresolved(&doc), ["drivers/turn/target"]);
}

#[test]
fn a_driver_on_a_bone_the_model_lacks_is_refused_when_drawn() {
    let model = include_bytes!("../../deep-show/gallery/skin_01_lamp.glb");
    let drawn = |bone: &str| -> Result<(), Refused> {
        let mut doc = an_arm();
        doc["drivers"] = json!({"turn": {"target": format!("items/arm#{bone}/at/rot/2"), "expr": "9", "vars": {}, "fallback": 0}});
        let look = Look3::read(&json!({"roles": {}})).unwrap();
        let read = |_: &str| Some(model.to_vec());
        evaluate_with(&doc, 0, &look, &mut Labels::new(), &read).map(|_| ())
    };
    assert_eq!(drawn("lower"), Ok(()));
    assert!(drawn("lowr").is_err());
}

#[test]
fn a_channel_writes_a_bones_whole_rotation_never_one_number_of_it() {
    let keyed = |field: &str, ty: &str| {
        let mut doc = an_arm();
        doc["channels"] = json!({"turn": channel(format!("items/arm#hand/{field}"), ty)});
        unresolved(&doc)
    };
    assert_eq!(keyed("at/rot", "vec3"), [""; 0]);
    assert_eq!(keyed("at/rot/0", "f32"), ["channels/turn/target"]);
}

#[test]
fn a_clips_channel_on_a_bone_writes_its_whole_rotation_never_one_number_of_it() {
    let placed = |field: &str, ty: &str| {
        let mut doc = an_arm();
        doc["clips"] = json!({"wave": {"slots": {"hand": {"type": "item", "required": true}}, "span": "1s",
            "channels": {"turn": channel(format!("slot:hand/{field}"), ty)}}});
        doc["placements"] =
            json!({"waving": {"clip": "wave", "slots": {"hand": "arm#hand"}, "start": "0s"}});
        unresolved(&doc)
    };
    assert_eq!(placed("at/rot", "vec3"), [""; 0]);
    assert_eq!(
        placed("at/rot/0", "f32"),
        ["clips/wave/channels/turn/target"]
    );
}
