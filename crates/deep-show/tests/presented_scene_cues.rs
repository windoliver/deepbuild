mod common;

use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000007";

fn card_over_a_lamp() -> Value {
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let mut lamp = item("mark.box@1", "lamp", json!({"size": [2, 2, 2]}));
    lamp["at"] = json!({"pos": [0, 0, 0]});
    json!({"format": 1, "profile": "figure", "title": "Card", "description": "A card that fades in over a lamp.",
    "size": [800, 600], "camera": "cam", "packs": ["deepbuild/verbs@1.0.0"],
    "requires": {"modules": {"scene3d": "^1", "motion": "^1", "marks2d": "^1"}},
    "transport": {"span": "8s", "frame_rate": [30, 1]},
    "items": {
        "cam": item("camera@1", "cam", json!({"projection": "orthographic", "target": [0, 0, 0],
            "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8})),
        "lamp": lamp,
        "card": item("rect@1", "card", json!({"box": [40, 40, 120, 80], "paint": {"fill": {"role": "accent"}}})),
        "story": item("cues@1", "story", json!({"cues": [
            {"id": "wait", "span": "2s"},
            {"id": "in", "targets": ["card"], "kind": "fade_in", "span": "1s"},
        ]})),
    }})
}

fn presented(store: &common::Store, document: Value) -> Value {
    let mut world = common::world(&store.0, DOC);
    world["world"]["packs"] = common::packs("verbs");
    let show =
        json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": document}});
    common::canvas(&[world, show]).remove(1)["presented"].take()
}

fn presented_scene() -> Value {
    let store = common::Store::new("0687-cues");
    let presented = presented(&store, card_over_a_lamp());
    common::scene(&store.0, &presented)
}

fn opacity_at(doc: &Value, seconds: f64) -> f64 {
    let doc = doc.as_object().expect("an object");
    let program = Program::compile(doc).expect("the scene compiles");
    let mut state = program.state();
    let t = (seconds * 705_600_000.0) as i64;
    program.evaluate(t, Validity::Full, &mut state);
    let shown = items(doc, &program, &state);
    shown["card"]["adjust"]["opacity"].as_f64().unwrap_or(1.0)
}

#[test]
fn the_scene_the_app_draws_hides_a_card_before_its_fade_in_cue_and_shows_it_after() {
    let scene = presented_scene();
    assert_eq!(
        [opacity_at(&scene, 0.5), opacity_at(&scene, 4.0)],
        [0.0, 1.0],
        "the card's opacity at 0.5 s and 4 s in the scene the app draws"
    );
}

#[test]
fn the_picture_the_app_is_sent_of_a_flat_document_leaves_out_a_card_before_its_fade_in_cue() {
    let store = common::Store::new("0687-flat-cues");
    let mut faded = card_over_a_lamp();
    faded["camera"].take();
    faded["requires"] = json!({"modules": {"motion": "^1", "marks2d": "^1"}});
    let items = faded["items"].as_object_mut().expect("the items");
    items.retain(|id, _| ["card", "story"].contains(&id.as_str()));
    faded
        .as_object_mut()
        .expect("an object")
        .retain(|_, v| !v.is_null());
    let mut bare = faded.clone();
    bare["items"] = json!({});
    let [faded, bare] = [faded, bare].map(|document| {
        let presented = presented(&store, document);
        presented["layers"][0]["picture"].clone()
    });
    assert!(bare.is_string(), "a document without items has a picture");
    assert_eq!(
        faded, bare,
        "at 0 s the card isn't in the picture the app draws"
    );
}
