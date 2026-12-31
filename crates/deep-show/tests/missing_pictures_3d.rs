mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790000000000000000001";
const ADDS_ONE: &str = "230241016a";
const IS_ONE: &str = "410041016a";

fn white() -> Vec<u8> {
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(8, 8, image::Rgb([255; 3]))
        .write_to(&mut png, image::ImageFormat::Png)
        .expect("a PNG");
    png.into_inner()
}

fn scene(view_width: f64, more: Value) -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5],
            "target": [0, 0, 0], "view_width": view_width, "near": 0.05, "far": 100}},
        "night": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
            "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
    });
    let held = items.as_object_mut().expect("items");
    held.extend(more.as_object().expect("items").clone());
    for (order, (id, item)) in held.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{order}"));
    }
    json!({"format": 1, "profile": "scene", "title": "A picture in 3D",
        "description": "One picture drawn in the middle of a dark scene.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1", "logic": "^1"}}, "items": items})
}

fn worn_by_a_box(texture: Value, sample: Value) -> Value {
    scene(
        2.0,
        json!({
            "photo": {"kind": "gpu.material@1", "params": {
                "origin": "composed", "about": "A picture on a box.",
                "inputs": {"picture": {"type": "texture", "from": {"texture": texture}}},
                "steps": {
                    "uv": {"op": "uv0@1"},
                    "seen": {"op": "sample@1", "args": sample},
                    "color": {"op": "split@1", "args": {"x": "seen", "pick": "xyz"}}},
                "outputs": {"base_color": "color"}, "cost": {"ns_per_px": 50}}},
            "paper": {"kind": "material@1",
                "params": {"base_color": [1, 1, 1, 1], "unlit": true, "op": "photo"}},
            "card": {"kind": "mark.box@1", "params": {"size": [1, 1, 0.02]},
                "at": {"pos": [0, 0, 0]}, "material": "paper"},
        }),
    )
}

fn one_unit_far_away(program: &str, picture: &str) -> Value {
    let column = |name: &str, read: &str| json!({"array": format!("field.{name}"), "as": read});
    scene(
        100.0,
        json!({
            "field": {"kind": "logic@1", "params": {"program": program, "step_rate": 60, "reads": [],
                "writes": {
                    "live": {"type": "bool", "count": 1}, "spare": {"type": "i32", "count": 1},
                    "gen": {"type": "i32", "count": 1}, "pos": {"type": "vec3", "count": 1},
                    "kind": {"type": "i32", "count": 1}, "side": {"type": "i32", "count": 1}}}},
            "tank": {"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "visible": false},
            "units": {"kind": "instance@1",
                "params": {"of": ["tank"], "live": column("live", "bool"),
                    "gen": column("gen", "u32"), "pos": column("pos", "f32")},
                "lod": {"margin": 0.1, "bands": [{"below_px": 12, "show": "icon", "params": {
                    "image": {"array": "field.kind", "as": "u8", "assets": [picture]},
                    "tint": {"array": "field.side", "as": "u8", "roles": ["accent"]},
                    "size": 16}}]}},
        }),
    )
}

fn opened(root: &Store, recorded: Value) -> Side {
    Side::open(json!({"evidence": root.0, "record": {}, "packs": [],
        "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}}},
        "panels": {"main": {"rect": [0, 0, 640, 640]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}}}))
}

fn shown(side: &mut Side, document: Value) -> Value {
    side.line(
        json!({"call": {"call": "deep_show", "session": "alpha", "doc": DOC,
        "document": document, "t": "0.5s", "size": [64, 64], "include": ["pixels", "issues"]}}),
    )
}

fn as_recorded(presented: &Value) -> Value {
    let of = |field: &str| presented["writer"][field].as_str().expect("its writer");
    json!({"rev": presented["rev"], "writer": format!("{}:{}", of("kind"), of("id")),
        "patch": presented["patch"], "hash": presented["hash"]})
}

fn middle_and_corner(root: &Store, reply: &Value) -> Option<[[u8; 3]; 2]> {
    let still = common::picture(&root.0, reply["snapshots"][0]["sha256"].as_str()?).to_rgb8();
    Some([[32, 32], [1, 1]].map(|[x, y]| still.get_pixel(x, y).0))
}

fn names(reply: &Value, path: &str) -> bool {
    let issues = reply["issues"].as_array().into_iter().flatten();
    issues
        .chain([reply])
        .any(|i| i["code"] == "asset_missing" && i["path"] == path)
}

fn is_named_when_gone_and_mended_by_a_revision_that_holds_it(
    test: &str,
    path: &str,
    gone: &str,
    document: impl Fn(&Store, &str) -> Value,
) {
    let root = Store::new(&format!("1790-{test}"));
    let picture = common::put(&root.0, &white());
    let whole = document(&root, &picture);
    let is_drawn = |answer: &Value| {
        let reply = &answer["reply"];
        assert_eq!(reply["outcome"], "presented", "with its picture: {answer}");
        let drawn = middle_and_corner(&root, reply);
        let [middle, corner] = drawn.unwrap_or_else(|| panic!("a still: {answer}"));
        assert_ne!(middle, corner, "the picture is drawn in the middle");
    };
    is_drawn(&shown(&mut opened(&root, json!([])), whole.clone()));

    let first = shown(&mut opened(&root, json!([])), document(&root, gone));
    let reply = &first["reply"];
    assert_ne!(
        reply["outcome"],
        "presented",
        "without its picture, the middle and the corner drawn: {:?}",
        middle_and_corner(&root, reply)
    );
    assert!(
        names(reply, path),
        "asset_missing is named at {path}: {reply}"
    );

    let kept = json!([as_recorded(&first["presented"])]);
    let mut reopened = opened(&root, kept);
    let held = reopened.line(json!({"call": {"call": "presented", "doc": DOC}}));
    assert_eq!(held["presented"]["rev"], 1, "it opens again: {held}");
    let back = reopened.line(
        json!({"call": {"call": "render_back", "session": "alpha", "doc": DOC,
        "t": "0.5s", "rev": 1, "size": [64, 64]}}),
    );
    assert!(
        names(&back["reply"], path),
        "asset_missing is named at {path} once reopened: {back}"
    );
    let mended = shown(&mut reopened, whole);
    assert_eq!(mended["reply"]["rev"], 2, "{mended}");
    is_drawn(&mended);
}

fn gone() -> String {
    "a1".repeat(32)
}

#[test]
fn a_materials_map_that_is_gone_is_refused_at_its_map() {
    is_named_when_gone_and_mended_by_a_revision_that_holds_it(
        "map",
        "items/paper/params/maps/base_color",
        &gone(),
        |_, picture| {
            scene(
                2.0,
                json!({
                    "paper": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1],
                        "unlit": true, "maps": {"base_color": picture}}},
                    "card": {"kind": "mark.box@1", "params": {"size": [1, 1, 0.02]},
                        "at": {"pos": [0, 0, 0]}, "material": "paper"},
                }),
            )
        },
    );
}

#[test]
fn an_operators_picture_that_is_gone_is_refused_at_its_input() {
    is_named_when_gone_and_mended_by_a_revision_that_holds_it(
        "operator",
        "items/photo/params/inputs/picture/from/texture",
        &gone(),
        |_, picture| worn_by_a_box(json!(picture), json!({"tex": "picture", "uv": "uv"})),
    );
}

#[test]
fn a_layer_of_an_operators_pictures_that_is_gone_is_refused_at_that_layer() {
    is_named_when_gone_and_mended_by_a_revision_that_holds_it(
        "layer",
        "items/photo/params/inputs/picture/from/texture/layers/1",
        &gone(),
        |root, picture| {
            let first = common::put(&root.0, &white());
            worn_by_a_box(
                json!({"layers": [first, picture]}),
                json!({"tex": "picture", "uv": "uv", "layer": 1}),
            )
        },
    );
}

#[test]
fn a_units_icon_that_is_gone_is_refused_at_its_band() {
    is_named_when_gone_and_mended_by_a_revision_that_holds_it(
        "icon",
        "items/units/lod/bands/0/params/image/assets/0",
        &gone(),
        |root, picture| {
            let always_live = common::COUNTER.replace(ADDS_ONE, IS_ONE);
            let program = common::put(&root.0, &common::unhex(&always_live));
            one_unit_far_away(&program, picture)
        },
    );
}

#[test]
fn a_picture_named_in_capitals_that_is_gone_is_refused_at_its_field() {
    is_named_when_gone_and_mended_by_a_revision_that_holds_it(
        "capitals",
        "items/shot/params/asset",
        &gone().to_ascii_uppercase(),
        |_, picture| {
            scene(
                2.0,
                json!({"shot": {"kind": "mark.image@1", "at": {"pos": [0, 0, 0]}, "params": {
                    "asset": picture, "alt": "A white square",
                    "size": [1, 1], "size_space": "world"}}}),
            )
        },
    );
}
