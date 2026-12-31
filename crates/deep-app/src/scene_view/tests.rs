use super::{fitted, held, lacks};
#[cfg(target_os = "macos")]
use crate::show::{CanvasPanel, Presented};
#[cfg(target_os = "macos")]
use deep_canvas::scope::{Planted, Scope};
use deep_gpu::counted::{Reading, Wgpu};
use deep_gpu::device::{Backend, Gpu};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, canvas, point, px, size, App, Bounds, Context, Dispatcher, Hsla, Offscreen, Paint,
    Pixels, Primitive, Window, WindowBounds, WindowId, WindowOptions,
};
use deep_shell::Band;
#[cfg(target_os = "macos")]
use serde_json::Map;
use serde_json::{json, Value};
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;

#[path = "operators/tests.rs"]
mod operators;
#[path = "still/tests.rs"]
mod still;

static ONE_PANEL: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn scene_of(form: &str, look: Option<&str>) -> super::Played {
    super::Played {
        form: form.to_owned(),
        look: look.map(str::to_owned),
        ..Default::default()
    }
}

fn scene(more: Value) -> Value {
    let mut doc = json!({"requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
                         "items": {"box": {"kind": "mark.box@1"}}});
    for (field, value) in more.as_object().into_iter().flatten() {
        doc[field] = value.clone();
    }
    doc
}

#[test]
fn a_document_naming_no_look_draws_in_the_session_look_it_is_handed() {
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let session = super::session_look(&chalk).expect("the chalk look resolves");
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "layer": "main", "order": "a0", "params": params});
    let doc = json!({"size": [320, 240], "camera": "cam",
    "requires": {"modules": {"scene3d": "^1"}},
    "items": {
        "cam": item("cam", "camera@1", json!({"position": [0, 2, 9], "target": [0, 0, 0], "fov": 40})),
        "above": item("above", "camera@1", json!({"position": [0.01, 12, 0], "target": [0, 0, 0], "fov": 40})),
        "box": item("box", "mark.box@1", json!({"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}})),
        "from-above": item("from-above", "overlay.view@1",
            json!({"camera": "above", "size": [0.4, 0.4], "border": "ink"})),
    }});
    let drawn = |session| {
        let held =
            super::load(doc.clone(), session, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
        let placed = super::hosted::placed(&held, [320, 240]).expect("the view overlay is placed");
        (
            held.look.look.roles.clone(),
            held.look.ty.clone(),
            placed[0].border,
        )
    };
    let (roles, ty, border) = drawn(Some(&session));
    assert_eq!(
        roles, session.light,
        "the frame's roles are the session look's"
    );
    assert_eq!(
        ty, session.light_type,
        "the frame's type is the session look's"
    );
    assert_eq!(
        Some(&border),
        session.light.get("ink"),
        "the view's border is the session look's ink"
    );
    assert_ne!(
        drawn(None).0,
        roles,
        "with no session look the frame keeps the clean look's roles"
    );
}

#[test]
fn a_shot_draws_in_the_look_it_names_from_its_cut_on() {
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let sha = "c".repeat(64);
    let read = |of: &str| (of == sha).then(|| chalk.to_string().into_bytes());
    let doc = json!({"size": [320, 240], "camera": "cam",
    "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
    "assets": {"night": {"sha256": sha}},
    "transport": {"span": "2s"},
    "shots": {
        "one": {"start": "0s", "end": "1s", "camera": "cam"},
        "two": {"start": "1s", "end": "2s", "camera": "cam", "look": "night"},
    },
    "transitions": {"meet": {"from": "one", "to": "two", "kind": "cross_fade", "span": "0.5s"}},
    "items": {
        "cam": {"kind": "camera@1", "params": {"position": [0, 2, 9], "target": [0, 0, 0], "fov": 40}},
        "box": {"kind": "mark.box@1", "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}},
    }});
    let held = super::load(doc.clone(), None, &read).unwrap_or_else(|why| panic!("{why:?}"));
    let roles = |t: i64| {
        let (mut labels, mut stored) = (super::Labels::new(), super::maps::Stored(&read));
        let none = super::Offsets::default();
        let at = (t, false);
        let drawn = super::evaluated(
            &held,
            at,
            [320, 240],
            &none,
            &mut labels,
            &read,
            &mut stored,
        );
        drawn.unwrap_or_else(|why| panic!("{why:?}")).0.look.roles
    };
    let second = super::FLICKS as i64;
    assert_eq!(
        roles(second - 1),
        held.look.look.roles,
        "the document's own"
    );
    let night = roles(second);
    assert_eq!(
        night,
        super::session_look(&chalk).expect("it resolves").light
    );
    assert_ne!(night, held.look.look.roles);
    let missing = super::load(doc, None, &|_| None)
        .err()
        .expect("no such look");
    assert_eq!(missing.recorded, "asset_missing: shots/two/look");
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
        let held = super::load(doc, None, &read).unwrap_or_else(|why| panic!("{why:?}"));
        let (mut labels, mut maps) = (super::Labels::new(), super::maps::Stored(&read));
        let none = super::Offsets::default();
        let at = (0, false);
        super::evaluated(
            &held,
            at,
            [320, 240],
            &none,
            &mut labels,
            &read,
            &mut maps,
        )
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

#[test]
fn a_frame_fits_its_room_at_the_documents_own_shape() {
    assert_eq!(fitted(&json!({"size": [480, 360]}), [960, 720]), [960, 720]);
    assert_eq!(fitted(&json!({"size": [960, 540]}), [800, 600]), [800, 450]);
    assert_eq!(fitted(&json!({"size": [300, 600]}), [800, 600]), [300, 600]);
}

#[test]
fn a_document_the_view_cannot_draw_whole_gives_its_reason() {
    let held = held().expect("the view's modules seal");
    let said = |more: Value| lacks(&scene(more), held).map(|why| why.recorded);
    let drawn = [
        json!({}),
        json!({"requires": {"modules": {"scene3d": "^1", "effects": "^1"}}}),
        json!({"requires": {"modules": {"scene3d": "^1", "building": "^1"}}}),
        json!({"requires": {"modules": {"scene3d": "^1", "input": "^1", "data": "^1"}}}),
        json!({"requires": {"modules": {"scene3d": "^1", "vector": "^1"}}}),
        json!({"items": {"title": {"kind": "text@1"}}}),
        json!({"look": {"asset": "look@1"}}),
        json!({"shots": {}}),
        json!({"items": {"set": {"kind": "arrange@1"}}}),
        json!({"items": {"inset": {"kind": "overlay.view@1"}}}),
        json!({"items": {"tag": {"kind": "overlay.frame@1"}}}),
    ];
    for more in drawn {
        assert_eq!(said(more.clone()), None, "{more}");
    }
    let physics = json!({"requires": {"modules": {"scene3d": "^1", "physics": "^1"}}});
    assert_eq!(said(physics).as_deref(), Some("module_missing: physics"));
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_frame_draws_through_the_post_stage() {
    let dir = std::env::temp_dir().join(format!("deep-1719-panel-{}", std::process::id()));
    let drawn = |shadow: bool, count: u32| {
        let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
        let mut items = json!({
            "cam": item("cam", "camera@1", json!({"position": [4, 6, 8], "target": [0, 0, 0], "fov": 40})),
            "sun": item("sun", "light.sun@1", json!({"illuminance": 3, "shadow": shadow})),
            "box": item("box", "mark.box@1", json!({"size": [1, 2, 1]})),
            "slab": item("slab", "mark.box@1", json!({"size": [6, 0.2, 6]})),
        });
        items["sun"]["at"] = json!({"rot": [-40, 30, 0]});
        items["slab"]["at"] = json!({"pos": [0, -1.1, 0]});
        if count > 0 {
            let emit = json!({"count": count, "emit": {"rate": 1000}, "life": [1, 2]});
            items["sparks"] = item("sparks", "particles@1", emit);
        }
        let doc = json!({"size": [160, 120], "camera": "cam", "seed": 7, "items": items,
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}});
        let sha = "a".repeat(64);
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
        let mut view = super::SceneView::new(dir.clone(), false);
        view.show(&scene_of(&sha, None));
        let frame = super::Ask::Frame {
            t: 705_600_000,
            room: [160, 120],
            offsets: Default::default(),
            still: false,
        };
        view.asks.send(frame).expect("the render thread runs");
        let bytes = view.read(1).map(|(bytes, _)| bytes);
        bytes.unwrap_or_else(|| panic!("no frame: {:?}", view.reason()))
    };
    let plain = drawn(false, 0);
    assert_eq!(plain, drawn(false, 0), "a still frame draws the same twice");
    assert_ne!(plain, drawn(true, 0), "the sun's shadow draws nothing");
    assert_ne!(plain, drawn(false, 400), "the particles draw nothing");
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn lesson(dir: &std::path::Path, more: Value) -> super::SceneView {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
    let mut doc = json!({"size": [160, 120], "camera": "cam", "seed": 7,
        "items": {
            "cam": item("cam", "camera@1", json!({"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40})),
            "sun": item("sun", "light.sun@1", json!({"illuminance": 3})),
            "card": item("card", "mark.box@1", json!({"size": [2, 1.4, 0.2], "paint": {"fill": {"role": "accent"}}})),
        },
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}});
    for (field, value) in more.as_object().into_iter().flatten() {
        match field.as_str() {
            "items" => {
                for (id, it) in value.as_object().into_iter().flatten() {
                    doc["items"][id] = it.clone();
                }
            }
            _ => doc[field] = value.clone(),
        }
    }
    let sha = "b".repeat(64);
    keep(dir, &sha, &doc);
    let mut view = super::SceneView::new(dir.to_path_buf(), false);
    view.show(&scene_of(&sha, None));
    view
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn keep(dir: &std::path::Path, sha: &str, what: &Value) {
    let kept = dir.join(&sha[..2]);
    std::fs::create_dir_all(&kept).expect("a folder");
    std::fs::write(kept.join(&sha[2..]), what.to_string()).expect("it is kept");
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn a_title() -> Value {
    json!({"id": "title", "kind": "text@1", "layer": "main", "name": "title", "order": "a1",
        "params": {"text": "Energy", "at": [10, 10], "size": 28, "font": "body", "paint": {"fill": {"role": "ink"}}}})
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn ask(view: &super::SceneView, t: i64) {
    let frame = super::Ask::Frame {
        t,
        room: [160, 120],
        offsets: Default::default(),
        still: false,
    };
    view.asks.send(frame).expect("the render thread runs");
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn soon(done: impl Fn() -> bool) -> bool {
    let until = std::time::Instant::now() + std::time::Duration::from_secs(60);
    while !done() && std::time::Instant::now() < until {
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    done()
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn items_after(view: &super::SceneView, answered: u64) -> Option<Vec<u8>> {
    soon(|| super::lock(&view.told).answered >= answered);
    let told = super::lock(&view.told);
    (told.items.as_ref()).and_then(|i| i.image.as_bytes(0).map(<[u8]>::to_vec))
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_session_look_the_store_lacks_is_the_views_reason_and_no_clean_frame() {
    let dir = std::env::temp_dir().join(format!("deep-app-5868-gone-{}", std::process::id()));
    let mut view = lesson(&dir, json!({}));
    view.show(&scene_of(&"b".repeat(64), Some(&"d".repeat(64))));
    ask(&view, 0);
    let _ = items_after(&view, 1);
    let reason = view.reason().expect("the view gives its reason");
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(reason.recorded, "asset_missing: the session's look");
    assert_eq!(reason.shown, "Can't find the session's look");
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn the_same_scene_shown_again_in_a_new_session_look_draws_its_2d_items_in_that_look() {
    let dir = std::env::temp_dir().join(format!("deep-app-5868-{}", std::process::id()));
    let mut view = lesson(&dir, json!({"items": {"title": a_title()}}));
    ask(&view, 0);
    let clean = items_after(&view, 1).unwrap_or_else(|| panic!("no 2D items: {:?}", view.reason()));
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let look = "c".repeat(64);
    keep(&dir, &look, &chalk);
    let scene = "b".repeat(64);
    view.show(&scene_of(&scene, Some(&look)));
    ask(&view, 0);
    let again = items_after(&view, 2).unwrap_or_else(|| panic!("no 2D items: {:?}", view.reason()));
    let mut fresh = super::SceneView::new(dir.clone(), false);
    fresh.show(&scene_of(&scene, Some(&look)));
    ask(&fresh, 0);
    let first =
        items_after(&fresh, 1).unwrap_or_else(|| panic!("no 2D items: {:?}", fresh.reason()));
    let _ = std::fs::remove_dir_all(&dir);
    assert_ne!(
        again, clean,
        "the 2D items keep the picture drawn in the clean look"
    );
    assert_eq!(
        again, first,
        "the view draws what a new view in the session look draws"
    );
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_scene_shown_again_with_a_new_look_of_its_own_draws_its_2d_items_in_that_look() {
    let dir = std::env::temp_dir().join(format!("deep-app-6313-{}", std::process::id()));
    let titled = |look: &str, sha: String| {
        let def = deep_canvas_marks::look::shipped(look).expect("the look ships");
        keep(&dir, &sha, &def);
        let own = json!({"items": {"title": a_title()}, "look": {"asset": "own@1"}, "assets": {"own": {"sha256": sha}}});
        lesson(&dir, own)
    };
    let items = |view: &super::SceneView, answered: u64| {
        ask(view, 0);
        let drawn = items_after(view, answered);
        drawn.unwrap_or_else(|| panic!("no 2D items: {:?}", view.reason()))
    };
    let mut view = titled("clean", "c".repeat(64));
    let clean = items(&view, 1);
    let chalk = items(&titled("chalk", "d".repeat(64)), 1);
    view.show(&scene_of(&"b".repeat(64), None));
    let again = items(&view, 2);
    let _ = std::fs::remove_dir_all(&dir);
    assert!(clean != chalk, "the two looks draw the title alike");
    assert!(
        again == chalk,
        "the title keeps the look the scene had first"
    );
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn an_inset_on_a_box_face_draws_its_picture_into_the_frame() {
    let dir = std::env::temp_dir().join(format!("deep-app-inset-{}", std::process::id()));
    let drawn = |more: Value| {
        let view = lesson(&dir, more);
        ask(&view, 0);
        let bytes = view.read(1).map(|(bytes, _)| bytes);
        bytes.unwrap_or_else(|| panic!("no frame: {:?}", view.reason()))
    };
    let inset = |role: &str| {
        json!({"items": {"label": {"id": "label", "kind": "inset@1", "layer": "main", "name": "Label", "order": "a1",
        "params": {"face": "card#front", "size": [1.6, 1.0],
            "content": {"ground": {"kind": "rect@1", "order": "a0",
                "params": {"box": [0, 0, 400, 400], "paint": {"fill": {"role": role}}}}}}}}})
    };
    let plain = drawn(json!({}));
    let inked = drawn(inset("ink"));
    assert!(plain != inked, "the inset draws nothing");
    assert!(
        inked != drawn(inset("ground")),
        "the inset's picture draws nothing"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_3d_layers_2d_items_draw_at_the_views_t() {
    let dir = std::env::temp_dir().join(format!("deep-app-items-{}", std::process::id()));
    let view = lesson(
        &dir,
        json!({"items": {"title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a1",
                "params": {"text": "Energy", "at": [10, 40], "size": 32, "font": "body", "paint": {"fill": {"role": "ink"}}}}},
            "drivers": {"fade": {"target": "items/title/adjust/opacity", "expr": "t / 2", "vars": {"t": "time"}}}}),
    );
    ask(&view, 0);
    let start = items_after(&view, 1)
        .unwrap_or_else(|| panic!("no 2D items picture at 0 s: {:?}", view.reason()));
    ask(&view, 2 * 705_600_000);
    let end = items_after(&view, 2)
        .unwrap_or_else(|| panic!("no 2D items picture at 2 s: {:?}", view.reason()));
    assert!(
        start.chunks(4).all(|p| p[3] == 0),
        "the title shows at 0 s, at opacity 0"
    );
    assert!(
        end.chunks(4).any(|p| p[3] > 0),
        "the title doesn't show at 2 s"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn sliding(dir: &std::path::Path, more: Value) -> super::SceneView {
    let mut doc = json!({"transport": {"span": "1s"},
        "clips": {"slide": {"slots": {"target": {"type": "mark.box@1", "required": true}}, "span": "1s",
            "channels": {"x": {"target": "slot:target/at/pos/0", "type": "f32",
                "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "1s", "value": 2, "interp": "linear"}}}}}},
        "placements": {"p": {"clip": "slide", "slots": {"target": "card"}, "start": "0s"}}});
    for (field, value) in more.as_object().into_iter().flatten() {
        doc[field] = value.clone();
    }
    lesson(dir, doc)
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
fn pixels(view: &super::SceneView, frame: u64, t: i64) -> Vec<u8> {
    ask(view, t);
    let bytes = view.read(frame).map(|(bytes, _)| bytes);
    bytes.unwrap_or_else(|| panic!("no frame at {t}: {:?}", view.reason()))
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn past_the_transports_end_the_view_holds_its_last_flicks_frame_and_is_due_no_more() {
    const S: i64 = 705_600_000;
    let jumps = json!({"markers": {
        "skip": {"kind": "section", "name": "Skip", "t": "0.25s", "goto": "on"},
        "on": {"kind": "section", "name": "On", "t": "0.5s"}}});
    for (case, more, end) in [("plays", json!({}), S), ("jumps", jumps, 3 * S / 4)] {
        let dir = std::env::temp_dir().join(format!("deep-app-6136-{case}-{}", std::process::id()));
        let view = sliding(&dir, more);
        let start = pixels(&view, 1, 0);
        let last = pixels(&view, 2, end - 1);
        assert!(start != last, "{case}: the card doesn't move");
        let past = pixels(&view, 3, end + S / 100);
        assert!(past == last, "{case}: the card leaves its last place");
        let told = super::lock(&view.told).clone();
        assert_eq!((told.t, told.valid_until), (Some(end - 1), None), "{case}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_quiet_view_gives_its_targets_memory_back_and_draws_the_same_frame_again() {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
    let shadowed = json!({"items": {
        "sun": item("sun", "light.sun@1", json!({"illuminance": 3, "shadow": true})),
        "above": item("above", "camera@1", json!({"position": [0.01, 12, 0], "target": [0, 0, 0], "fov": 40})),
        "from-above": item("from-above", "overlay.view@1", json!({"camera": "above", "size": [0.25, 0.25]})),
    }, "transport": {"span": "9s"},
        "channels": {"narrow": {"type": "f32", "target": "items/card/params/size/0", "keys": {
            "a": {"t": "0s", "value": 2, "interp": "hold"}, "b": {"t": "2s", "value": 1, "interp": "hold"}}}}});
    let effects = json!({"modules": {"scene3d": "^1", "effects": "^1"}});
    let mut operated = json!({"items": {}, "requires": effects});
    operators::with_operators(&mut operated);
    let ink = "c".repeat(64);
    let pressed = json!({"target": {"collection": "card", "output": "pressure", "resolution": "full", "mips": false}});
    let rubbed = json!({"origin": "composed", "about": "The card's pressure.",
        "inputs": {"press": {"type": "texture", "from": {"texture": pressed}}},
        "steps": {"uv": {"op": "screen_uv@1"},
            "out": {"op": "sample@1", "args": {"tex": "press", "uv": "uv", "lod": 0}}},
        "outputs": {"color": "out", "blend": "replace"}, "chain": "effects", "order": "a0",
        "resolution": "full", "cost": {"ns_per_px": 1}, "fallback": "look"});
    let inked = json!({"look": {"asset": "ink"}, "assets": {"ink": {"sha256": ink}}, "requires": effects,
        "collections": {"card": {"members": ["card"]}},
        "items": {"rubbed": item("rubbed", "gpu.pass@1", rubbed)}});
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let room = [2880, 2160];
    for (case, more, rate, next_change_s) in [
        ("shadow", shadowed, 0.5, 4),
        ("operators", operated, 1.0, 0),
        ("look", inked, 1.0, 0),
    ] {
        let dir =
            std::env::temp_dir().join(format!("deep-app-quiet-{case}-{}", std::process::id()));
        let kept = dir.join(&ink[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&ink[2..]), chalk.to_string()).expect("the look is kept");
        let mut view = lesson(&dir, more);
        view.steer(super::Session {
            rate: Some(rate),
            ..Default::default()
        });
        let drawn = |frame: u64, room: [u32; 2]| {
            let ask = super::Ask::Frame {
                t: 0,
                room,
                offsets: Default::default(),
                still: false,
            };
            view.asks.send(ask).expect("the render thread runs");
            let bytes = view.read(frame).map(|(bytes, _)| bytes);
            bytes.unwrap_or_else(|| panic!("{case}: no frame {frame}: {:?}", view.reason()))
        };
        drawn(1, [160, 120]);
        drawn(2, room);
        drawn(3, room);
        let asked = std::time::Instant::now();
        let resized = drawn(4, room);
        let ui = super::lock(&view.told)
            .ui
            .clone()
            .expect("the view's slots");
        let shown = ui.latch().map(|(_, frame)| frame);
        assert_eq!(shown, Some(4), "{case}: the last frame is on screen");
        let gpu = super::GPU
            .get()
            .cloned()
            .expect("a view opened it")
            .expect("a GPU");
        let held =
            || deep_gpu::memory::allocated(&gpu.device()).expect("Metal reports what it holds");
        let screen = u64::from(room[0] * room[1]) * 4;
        let screen_and_atlases = screen + (28 << 20);
        assert!(
            soon(|| held() < screen_and_atlases),
            "{case}: a quiet view keeps {} bytes",
            held()
        );
        let rested = asked.elapsed();
        let change = std::time::Duration::from_secs(next_change_s);
        assert!(
            rested >= change + super::QUIET,
            "{case}: at rest after {rested:?}, with a change due at {change:?}"
        );
        assert!(
            drawn(5, room) == resized,
            "{case}: other pixels after a rest"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_looping_piece_plays_on_past_its_span() {
    const S: i64 = 705_600_000;
    let dir = std::env::temp_dir().join(format!("deep-app-6136-loops-{}", std::process::id()));
    let view = sliding(&dir, json!({"transport": {"span": "1s", "loop": "wrap"}}));
    let first = pixels(&view, 1, S / 2);
    let fourth = pixels(&view, 2, 3 * S + S / 2);
    assert!(first == fourth, "the fourth pass draws another frame");
    assert!(super::lock(&view.told).valid_until.is_some());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn the_2d_items_picture_is_drawn_again_only_when_what_it_shows_changes() {
    let mut items = json!({"cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
        "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}}});
    for i in 0..40 {
        let id = format!("label_{i}");
        let at = [20 + (i % 5) * 250, 20 + (i / 5) * 95];
        items[&id] = json!({"id": id, "kind": "text@1", "layer": "main", "name": id, "order": "a1",
            "params": {"text": format!("Energy store {i}"), "at": at, "size": 28, "font": "body",
                "paint": {"fill": {"role": "ink"}}}});
    }
    let doc = json!({"size": [1280, 800], "camera": "cam", "items": items,
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "drivers": {"fade": {"target": "items/label_0/adjust/opacity", "expr": "min(1, t)", "vars": {"t": "time"}}}});
    let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
    let evidence = std::env::temp_dir();
    let mut painter = super::Painter::default();
    let mut draw = |t: i64| {
        let start = std::time::Instant::now();
        let image = painter
            .items(&held, t, [1280, 800], &evidence)
            .expect("the items draw");
        (image.expect("a picture of the 2D items"), start.elapsed())
    };
    let second = 705_600_000;
    let (start, first_ms) = draw(0);
    let (moved, moved_ms) = draw(second / 2);
    let (held_still, still_ms) = draw(2 * second);
    let (again, again_ms) = draw(3 * second);
    eprintln!("2D items at 1280x800, 40 texts: first {first_ms:?}, changed {moved_ms:?}, changed {still_ms:?}, unchanged {again_ms:?}");
    assert!(
        !Arc::ptr_eq(&start, &moved),
        "a changed fade isn't drawn again"
    );
    assert!(
        Arc::ptr_eq(&held_still, &again),
        "an unchanged frame is drawn again"
    );
}

#[test]
fn changing_a_joules_label_reuses_the_paragraphs_pixels() {
    let mut doc = turning_leaf("{data/joules} J");
    doc["size"] = json!([859, 1210]);
    doc["data"] = json!({"joules": {"source": "story", "value": 5}});
    doc["channels"] = json!({"reading":{"target":"data/joules","type":"f32","keys":{
        "k0":{"t":"0s","value":5},"k1":{"t":"1s","value":12345},"k2":{"t":"2s","value":2}
    }}});
    let items = &mut doc["items"];
    items["title"]["at"] = json!({"pos":[83.5,504.25,0]});
    for (id, y) in [("above", 92), ("below", 906)] {
        items[id] = json!({"id":id,"kind":"text@1","layer":"main","name":id,"order":"a3","at":{"pos":[83.5,y,0]},
            "params":{"text":"Energy moves between stores.","size":28,"font":"body","paint":{"fill":{"role":"ink"}}}});
    }
    items["highlight"] = json!({"id":"highlight","kind":"rect@1","layer":"main","name":"Highlight","order":"a4",
        "params":{"box":[110,520,416,32],"paint":{"fill":{"role":"accent"}}},"adjust":{"opacity":0.35}});
    let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
    let mut painter = super::Painter::default();
    let draw = |p: &mut super::Painter, t: i64| {
        let image = p
            .items(&held, t * 705_600_000, [859, 1210], &std::env::temp_dir())
            .unwrap()
            .unwrap();
        image.as_bytes(0).unwrap().to_vec()
    };
    let mut last = draw(&mut painter, 0);
    for t in [1, 2, 0] {
        let next = draw(&mut painter, t);
        assert!(next != last, "the joules label stayed still");
        assert!(
            next == draw(&mut super::Painter::default(), t),
            "a fresh frame differs at {t}"
        );
        assert!(
            painter.page.rows < 814,
            "painted {} rows including the paragraphs",
            painter.page.rows
        );
        last = next;
    }
}

#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[test]
fn a_turning_page_shows_a_changing_joules_label() {
    let dir = std::env::temp_dir().join(format!("deep-page-{}", std::process::id()));
    let mut doc = turning_leaf("{data/joules:.0} J");
    doc["size"] = json!([859, 1210]);
    doc["data"] = json!({"joules":{"source":"story","value":0}});
    doc["channels"]["reading"] = json!({"target":"data/joules","type":"f32","keys":{
        "k0":{"t":"0s","value":0,"interp":"linear"},"k1":{"t":"1s","value":120}}});
    doc["items"]["title"]["at"] = json!({"pos":[72,556,0]});
    for n in 0..12 {
        let id = format!("paragraph{n}");
        let y = 44 + n * 81 + if n < 6 { 0 } else { 170 };
        doc["items"][&id] = json!({"id":id,"kind":"text@1","layer":"main","name":id,"order":"a3",
          "at":{"pos":[72,y,0]},"params":{"text":"Energy moves from one store to another.\nThe total energy stays the same.","size":24,"font":"body","paint":{"fill":{"role":"ink"}}}});
    }
    let view = lesson(&dir, doc);
    let mut times = Vec::new();
    let mut previous = None;
    let mut changes = 0;
    for n in 0..=60 {
        let offsets = super::Offsets {
            azimuth: f64::from(n) * 0.45,
            ..Default::default()
        };
        view.asks
            .send(super::Ask::Frame {
                t: i64::from(n) * 11_760_000,
                room: [859, 1210],
                offsets,
                still: false,
            })
            .unwrap();
        let (pixels, size) = view
            .read(n as u64 + 1)
            .unwrap_or_else(|| panic!("missing frame {n}: {:?}", view.reason()));
        assert_eq!(size, [859, 1210]);
        let told = super::lock(&view.told);
        let ui = told.ui.as_ref().unwrap();
        let (shown, frame) = ui.latch().unwrap();
        ui.committed(frame, &[deep_gpu::view::identity(&shown)]);
        ui.completed(frame, 0);
        if n > 0 {
            times.push(told.took);
            changes += usize::from(previous.as_ref() != Some(&pixels));
        }
        previous = Some(pixels);
    }
    times.sort();
    eprintln!(
        "859x1210, 60 camera steps, {changes} distinct changes, worker p50 {:?} p90 {:?}",
        times[29], times[53]
    );
    assert!(changes > 0);
    let _ = std::fs::remove_dir_all(&dir);
}

fn turning_leaf(caption: &str) -> Value {
    json!({"size": [1280, 800], "camera": "cam",
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "assemblies": {"leaf": {"motion": {"kind": "turn", "axis": [0, 0, -1], "pivot": [0, 0, 0], "range": [0, 180]}, "value": 0}},
        "channels": {"open": {"target": "assemblies/leaf/value", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "4s", "value": 180}}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}},
            "page": {"id": "page", "kind": "mark.box@1", "layer": "main", "name": "page", "order": "a1", "parent": "leaf",
                "params": {"size": [1, 0.1, 1]}},
            "title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a2",
                "params": {"template": caption, "at": [10, 40], "size": 32, "font": "body", "paint": {"fill": {"role": "ink"}}}}}})
}

#[test]
fn a_caption_reuses_its_picture_while_only_a_jar_changes() {
    let mut doc = turning_leaf("{data/caption}");
    doc["data"] = json!({
        "caption": {"source": "story", "value": "Before"},
        "joules": {"source": "story", "value": 0}
    });
    doc["channels"] = json!({
        "fill": {"target": "data/joules", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "2s", "value": 12}}},
        "say": {"target": "data/caption", "type": "enum", "keys": {
            "k0": {"t": "0s", "value": "Before"}, "k1": {"t": "2s", "value": "After"}}}
    });
    let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
    let mut painter = super::Painter::default();
    let mut draw = |second: i64| {
        painter
            .items(
                &held,
                second * 705_600_000,
                [859, 1210],
                &std::env::temp_dir(),
            )
            .expect("the items draw")
            .expect("a caption")
    };
    let (start, filling, end) = (draw(0), draw(1), draw(2));
    assert!(
        start.as_bytes(0).unwrap() != end.as_bytes(0).unwrap(),
        "the caption changes"
    );
    assert!(Arc::ptr_eq(&start, &filling), "a jar redraws the caption");
}

#[test]
fn a_turning_assembly_no_2d_item_reads_leaves_the_2d_items_picture_as_it_was() {
    let held = super::load(turning_leaf("Energy"), None, &|_| None)
        .unwrap_or_else(|why| panic!("{why:?}"));
    let evidence = std::env::temp_dir();
    let mut painter = super::Painter::default();
    let mut draw = |t: i64| {
        let image = painter
            .items(&held, t, [1280, 800], &evidence)
            .expect("the items draw");
        image.expect("a picture of the 2D items")
    };
    let (start, turned) = (draw(705_600_000), draw(2 * 705_600_000));
    assert!(
        Arc::ptr_eq(&start, &turned),
        "the leaf's turn draws the 2D items again"
    );
}

#[test]
fn a_turning_assembly_a_caption_reads_draws_the_2d_items_again() {
    let held = super::load(turning_leaf("{assemblies/leaf/value}"), None, &|_| None)
        .unwrap_or_else(|why| panic!("{why:?}"));
    let evidence = std::env::temp_dir();
    let mut painter = super::Painter::default();
    let mut draw = |t: i64| {
        let image = painter
            .items(&held, t, [1280, 800], &evidence)
            .expect("the items draw");
        image.expect("a picture of the 2D items")
    };
    let (start, turned) = (draw(705_600_000), draw(2 * 705_600_000));
    assert!(
        !Arc::ptr_eq(&start, &turned),
        "the caption's angle isn't drawn again"
    );
}

#[test]
fn a_document_with_a_staged_shot_loads_and_draws_its_2d_items() {
    let doc = json!({"size": [480, 300], "camera": "cam",
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}},
            "title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a1",
                "params": {"text": "Energy", "at": [10, 40], "size": 32, "font": "body", "paint": {"fill": {"role": "ink"}}}}},
        "shots": {"close": {"camera": "cam", "move": "hold", "target": [0, 0.5, 0]}},
        "controls": {"beat": {"kind": "stages", "default": "wide",
            "stages": {"wide": {}, "close": {"shot": "close"}}}}});
    let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
    assert!(held.items.is_some(), "the 2D items are left out");
    let mut painter = super::Painter::default();
    let drawn = painter.items(&held, 705_600_000, [480, 300], &std::env::temp_dir());
    assert!(
        drawn.as_ref().is_ok_and(Option::is_some),
        "the 2D items beside a staged shot don't draw: {:?}",
        drawn.err()
    );
}

#[test]
fn views_on_one_thread_compile_each_document_once() {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "layer": "main", "order": "a0", "params": params});
    let [left, right] = ["Left", "Right"].map(|title| {
        let doc = json!({"title": title, "size": [320, 240], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": item("cam", "camera@1", json!({"position": [0, 2, 9], "target": [0, 0, 0], "fov": 40})),
            "box": item("box", "mark.box@1", json!({"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}})),
        }});
        super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"))
    });
    let draw = |view: &super::Held| {
        let (none, mut labels) = (super::Offsets::default(), super::Labels::new());
        let mut maps = super::maps::Stored(&|_| None);
        super::evaluated(
            view,
            (0, false),
            [320, 240],
            &none,
            &mut labels,
            &|_| None,
            &mut maps,
        )
        .unwrap_or_else(|why| panic!("{why:?}"));
    };
    let program = || {
        let size = Some([320, 240]);
        deep_canvas_scene3d::scene::program_any(&right.doc, size).expect("the document compiles")
    };
    draw(&left);
    draw(&right);
    let last = program();
    draw(&left);
    assert!(
        Arc::ptr_eq(&last, &program()),
        "the left view compiled its document again over the right one's program"
    );
}

#[test]
fn a_split_view_draws_a_stored_block_without_reading_its_file_again() {
    let block = include_bytes!("../../../../packages/jobs/game/fixtures/block.glb");
    let sha = "b".repeat(64);
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "layer": "main", "order": "a0", "params": params});
    let camera = |at: [f64; 3]| json!({"position": at, "target": [0, 0, 0], "fov": 40});
    let doc = json!({"size": [320, 240], "camera": "cam",
    "requires": {"modules": {"scene3d": "^1"}},
    "items": {
        "cam": item("cam", "camera@1", camera([0.0, 2.0, 9.0])),
        "above": item("above", "camera@1", camera([0.01, 12.0, 0.0])),
        "block": item("block", "mesh.asset@1", json!({"sha256": sha, "node": 0})),
        "from-above": item("from-above", "overlay.view@1", json!({"camera": "above", "size": [0.4, 0.4]})),
    }});
    let reads = std::cell::Cell::new(0);
    let read = |s: &str| {
        reads.set(reads.get() + u32::from(s == sha));
        (s == sha).then(|| block.to_vec())
    };
    let held = super::load(doc, None, &read).unwrap_or_else(|why| panic!("{why:?}"));
    let (none, mut page) = (super::Offsets::default(), super::Labels::new());
    let (size, mut maps) = ([320, 240], super::maps::Stored(&read));
    super::evaluated(&held, (0, false), size, &none, &mut page, &read, &mut maps)
        .unwrap_or_else(|why| panic!("{why:?}"));
    let by_the_page = reads.get();
    let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
    let mut views = super::hosted::Views::new(Some(gpu), std::env::temp_dir());
    views.hold(&held);
    let placed = super::hosted::placed(&held, size.map(u32::from)).expect("the view is placed");
    let laid = views.draw(&placed, (0, false), 1, &page, &read);
    views.close();
    assert_eq!(laid.unwrap_or_else(|why| panic!("{why:?}")).len(), 1);
    assert!(by_the_page > 0, "the page reads the block");
    assert_eq!(reads.get(), by_the_page, "the view reads it again");
}

#[test]
fn a_title_draws_beside_a_globe_whose_cities_the_3d_frame_draws() {
    let zero = json!({"dtype": "f64", "len": 1, "data": "AAAAAAAAAAA="});
    let at = json!({"lon": "lon", "lat": "lat", "scale": "geo"});
    let doc = json!({"size": [160, 120], "profile": "scene", "camera": "cam",
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "geo": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "Camera", "order": "a0",
                "params": {"position": [0, 0, 4], "target": [0, 0, 0], "fov": 40}},
            "map": {"id": "map", "kind": "projection@1", "layer": "main", "name": "Map", "order": "a1",
                "params": {"kind": "equirectangular", "center": [0, 0], "scale": 1,
                    "placement": {"sphere": {"radius": 1}}}},
            "cities": {"id": "cities", "kind": "marks@1", "layer": "main", "name": "Cities", "order": "a2",
                "params": {"mark": "point", "n": 1, "key": "place",
                    "columns": {"place": {"dtype": "str", "len": 1, "data": ["Arle"]},
                        "lon": zero, "lat": zero},
                    "encode": {"x": at, "y": at, "size": 7}, "paint": {"fill": {"role": "ink"}}}},
            "title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a3",
                "params": {"text": "Globe", "at": [10, 40], "size": 32, "font": "body",
                    "paint": {"fill": {"role": "ink"}}}}}});
    let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
    let mut painter = super::Painter::default();
    let drawn = painter.items(&held, 0, [160, 120], &std::env::temp_dir());
    let drawn = drawn.unwrap_or_else(|why| panic!("the 2D items are refused: {why:?}"));
    let bytes = drawn
        .as_ref()
        .and_then(|i| i.as_bytes(0))
        .unwrap_or_default();
    let inked = |rows: std::ops::Range<usize>| {
        let rows = &bytes[rows.start * 160 * 4..rows.end * 160 * 4];
        rows.as_chunks::<4>().0.iter().filter(|p| p[3] > 0).count()
    };
    assert!(inked(0..50) > 0, "the title isn't drawn");
    assert_eq!(inked(56..120), 0, "the globe's city is drawn flat over it");
}

#[test]
fn a_label_over_a_scene_shows_while_the_timeline_shows_it() {
    let written = |shown: [bool; 2], turns: Option<(&str, bool)>| {
        let keys = |on: bool| {
            json!({"a": {"t": "0s", "value": !on, "interp": "hold"},
                "b": {"t": "1s", "value": on, "interp": "hold"}})
        };
        let turns = turns.map(|(id, on)| {
            json!({"turns": {"target": format!("items/{id}/visible"), "type": "bool", "keys": keys(on)}})
        });
        json!({"size": [160, 120], "profile": "scene", "camera": "cam",
            "transport": {"span": "4s", "frame_rate": [60, 1]},
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
            "channels": turns.unwrap_or(json!({})),
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "Camera", "order": "a0",
                    "params": {"position": [0, 0, 4], "target": [0, 0, 0], "fov": 40}},
                "held": {"id": "held", "kind": "group@1", "layer": "main", "name": "Held", "order": "a1",
                    "visible": shown[0], "params": {}},
                "label": {"id": "label", "kind": "rect@1", "layer": "main", "name": "Label", "order": "a2",
                    "parent": "held", "visible": shown[1],
                    "params": {"box": [20, 20, 60, 40], "paint": {"fill": {"role": "ink"}}}}}})
    };
    let shows = |shown: [bool; 2], turns: Option<(&str, bool)>| {
        let held = super::load(written(shown, turns), None, &|_| None);
        let held = held.unwrap_or_else(|why| panic!("{why:?}"));
        let mut painter = super::Painter::default();
        [0, 2 * 705_600_000].map(|t| {
            let drawn = painter.items(&held, t, [160, 120], &std::env::temp_dir());
            let drawn = drawn.unwrap_or_else(|why| panic!("the label is refused: {why:?}"));
            let bytes = drawn.as_ref().and_then(|drawn| drawn.as_bytes(0));
            let pixels = bytes.unwrap_or_default().as_chunks::<4>().0;
            pixels.iter().any(|pixel| pixel[3] > 0)
        })
    };
    let from_a_second = [false, true];
    assert_eq!(shows([false, true], Some(("held", true))), from_a_second);
    assert_eq!(shows([true, false], Some(("label", true))), from_a_second);
    assert_eq!(shows([true, true], Some(("held", false))), [true, false]);
    assert_eq!(shows([false, true], None), [false, false]);
}

#[test]
fn a_fill_the_look_does_not_name_is_refused_at_the_items_fill() {
    let look = include_bytes!("../../../deep-canvas-marks/looks/notebook_pencil.json");
    let sha = "c".repeat(64);
    let doc = scene(json!({"size": [64, 64], "camera": "cam",
        "look": {"asset": "notebook_pencil@1"},
        "assets": {"notebook_pencil": {"sha256": sha, "license": "Apache-2.0"}},
        "items": {
            "cam": {"kind": "camera@1", "params": {"position": [0, 0.06, 0.32], "target": [0, 0.055, 0], "fov": 40}},
            "jar": {"kind": "mark.box@1", "params": {"size": [0.08, 0.11, 0.08],
                "paint": {"fill": {"fill": "nope", "role": "ink"}}}}}}));
    let why = super::undrawn(doc, &|s| (s == sha).then(|| look.to_vec()));
    assert_eq!(
        why.map(|w| w.recorded).as_deref(),
        Some("fill_unresolved: items/jar/params/paint/fill/fill")
    );
}

#[test]
fn a_2d_stroke_over_a_3d_scene_is_drawn_by_the_looks_hand_and_boils() {
    let notebook = include_bytes!("../../../deep-canvas-marks/looks/notebook_pencil.json");
    let notebook: Value = serde_json::from_slice(notebook).expect("the shipped look parses");
    let mut exact = notebook.clone();
    exact["lines"]["line"]["kind"] = json!("exact");
    let time = exact["time"].as_object_mut().expect("the look's time");
    time.remove("boil").expect("the shipped look boils");
    let sha = "c".repeat(64);
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "layer": "main", "order": "a0", "params": params});
    let doc = json!({"size": [320, 180], "camera": "cam", "seed": 2439,
    "look": {"asset": "notebook_pencil@1"},
    "assets": {"notebook_pencil": {"sha256": sha, "license": "Apache-2.0"}},
    "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
    "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
    "items": {
        "cam": item("cam", "camera@1", json!({"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40})),
        "rule": item("rule", "path@1", json!({"d": "M 20 90 L 300 90", "paint": {"stroke": {"role": "ink", "width": 6}}})),
    }});
    let drawn = |look: &Value, eighths: i64| {
        let held = super::load(doc.clone(), None, &|s| {
            (s == sha).then(|| look.to_string().into_bytes())
        });
        let held = held.unwrap_or_else(|why| panic!("{why:?}"));
        let t = eighths * 705_600_000 / 8;
        let image = super::Painter::default().items(&held, t, [320, 180], &std::env::temp_dir());
        let image = image.unwrap_or_else(|why| panic!("{why:?}"));
        image
            .expect("a picture of the stroke")
            .as_bytes(0)
            .expect("its pixels")
            .to_vec()
    };
    let first = drawn(&notebook, 0);
    assert!(
        first != drawn(&exact, 0),
        "the pencil stroke is drawn exact"
    );
    assert!(
        first != drawn(&notebook, 1),
        "the next drawing is the first again"
    );
    assert!(
        first == drawn(&notebook, 3),
        "a cycle of three doesn't repeat"
    );
    assert!(
        drawn(&exact, 0) == drawn(&exact, 1),
        "an exact stroke moves"
    );
}

#[test]
fn a_heightmap_plate_layer_reads_its_heightmap_from_the_panels_evidence_store() {
    use image::ImageEncoder;
    let dir = std::env::temp_dir().join(format!("deep-5328-app-{}", std::process::id()));
    let keep = |sha: &str, bytes: &[u8]| {
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), bytes).expect("the file is kept");
    };
    let codes: Vec<u8> = (0..36_u16)
        .flat_map(|i| (i % 6 * 13_107).to_ne_bytes())
        .collect();
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(&codes, 6, 6, image::ExtendedColorType::L16)
        .expect("the heightmap is encoded");
    let map = "d".repeat(64);
    keep(&map, &png);
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
    let terrain = json!({"height": {"heightmap": {"sha256": map, "range": [0, 10]}},
                         "size": [20, 20], "spacing": 4});
    let doc = json!({"size": [160, 120], "camera": "cam",
        "assets": {"heightmap": {"sha256": map}},
        "items": {
            "cam": item("cam", "camera@1", json!({"position": [0, 30, 30], "target": [0, 5, 0], "fov": 40})),
            "ground": item("ground", "plate@1", json!({"terrain": terrain})),
        },
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1"}}});
    let sha = "e".repeat(64);
    keep(&sha, doc.to_string().as_bytes());
    let _alone = super::lock(&ONE_PANEL);
    let _panel = crate::show::CanvasPanel::new(dir.clone());
    let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
    let mut view = super::SceneView::on(dir.clone(), Some(gpu));
    view.show(&scene_of(&sha, None));
    let (room, offsets) = ([160, 120], Default::default());
    let frame = super::Ask::Frame {
        t: 0,
        room,
        offsets,
        still: false,
    };
    view.asks.send(frame).expect("the render thread runs");
    let start = std::time::Instant::now();
    while super::lock(&view.told).answered == 0 {
        assert!(start.elapsed().as_secs() < 60, "the frame is answered");
        std::thread::yield_now();
    }
    let told = super::lock(&view.told).clone();
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(told.reason, None, "the heightmap plate is drawn");
    assert_eq!(told.drawn, 1, "the frame has its slot");
}

#[test]
fn the_3d_layer_reads_each_frame_of_the_every_pass_scene_on_the_noop_lane() {
    let evidence: Value =
        serde_json::from_str(include_str!("../../../../docs/evidence/1903/envelope.json"))
            .expect("the #1903 evidence");
    let doc = &evidence["scene"];
    let dir = std::env::temp_dir().join(format!("deep-4632-app-{}", std::process::id()));
    let sha = "b".repeat(64);
    let kept = dir.join(&sha[..2]);
    std::fs::create_dir_all(&kept).expect("a folder");
    std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
    let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
    let mut view = super::SceneView::on(dir.clone(), Some(gpu.clone()));
    view.show(&scene_of(&sha, None));
    let room = [0, 1].map(|i| doc["size"][i].as_u64().expect("its size") as u32);
    let counted = || gpu.device().device.counts().read();
    let device = gpu.device();
    let mut shell = Offscreen::on(&device.device, &device.queue, room);
    let atlas = deep_text::Atlas::new();
    let whole = bounds(
        point(px(0.), px(0.)),
        size(px(room[0] as f32), px(room[1] as f32)),
    );
    let look = crate::chrome::chrome(false);
    let veil = look.muted;
    let veiled = Paint::Quad {
        background: Hsla { a: 0.1, ..veil },
        gradient: None,
        border_color: veil,
        border: Default::default(),
        radii: Default::default(),
    };
    let mut frames: Vec<Reading> = Vec::new();
    for k in 0..300u64 {
        let began = counted();
        let t = (k as u128 * super::FLICKS / 60) as i64;
        let offsets = Default::default();
        view.asks
            .send(super::Ask::Frame {
                t,
                room,
                offsets,
                still: false,
            })
            .expect("the render thread runs");
        let start = std::time::Instant::now();
        while super::lock(&view.told).answered <= k {
            assert!(start.elapsed().as_secs() < 60, "frame {k} answered");
            std::thread::yield_now();
        }
        let told = super::lock(&view.told).clone();
        assert_eq!(told.reason, None, "frame {k} is drawn");
        assert_eq!(told.drawn, k + 1, "frame {k} has its own slot");
        let (shown, _) = (told.ui.expect("the view's side").latch())
            .unwrap_or_else(|| panic!("frame {k} is ready to show"));
        let surface = Paint::Surface {
            id: shown.id(),
            view: shown.view().clone(),
        };
        let scene = [surface, veiled.clone()].map(|paint| Primitive {
            band: Band::Canvas,
            bounds: whole,
            clip: whole,
            paint,
            private: false,
        });
        shell.render(&scene, 1., &atlas, look.ground);
        frames.push(counted().since(began));
    }
    let rows: Vec<Value> = (frames.iter().enumerate())
        .map(|(k, m)| {
            json!({"frame": k, "textures": m.textures, "samplers": m.samplers,
            "texture_views": m.texture_views, "waits": m.waits, "ui_waits": m.ui_waits})
        })
        .collect();
    let proof = std::env::temp_dir().join("deep-4632-proof");
    std::fs::create_dir_all(&proof).expect("the proof folder");
    let written = json!({"frames": rows}).to_string();
    std::fs::write(proof.join("app-every-pass-300.json"), written).expect("the readings");
    let made = (frames.iter().enumerate().skip(1))
        .find(|(_, m)| m.textures + m.samplers > 0)
        .map(|(k, m)| {
            format!(
                "frame {k} makes {} textures, {} samplers",
                m.textures, m.samplers
            )
        });
    assert_eq!(
        made, None,
        "every frame after the first makes 0 textures and 0 samplers"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

type Painting = dyn Fn(Bounds<Pixels>, &mut Window, &mut App);

struct Painted(Rc<Painting>);

impl Render for Painted {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let paint = self.0.clone();
        let paint = move |at, (), window: &mut Window, cx: &mut App| paint(at, window, cx);
        canvas(|_, _, _| (), paint).size_full()
    }
}

fn holding(room: [u32; 2], scale: f32) -> WindowOptions {
    let side = |i: usize| px(room[i] as f32 / scale);
    WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(side(0), side(1)),
        ))),
        ..WindowOptions::default()
    }
}

fn window_painting(
    cx: &mut App,
    room: [u32; 2],
    scale: f32,
    paint: impl Fn(Bounds<Pixels>, &mut Window, &mut App) + 'static,
) -> WindowId {
    let window = cx.open_window(holding(room, scale), move |window, cx| {
        window.set_scale_factor(scale);
        cx.new(|_| Painted(Rc::new(paint)))
    });
    window.expect("a window").window_id()
}

fn draw(cx: &mut App, id: WindowId, shell: &mut Offscreen) {
    cx.draw_window(id).expect("a frame");
    let ground = crate::chrome::chrome(false).ground;
    cx.update_window(id, |window, _| {
        shell.render(
            window.scene(),
            window.scale_factor(),
            &window.text.atlas,
            ground,
        )
    });
}

#[test]
fn a_title_and_a_caption_over_a_scene_upload_only_their_own_rows() {
    let room = [1280, 800];
    let text = |id: &str, y: u32| {
        json!({"id": id, "kind": "text@1", "layer": "main", "name": id, "order": "a1",
            "at": {"pos": [40, y, 0]}, "params": {"text": "Energy moves between stores", "size": 28,
                "font": "body", "paint": {"fill": {"role": "ink"}}}})
    };
    let doc = json!({"size": room, "camera": "cam",
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}},
            "title": text("title", 60), "caption": text("caption", 760)},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}});
    let dir = std::env::temp_dir().join(format!("deep-app-rows-{}", std::process::id()));
    let sha = "b".repeat(64);
    let kept = dir.join(&sha[..2]);
    std::fs::create_dir_all(&kept).expect("a folder");
    std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
    let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
    let view = Rc::new(RefCell::new(super::SceneView::on(
        dir.clone(),
        Some(gpu.clone()),
    )));
    view.borrow_mut().show(&scene_of(&sha, None));
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let shown = view.clone();
    let id = window_painting(cx, room, 1., move |at, window, cx| {
        shown.borrow_mut().paint(at, window, cx);
    });
    let device = gpu.device();
    let own = Wgpu::new((*device.device).clone(), Arc::default());
    let mut shell = Offscreen::on(&own, &device.queue, room);
    draw(cx, id, &mut shell);
    let start = std::time::Instant::now();
    while !view.borrow().draws_items() {
        assert_eq!(view.borrow().reason(), None);
        assert!(start.elapsed().as_secs() < 60, "the items are drawn");
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    let before = own.counts().read();
    cx.update_window(id, |window, _| window.refresh());
    draw(cx, id, &mut shell);
    let uploaded = own.counts().read().since(before).uploaded;
    let whole = u64::from(room[0] * room[1] * 4);
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        uploaded > 0 && uploaded * 8 < whole,
        "two lines of text upload {uploaded} bytes, the whole frame's picture is {whole}"
    );
}

#[test]
fn an_overlay_painted_in_strips_reads_as_the_whole_picture() {
    let side = [240, 180];
    let room = [264, 200];
    let inked = |marks: &[[u32; 4]]| {
        let mut bgra = vec![0; (side[0] * side[1] * 4) as usize];
        for &[x, y, w, h] in marks {
            for (i, j) in (y..y + h).flat_map(|j| (x..x + w).map(move |i| (i, j))) {
                let at = ((j * side[0] + i) * 4) as usize;
                let alpha = 1 + (i * 37 + j * 91) % 255;
                let ink = [i * 5, j * 3, i ^ j].map(|v| (v % 256) as u8);
                bgra[at..at + 4].copy_from_slice(&[ink[0], ink[1], ink[2], alpha as u8]);
            }
        }
        bgra
    };
    let pictures = [
        (
            "a title and a caption",
            vec![[30, 8, 120, 20], [10, 150, 200, 14]],
        ),
        (
            "ink in every corner",
            vec![
                [0, 0, 12, 12],
                [228, 0, 12, 12],
                [0, 168, 12, 12],
                [228, 168, 12, 12],
            ],
        ),
        ("a picture mostly of ink", vec![[4, 4, 230, 170]]),
        ("no ink", vec![]),
    ];
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let mut shell = Offscreen::new(room).expect("a GPU adapter");
    for (name, marks) in &pictures {
        let over = super::painter::Overlay::of(inked(marks), side);
        for (origin, scale) in [
            ([0., 0.], 1.),
            ([3.5, 2.25], 1.),
            ([7., 5.], 2.),
            ([4.3, 6.1], 1.5),
        ] {
            let mut shot = |strips: bool, picture: bool| {
                let over = over.clone();
                let id = window_painting(cx, room, scale, move |_, window, _| {
                    let sides = size(px(side[0] as f32 / scale), px(side[1] as f32 / scale));
                    let at = bounds(point(px(origin[0]), px(origin[1])), sides);
                    if strips {
                        over.paint(at, window);
                    } else if picture {
                        let image = over.image.clone();
                        let whole = window.paint_image(at, at, Default::default(), image, 0, false);
                        whole.expect("the whole picture");
                    }
                });
                draw(cx, id, &mut shell);
                shell.read()
            };
            let (strips, whole, ground) =
                (shot(true, false), shot(false, true), shot(false, false));
            assert!(strips == whole, "{name} at {origin:?}, scale {scale}");
            assert_eq!(whole != ground, !marks.is_empty(), "{name} is drawn");
        }
    }
}

#[cfg(target_os = "macos")]
#[test]
fn the_panels_axis_markers_stand_by_the_camera_of_the_frame_it_draws() {
    const S: i64 = 705_600_000;
    let _alone = super::lock(&ONE_PANEL);
    let room = [320, 240];
    let seen_from = |x: f64, channels: Value| {
        json!({"size": room, "camera": "cam", "channels": channels,
            "items": {"cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                "params": {"position": [x, 2, 6], "target": [0, 0, 0], "fov": 40, "user": {"turn": 0.25}}}},
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}})
    };
    let travel = json!({"x": {"target": "items/cam/params/position/0", "type": "f32",
        "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "2s", "value": 8, "interp": "linear"}}}});
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let mut plus_markers = |digit: &str, doc: Value| {
        let dir =
            std::env::temp_dir().join(format!("deep-app-6302-{digit}-{}", std::process::id()));
        let sha = digit.repeat(64);
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
        let rect = [0.0, 0.0, 320.0, 240.0];
        let scope = Scope::new(&doc, rect, [1600.0, 900.0], Planted::default());
        let mut state = (scope.expect("its camera reads")).to_json(&doc, None, &Map::new());
        state["view"]["playhead"] = json!(S);
        let presented = Presented::from_json(&json!({"doc": digit, "rev": 1, "rect": rect,
            "layers": [{"layer": "main", "owner": {"writer": "agent-a"}, "band": "agent", "scene": sha}]}));
        let panel = cx.new(|cx| {
            let mut panel = CanvasPanel::new(dir.clone());
            panel.present(presented.expect("the revision reads"), cx);
            panel.took(&json!({"state": state}));
            panel
        });
        let window = cx.open_window(holding(room, 1.), |_, _| panel.clone());
        let id = window.expect("a window").window_id();
        let start = std::time::Instant::now();
        let mut drawn = 0;
        let mut discs = Vec::new();
        while drawn < 2 {
            assert_eq!(panel.read(cx).refused(), Vec::<Value>::new());
            assert!(start.elapsed().as_secs() < 60, "the scene is drawn");
            cx.update_window(id, |window, _| window.refresh());
            cx.draw_window(id).expect("a frame");
            let scene = cx.update_window(id, |window, _| {
                let accent = crate::chrome::of(window).accent;
                let paints = window.scene().iter().map(move |p| {
                    let marks =
                        matches!(&p.paint, Paint::Quad { background, .. } if *background == accent);
                    let shows = matches!(p.paint, Paint::Surface { .. });
                    (shows, marks.then(|| p.bounds.center()))
                });
                paints.collect::<Vec<_>>()
            });
            let scene = scene.expect("the window is open");
            drawn += u32::from(scene.iter().any(|(shows, _)| *shows));
            discs = scene.into_iter().filter_map(|(_, at)| at).collect();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let _ = std::fs::remove_dir_all(&dir);
        let at = |p: &deep_shell::ui::Point<Pixels>| [f32::from(p.x), f32::from(p.y)];
        discs.iter().map(at).collect::<Vec<_>>()
    };
    let moving = plus_markers("a", seen_from(0.0, travel));
    let still = plus_markers("b", seen_from(4.0, json!({})));
    let written = plus_markers("c", seen_from(0.0, json!({})));
    let apart = |a: &[[f32; 2]], b: &[[f32; 2]]| {
        let far = a
            .iter()
            .zip(b)
            .map(|(a, b)| (a[0] - b[0]).hypot(a[1] - b[1]));
        far.fold(0.0, f32::max)
    };
    assert_eq!([moving.len(), still.len(), written.len()], [3; 3]);
    assert!(apart(&still, &written) > 5.0, "{still:?} and {written:?}");
    assert!(
        apart(&moving, &still) < 0.1,
        "a second into its move the camera's markers stand at {moving:?}, a still camera's there at {still:?}"
    );
}

#[cfg(target_os = "macos")]
#[test]
fn a_scene_left_with_nothing_flat_shows_no_picture_over_it() {
    let _alone = super::lock(&ONE_PANEL);
    let room = [320, 240];
    let dir = std::env::temp_dir().join(format!("deep-app-nothing-flat-{}", std::process::id()));
    let keep = |digit: &str, bytes: &[u8]| {
        let sha = digit.repeat(64);
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), bytes).expect("the bytes are kept");
        sha
    };
    let doc = json!({"size": room, "camera": "cam",
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                "params": {"position": [0, 2, 6], "target": [0, 0, 0], "fov": 40}},
            "label": {"id": "label", "kind": "rect@1", "layer": "main", "name": "Label", "order": "a1",
                "visible": false, "params": {"box": [20, 20, 60, 40], "paint": {"fill": {"role": "ink"}}}}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}});
    let mut png = std::io::Cursor::new(Vec::new());
    let label = image::RgbaImage::from_pixel(8, 6, image::Rgba([0, 0, 0, 255]));
    let encoded = label.write_to(&mut png, image::ImageFormat::Png);
    encoded.expect("a picture");
    let layer = json!({"layer": "main", "owner": {"writer": "agent-a"}, "band": "agent",
        "scene": keep("d", doc.to_string().as_bytes()), "picture": keep("e", png.get_ref())});
    let presented =
        json!({"doc": "d", "rev": 1, "rect": [0.0, 0.0, 320.0, 240.0], "layers": [layer]});
    let decoding = Dispatcher::test();
    let app = App::start(decoding.clone());
    let panel = app.borrow_mut().new(|cx| {
        let mut panel = CanvasPanel::new(dir.clone());
        let presented = Presented::from_json(&presented);
        panel.present(presented.expect("the revision reads"), cx);
        panel
    });
    decoding.run_until_parked();
    let cx = &mut *app.borrow_mut();
    assert_eq!(panel.read(cx).held(), 1, "the picture is decoded");
    let window = cx.open_window(holding(room, 1.), |_, _| panel.clone());
    let id = window.expect("a window").window_id();
    let start = std::time::Instant::now();
    let pictured = loop {
        assert_eq!(panel.read(cx).refused(), Vec::<Value>::new());
        assert!(start.elapsed().as_secs() < 60, "the scene is drawn");
        cx.update_window(id, |window, _| window.refresh());
        cx.draw_window(id).expect("a frame");
        let painted = cx.update_window(id, |window, _| {
            let any = |of: fn(&Paint) -> bool| window.scene().iter().any(|p| of(&p.paint));
            let scene = any(|paint| matches!(paint, Paint::Surface { .. }));
            (scene, any(|paint| matches!(paint, Paint::Image { .. })))
        });
        if let (true, pictured) = painted.expect("the window is open") {
            break pictured;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    };
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        !pictured,
        "the picture of the label still lies over the scene"
    );
}
