use super::{scene_of, ONE_PANEL};
use crate::scene_view::{
    evaluated, load, lock, maps::Stored, Ask, Labels, Offsets, SceneView, Told,
};
use deep_gpu::device::{Backend, Gpu};
use serde_json::{json, Value};

pub(super) fn with_operators(doc: &mut Value) {
    let step = |op: &str, args: Value| json!({"op": op, "args": args});
    let rows = json!({"origin": "composed", "about": "Every other row of an 8 by 8 grid.",
        "inputs": {}, "steps": {
            "e": step("element@1", json!({})), "gy": step("div@1", json!({"a": "e", "b": 8})),
            "odd": step("rem@1", json!({"a": "gy", "b": 2})),
            "f": step("convert@1", json!({"x": "odd", "to": "f32"})),
            "w": step("write@1", json!({"buf": "rows", "i": "e", "v": "f"}))},
        "outputs": {"rows": {"storage": {"type": "f32", "count": 64}}},
        "elements": 64, "workgroup": 64, "cost": {"ns_per_element": 1}});
    let lines = json!({"origin": "composed", "about": "The rows as dark lines.",
        "inputs": {"rows": {"type": "f32", "count": 64, "range": [0, 1],
                            "from": {"storage": {"op": "rows", "output": "rows"}}}},
        "steps": {
            "uv": step("screen_uv@1", json!({})), "v": step("split@1", json!({"x": "uv", "pick": "y"})),
            "vs": step("mul@1", json!({"a": "v", "b": 8})), "vf": step("floor@1", json!({"x": "vs"})),
            "vu": step("convert@1", json!({"x": "vf", "to": "u32"})),
            "row": step("min@1", json!({"a": "vu", "b": 7})), "cell": step("mul@1", json!({"a": "row", "b": 8})),
            "r": step("read@1", json!({"buf": "rows", "i": "cell"})),
            "k": step("sub@1", json!({"a": 1.0, "b": "r"})),
            "out": step("compose@1", json!({"x": "k", "y": "k", "z": "k", "w": 1.0}))},
        "outputs": {"color": "out", "blend": "replace"}, "chain": "effects", "order": "a0",
        "resolution": "full", "cost": {"ns_per_px": 1}, "fallback": "look"});
    for (k, (id, kind, params)) in [
        ("rows", "gpu.compute@1", rows),
        ("lines", "gpu.pass@1", lines),
    ]
    .into_iter()
    .enumerate()
    {
        doc["items"][id] = json!({"id": id, "name": id, "kind": kind, "layer": "main",
                                  "order": format!("b{k}"), "params": params});
    }
}

fn drawn_after(view: &mut SceneView, dir: &std::path::Path, sha: &str, doc: &Value) -> Told {
    let kept = dir.join(&sha[..2]);
    std::fs::create_dir_all(&kept).expect("a folder");
    std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
    view.show(&scene_of(sha, None));
    let asked = lock(&view.told).answered;
    let frame = Ask::Frame {
        t: 0,
        room: [64, 64],
        offsets: Default::default(),
        still: false,
    };
    view.asks.send(frame).expect("the render thread runs");
    let start = std::time::Instant::now();
    while lock(&view.told).answered == asked {
        assert!(start.elapsed().as_secs() < 60, "the frame is answered");
        std::thread::yield_now();
    }
    lock(&view.told).clone()
}

#[test]
fn the_view_declares_a_documents_operators_first_and_after_a_revision() {
    let dir = std::env::temp_dir().join(format!("deep-5710-app-{}", std::process::id()));
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
    let plain = json!({"format": 1, "size": [64, 64], "camera": "cam", "seed": 3,
        "items": {
            "cam": item("cam", "camera@1", json!({"position": [0, 2, 7], "target": [0, 0, 0], "fov": 40})),
            "box": item("box", "mark.box@1", json!({"size": [1, 1, 1]})),
        },
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}});
    let mut operated = plain.clone();
    with_operators(&mut operated);
    let _alone = lock(&ONE_PANEL);
    let _panel = crate::show::CanvasPanel::new(dir.clone());
    let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
    let mut first = SceneView::on(dir.clone(), Some(gpu.clone()));
    let opened_on = drawn_after(&mut first, &dir, &"c".repeat(64), &operated);
    let mut kept = SceneView::on(dir.clone(), Some(gpu));
    let before = drawn_after(&mut kept, &dir, &"d".repeat(64), &plain);
    let added = drawn_after(&mut kept, &dir, &"f".repeat(64), &operated);
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(
        (opened_on.reason, opened_on.drawn),
        (None, 1),
        "the first frame draws the operators"
    );
    assert_eq!(
        (before.reason, before.drawn),
        (None, 1),
        "the plain document draws"
    );
    assert_eq!(
        (added.reason, added.drawn),
        (None, 2),
        "the revision with an operator draws on the same view"
    );
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_pass_listed_before_the_operator_it_reads_draws_what_it_draws_listed_after() {
    let dir = std::env::temp_dir().join(format!("deep-5710-order-{}", std::process::id()));
    let mut listed_after = json!({"format": 1, "size": [64, 64], "camera": "cam", "seed": 3,
        "items": {"cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
            "params": {"position": [0, 2, 7], "target": [0, 0, 0], "fov": 40}}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}});
    with_operators(&mut listed_after);
    let mut listed_before = listed_after.clone();
    let items = listed_before["items"].as_object_mut().expect("items");
    let rows = items.remove("rows").expect("the compute operator");
    items.insert("rows".into(), rows);
    assert_eq!(items.keys().collect::<Vec<_>>(), ["cam", "lines", "rows"]);
    let opened = |digit: &str, doc: &Value| {
        let mut view = SceneView::new(dir.clone(), false);
        let told = drawn_after(&mut view, &dir, &digit.repeat(64), doc);
        assert_eq!(told.reason, None);
        view.read(told.drawn).expect("the frame is kept").0
    };
    let (after, before) = (opened("a", &listed_after), opened("b", &listed_before));
    let _ = std::fs::remove_dir_all(&dir);
    let row = |y: usize| &after[y * 64 * 4..][..4];
    assert_ne!(row(4), row(12), "the pass draws its lines");
    assert!(
        after == before,
        "the pass listed first draws before its rows are written"
    );
}

#[test]
fn a_scene_whose_picture_is_gone_opens_and_names_it_until_a_revision_brings_it() {
    let (gone, stored) = ("a".repeat(64), "b".repeat(64));
    let read = |of: &str| (of == stored).then(Vec::new);
    let of = |paper: Value| {
        json!({"size": [320, 240], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
        "items": {
            "cam": {"kind": "camera@1", "params": {"position": [0, 2, 9], "target": [0, 0, 0], "fov": 40}},
            "paper": {"kind": "material@1", "params": paper},
            "box": {"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "material": "paper"},
        }})
    };
    let mapped = |sha: &str| of(json!({"maps": {"base_color": sha}}));
    let operated = |sha: &str| {
        let mut doc = of(json!({"op": "photo"}));
        doc["items"]["photo"] = json!({"kind": "gpu.material@1", "params": {
            "origin": "composed", "about": "A picture on a box.",
            "inputs": {"picture": {"type": "texture", "from": {"texture": sha}}},
            "steps": {"uv": {"op": "uv0@1"},
                "seen": {"op": "sample@1", "args": {"tex": "picture", "uv": "uv"}},
                "color": {"op": "split@1", "args": {"x": "seen", "pick": "xyz"}}},
            "outputs": {"base_color": "color"}, "cost": {"ns_per_px": 50}}});
        doc
    };
    let told = |doc: Value| {
        let held = load(doc, None, &read).unwrap_or_else(|why| panic!("{why:?}"));
        let (mut labels, mut maps) = (Labels::new(), Stored(&read));
        let none = Offsets::default();
        let at = (0, false);
        evaluated(&held, at, [320, 240], &none, &mut labels, &read, &mut maps)
            .err()
            .map(|why| why.recorded)
    };
    for (doc, at) in [
        (
            &mapped as &dyn Fn(&str) -> Value,
            "items/paper/params/maps/base_color",
        ),
        (&operated, "items/photo/params/inputs/picture/from/texture"),
    ] {
        assert_eq!(told(doc(&gone)), Some(format!("asset_missing: {at}")));
        assert_eq!(told(doc(&stored)), None);
    }
}
