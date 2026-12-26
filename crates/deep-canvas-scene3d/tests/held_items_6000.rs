use std::collections::BTreeSet;

use deep_canvas::document::{check_in, recheck_with, Issue, Packs, Referrers};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_fonts as _;
use serde_json::{json, Value};

fn eyes_with_a_kit(turned: f64) -> Value {
    let block = |id: &str, parent: Option<&str>, at: [f64; 3]| {
        json!({"id": id, "kind": "mark.box@1", "layer": "main", "order": id, "name": id, "parent": parent,
            "params": {"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": at}})
    };
    json!({
        "format": 1, "profile": "scene", "size": [100, 100], "camera": "eyes", "transport": {"span": "1s"},
        "layers": {"main": {"writer": "author", "title": "Main", "order": "a0"}},
        "collections": {"kit": {"members": ["torch", "mug"], "held": {"camera": "eyes", "fov": 90, "depth": [0.05, 3]}}},
        "items": {
            "eyes": {"id": "eyes", "kind": "camera@1", "layer": "main", "order": "a0", "name": "eyes",
                "params": {"projection": "perspective", "position": [4, 2, 0], "target": [4.0 + turned, 2, turned - 1.0], "fov": 30}},
            "torch": block("torch", None, [0.0, 0.0, -1.0]), "lens": block("lens", Some("torch"), [0.0, 0.5, 0.0]),
            "mug": block("mug", None, [-0.5, 0.0, -1.0]), "road": block("road", None, [4.0, 2.0, -4.0])
        },
        "channels": {"raise": {"target": "items/torch/at/pos/1", "type": "f32", "keys": {
            "a": {"t": "0s", "value": 0, "interp": "linear"}, "b": {"t": "1s", "value": 1, "interp": "linear"}}}}
    })
}

fn at(doc: &Value, seconds: f64) -> Scene {
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(doc, &look, &mut labels).unwrap();
    let t = (seconds * deep_canvas::grammar::FLICKS_PER_SECOND as f64) as i64;
    let still = Default::default();
    frames.at(0, [100, 100], &still, &mut labels).unwrap();
    frames.at(t, [100, 100], &still, &mut labels).unwrap();
    frames.scene().clone()
}

fn named_at(scene: &Scene, pixel: [f64; 2]) -> Vec<String> {
    let hits = deep_canvas_scene3d::hit::through(scene, &[(pixel, true)]);
    hits.concat().into_iter().map(|h| h.item).collect()
}

#[test]
fn a_held_collection_stays_at_its_place_in_the_picture_with_the_children_its_members_carry() {
    for turned in [0.0, 1.0] {
        let scene = at(&eyes_with_a_kit(turned), 0.0);
        let places =
            [[50.0, 50.0], [50.0, 25.0], [25.0, 50.0]].map(|p| named_at(&scene, p).join(" "));
        assert_eq!(
            places,
            ["torch", "lens", "mug"],
            "the eyes turned by {turned}"
        );
    }
}

#[test]
fn a_channel_raises_a_held_item_in_the_picture_and_uncovers_what_the_scene_has_there() {
    let raised = at(&eyes_with_a_kit(0.0), 0.5);
    assert_eq!(named_at(&raised, [50.0, 25.0]), ["torch"]);
    assert_eq!(named_at(&raised, [50.0, 50.0]), ["road"]);
}

fn item(id: &str, kind: &str, params: Value) -> Value {
    json!({"id": id, "kind": kind, "layer": "main", "order": id, "name": id, "params": params})
}

fn build() -> Sealed {
    Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .seal()
        .expect("scene3d seals")
}

fn refused_at(doc: &Value) -> Vec<String> {
    let issues = check_in(doc, &build()).issues;
    let crossed = issues.iter().filter(|i| i.what.contains("camera holds"));
    crossed.map(|i| i.path.clone()).collect()
}

#[test]
fn a_name_that_mixes_a_held_place_with_a_place_in_the_world_is_refused_by_its_field() {
    let naming = |id: &str| {
        [
            (
                "mark.line@1",
                json!({"points": [[0, 0, 0], format!("{id}#tip")]}),
                "points/1",
            ),
            (
                "mark.line@1",
                json!({"trail": {"of": id, "span": 1}}),
                "trail/of",
            ),
            (
                "mark.line@1",
                json!({"edges": {"of": id, "kind": "all"}}),
                "edges/of",
            ),
            (
                "particles@1",
                json!({"emit": {"anchor": format!("{id}#tip")}}),
                "emit/anchor",
            ),
            (
                "effect@1",
                json!({"kind": "wave_field", "anchor": id}),
                "anchor",
            ),
            (
                "effect@1",
                json!({"kind": "arc", "arc": {"to": id}}),
                "arc/to",
            ),
            (
                "inset@1",
                json!({"face": format!("{id}#screen"), "size": [1, 1]}),
                "face",
            ),
        ]
    };
    for (kind, params, field) in naming("torch") {
        let mut doc = eyes_with_a_kit(0.0);
        doc["items"]["spark"] = item("spark", kind, params);
        assert_eq!(
            refused_at(&doc),
            [format!("items/spark/params/{field}")],
            "{kind}"
        );
    }
    for (kind, params, _) in naming("road") {
        let mut doc = eyes_with_a_kit(0.0);
        doc["items"]["spark"] = item("spark", kind, params);
        assert_eq!(refused_at(&doc), Vec::<String>::new(), "{kind} on the road");
    }
    let mut doc = eyes_with_a_kit(0.0);
    doc["items"]["cord"] = item("cord", "mark.line@1", json!({"points": ["torch", "mug"]}));
    doc["collections"]["kit"]["members"] = json!(["torch", "mug", "cord"]);
    assert_eq!(
        refused_at(&doc),
        Vec::<String>::new(),
        "a cord held with its ends"
    );
    doc["items"]["cord"]["params"]["points"][1] = json!("road");
    assert_eq!(refused_at(&doc), ["items/cord/params/points/1"]);
}

#[test]
fn a_camera_whose_lens_bends_the_picture_holds_nothing() {
    let mut doc = eyes_with_a_kit(0.0);
    doc["items"]["eyes"]["params"]["lens"] = json!({"mapping": "rectilinear"});
    assert_eq!(refused_at(&doc), Vec::<String>::new());
    doc["items"]["eyes"]["params"]["lens"] = json!({"mapping": "stereographic"});
    assert_eq!(refused_at(&doc), ["items/eyes/params/lens/mapping"]);
}

#[test]
fn an_overlay_tied_to_a_held_item_stands_where_the_picture_shows_the_item() {
    let mut doc = eyes_with_a_kit(1.0);
    doc["items"]["box"] = item("box", "frame@1", json!({"box": [0, 0, 10, 10]}));
    let tied = json!({"frame": "box", "anchor": {"item": "mug"}, "hide": "never"});
    doc["items"]["tag"] = item("tag", "overlay.frame@1", tied);
    let origin = at(&doc, 0.0).overlays[0].origin.expect("the tag shows");
    let places = origin.map(|v| (v * 1e6).round() / 1e6);
    assert_eq!(places, [25.0, 50.0]);
}

#[test]
fn what_is_on_screen_lists_a_held_item_at_its_place_in_the_picture() {
    let boxes = at(&eyes_with_a_kit(0.0), 0.0).boxes();
    let [x, y, w, h] = (boxes.iter().find(|(id, _)| id == "mug"))
        .expect("the mug is listed")
        .1;
    assert!(x < 25.0 && x + w > 25.0 && y < 50.0 && y + h > 50.0 && w < 12.0);
}

#[test]
fn a_window_on_a_second_camera_shows_the_letters_of_what_that_camera_holds() {
    let mut doc = eyes_with_a_kit(0.0);
    doc["items"]["guard"] = doc["items"]["eyes"].clone();
    doc["items"]["guard"]["id"] = json!("guard");
    doc["items"]["badge"] = item(
        "badge",
        "mark.text@1",
        json!({"text": "7", "size": 20, "paint": {"fill": {"role": "accent"}}}),
    );
    doc["items"]["badge"]["at"] = json!({"pos": [0, 0, -1]});
    doc["items"]["badge"]["held"] = json!({"camera": "guard"});
    doc["items"]["road"]["anchors"] = json!({"side": {"pos": [0, 0, 0.05]}});
    let through = json!({"face": "road#side", "size": [0.1, 0.1], "view": {"camera": "guard"}});
    doc["items"]["monitor"] = item("monitor", "inset@1", through);
    let scene = at(&doc, 0.0);
    let glyphs = &scene.views[0].held[0].layer.labels[0].glyphs;
    let ready: Vec<bool> = glyphs.iter().map(|g| g.atlas.is_some()).collect();
    assert_eq!(ready, [true], "the letters ready to draw");
}

fn told(issues: &[Issue]) -> Vec<String> {
    let mut out: Vec<String> = (issues.iter())
        .map(|i| format!("{} {} {:?}", i.code, i.path, i.ids))
        .collect();
    out.sort();
    out
}

fn with(doc: &Value, id: &str, item: Option<&Value>) -> Value {
    let mut doc = doc.clone();
    let items = doc["items"].as_object_mut().expect("items");
    match item {
        Some(item) => items.insert(id.to_string(), item.clone()),
        None => items.remove(id),
    };
    doc
}

#[test]
fn an_edit_near_a_held_item_is_checked_as_the_whole_document_is() {
    let sealed = build();
    let mut kit = eyes_with_a_kit(0.0);
    kit["requires"] = json!({"modules": {"scene3d": "^1"}});
    for name in ["id", "title", "description"] {
        kit[name] = json!("yard");
    }
    let mut guard = kit["items"]["eyes"].clone();
    guard["id"] = json!("guard");
    kit["items"]["guard"] = guard;
    let mut free = kit.clone();
    free["collections"] = json!({});
    let road = free["items"]["road"].clone();
    let mut held_road = road.clone();
    held_road["held"] = json!({"camera": "guard"});
    let mut moved_road = held_road.clone();
    moved_road["at"]["pos"][0] = json!(1.0);
    let cord = |to: &str| item("cord", "mark.line@1", json!({"points": [[0, 0, 0], to]}));
    let (to_road, to_torch) = (cord("road#side"), cord("torch#tip"));
    let held = with(&free, "road", Some(&held_road));
    let tied = with(&free, "cord", Some(&to_road));
    for sound in [&kit, &held, &tied] {
        assert_eq!(told(&check_in(sound, &sealed).issues), [""; 0]);
    }
    let crossed = with(&held, "cord", Some(&to_road));
    let mut unlike = Vec::new();
    for (what, was, id, now) in [
        ("a held item moves", &held, "road", Some(&moved_road)),
        ("its camera goes", &held, "guard", None),
        ("a line ties to it", &held, "cord", Some(&to_road)),
        ("a line ties to a held kit", &kit, "cord", Some(&to_torch)),
        (
            "a camera takes a line's end",
            &tied,
            "road",
            Some(&held_road),
        ),
        ("a camera lets go of it", &crossed, "road", Some(&road)),
    ] {
        let mut doc = with(was, id, now);
        let whole = told(&check_in(&doc, &sealed).issues);
        let before = check_in(was, &sealed).issues;
        let changed = BTreeSet::from([id.to_string()]);
        let packs = Packs::default();
        for named in [Referrers::of(was), Referrers::of(&doc)] {
            let again = recheck_with(&mut doc, &before, &changed, &sealed, &named, &packs);
            unlike.extend(again.filter(|i| told(i) != whole).map(|_| what));
        }
    }
    assert_eq!(unlike, [""; 0]);
}
