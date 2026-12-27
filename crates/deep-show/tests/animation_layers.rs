#![cfg(target_os = "macos")]

mod common;

use std::collections::BTreeMap;
use std::path::Path;

use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB3965A00000000000000001";
const SECOND: f64 = 705_600_000.0;

struct Subject {
    document: Value,
    asset: Vec<u8>,
    placement: Value,
    layer: Value,
    at: f64,
    exports: Value,
}

fn item(kind: &str, id: &str, params: Value) -> Value {
    json!({"id": id, "name": id, "kind": kind, "order": id, "params": params})
}

fn block(id: &str, half: f64, at: [f64; 2]) -> Value {
    let side = 2.0 * half;
    let mut block = item(
        "rect@1",
        id,
        json!({"box": [-half, -half, side, side], "paint": {"fill": {"role": "accent"}}}),
    );
    block["at"] = json!({"pos": [at[0], at[1], 0]});
    block
}

fn moving(path: &str, ty: &str, from: Value, to: Value) -> Value {
    json!({"slots": {"who": {"type": "item", "required": true}}, "span": "1s", "channels": {
        "x": {"target": format!("slot:who/{path}"), "type": ty, "keys": {
            "a": {"t": 0, "value": from, "ease": "linear"}, "b": {"t": "1s", "value": to}}}}})
}

fn sliding() -> Value {
    moving("at/pos", "vec3", json!([140, 80, 0]), json!([110, 80, 0]))
}

fn document(modules: &[&str], clip: Value, items: &[Value]) -> Value {
    let modules: Value = modules.iter().map(|m| (*m, json!("^1"))).collect();
    let items: Value = items
        .iter()
        .map(|i| (i["id"].as_str().expect("an ID"), i.clone()))
        .collect();
    json!({"format": 1, "profile": "figure", "title": "Moved", "description": "One thing moves.",
        "size": [200, 160], "transport": {"span": "2s", "frame_rate": [4, 1]},
        "requires": {"modules": modules}, "clips": {"move": clip}, "items": items})
}

fn flat(items: &[Value]) -> Value {
    document(&["marks2d", "motion"], sliding(), items)
}

fn solid(clip: Value, more: Option<Value>) -> Value {
    let cam = json!({"projection": "orthographic", "target": [0, 0, 0],
        "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8});
    let mut items = vec![
        item("camera@1", "cam", cam),
        item("mark.box@1", "lamp", json!({"size": [2, 2, 2]})),
    ];
    items.extend(more);
    let mut document = document(&["scene3d", "marks2d", "motion"], clip, &items);
    document["camera"] = json!("cam");
    document
}

fn playing(clip: &str, slot: &str, who: &str) -> Value {
    let mut placement = json!({"clip": clip, "start": "0s", "extend": {"after": "hold"}});
    placement["slots"] = json!({slot: who});
    placement
}

fn layer(target: &str, placement: &Value) -> Value {
    json!({"target": target, "order": "a", "placements": [placement]})
}

fn moved(document: Value, who: &str, exports: Value) -> Subject {
    let placement = playing("move", "who", who);
    Subject {
        document,
        asset: Vec::new(),
        layer: layer(who, &placement),
        placement,
        at: 1.0,
        exports,
    }
}

fn two_triangles_that_hop() -> Vec<u8> {
    let floats = |list: &[f32]| list.iter().flat_map(|x| x.to_le_bytes()).collect();
    let triangle = |x: f32| [x, 0.0, 0.0, x + 1.0, 0.0, 0.0, x, 1.0, 0.0];
    let parts: [Vec<u8>; 5] = [
        floats(&[triangle(-1.5), triangle(0.5)].concat()),
        [1u8, 1, 1, 2, 2, 2]
            .iter()
            .flat_map(|j| [*j, 0, 0, 0])
            .collect(),
        floats(&[[1.0, 0.0, 0.0, 0.0]; 6].concat()),
        floats(&[0.0, 1.0]),
        floats(&[0.0, 0.0, 0.0, 0.0, 1.5, 0.0]),
    ];
    let mut views = Vec::new();
    let mut offset = 0;
    for part in &parts {
        views.push(json!({"buffer": 0, "byteOffset": offset, "byteLength": part.len()}));
        offset += part.len();
    }
    let bytes = deep_canvas::base64::encode(&parts.concat());
    let hop = |node: usize| json!({"sampler": 0, "target": {"node": node, "path": "translation"}});
    json!({"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0, 1]}],
        "nodes": [{"mesh": 0, "skin": 0}, {"name": "hips", "children": [2, 3]}, {"name": "left"}, {"name": "right"}],
        "skins": [{"joints": [1, 2, 3]}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "JOINTS_0": 1, "WEIGHTS_0": 2}}]}],
        "animations": [{"name": "hop", "samplers": [{"input": 3, "output": 4}], "channels": [hop(2), hop(3)]}],
        "buffers": [{"byteLength": offset, "uri": format!("data:application/octet-stream;base64,{bytes}")}],
        "bufferViews": views,
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": 6, "type": "VEC3", "min": [-1.5, 0, 0], "max": [1.5, 1, 0]},
            {"bufferView": 1, "componentType": 5121, "count": 6, "type": "VEC4"},
            {"bufferView": 2, "componentType": 5126, "count": 6, "type": "VEC4"},
            {"bufferView": 3, "componentType": 5126, "count": 2, "type": "SCALAR", "min": [0], "max": [1]},
            {"bufferView": 4, "componentType": 5126, "count": 2, "type": "VEC3"}]})
    .to_string()
    .into_bytes()
}

fn one_triangle_hops(layer: Value) -> Subject {
    let asset = two_triangles_that_hop();
    let sha = format!("{:x}", Sha256::digest(&asset));
    let license = json!({"id": "CC0-1.0", "terms": "CC0 1.0", "shareable": true, "credit": "Made by deep-show's tests."});
    let hop = json!({"from_asset": {"asset": "rig", "animation": "hop"}});
    let cam = json!({"projection": "orthographic", "target": [0, 1, 0],
        "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 6});
    let figure = item(
        "mesh.asset@1",
        "rig",
        json!({"sha256": sha, "node": {"scene": 0}}),
    );
    let mut document = document(
        &["scene3d", "motion"],
        hop,
        &[item("camera@1", "cam", cam), figure],
    );
    document["camera"] = json!("cam");
    document["assets"] = json!({"rig": {"sha256": sha, "kind": "mesh", "license": license}});
    let mut placement = playing("move", "item", "rig");
    placement["only"] = json!(["right"]);
    let baked = json!({"hop": {"span": [0, 1], "sample": 4, "targets": "joints", "clip": "move"}});
    Subject {
        document,
        asset,
        placement,
        layer,
        at: 1.0,
        exports: json!({"png_seq": {}, "gltf": {"gltf": {"clips": baked}}}),
    }
}

fn files(dir: &Path) -> Vec<Vec<u8>> {
    let read = |p: &std::path::PathBuf| std::fs::read(p).expect("an exported file");
    common::walk(dir).iter().map(read).collect()
}

fn page_plays(dir: &Path, t: i64) -> Option<String> {
    let inflated =
        |b: &Vec<u8>| miniz_oxide::inflate::decompress_to_vec(b.get(10..b.len() - 8)?).ok();
    let document = (files(dir).iter().filter(|b| b.starts_with(&[0x1f, 0x8b])))
        .filter_map(inflated)
        .filter_map(|b| serde_json::from_slice::<Value>(&b).ok())
        .find(|v| v["items"].is_object())?;
    let document = document.as_object()?;
    let program = Program::compile(document).expect("the page's document plays");
    let mut state = program.state();
    program.evaluate(t, Validity::Full, &mut state);
    Some(Value::Object(items(document, &program, &state)).to_string())
}

impl Subject {
    fn placed(&self) -> Value {
        let mut document = self.document.clone();
        document["placements"] = json!({"lift.0": self.placement});
        document
    }

    fn layered(&self) -> Value {
        let mut document = self.document.clone();
        document["items"]["lift"] = item("anim.layer@1", "lift", self.layer.clone());
        document
    }

    fn seen(&self, name: &str, document: Value) -> BTreeMap<String, String> {
        let root = common::root(&format!("animation-layers-{name}"));
        let evidence = root.join("evidence");
        common::put(&evidence, &self.asset);
        let t = (self.at * SECOND) as i64;
        let at = format!("{}s", self.at);
        let show = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "t": at, "include": ["issues", "pixels"]});
        let back =
            json!({"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": at, "rev": 1});
        let mut calls = vec![show.clone(), back];
        for (codec, options) in self.exports.as_object().expect("the exports") {
            let out = root.join(codec);
            std::fs::create_dir_all(&out).expect("the export's folder");
            let mut export = options.clone();
            export["call"] = json!("export");
            export["doc"] = json!(DOC);
            export["out"] = json!(out.join("moved"));
            export["video"] = json!({"codec": codec});
            calls.push(export);
        }
        let mut scenario = common::scenario(&evidence, &[DOC], json!(calls));
        scenario["processes"] =
            json!([{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}]);
        scenario["packs"] = common::packs("verbs");
        scenario["window"] = json!([800, 600]);
        scenario["t"] = json!(t);
        scenario["out"] = json!(root.join("window.png"));
        let answer = common::answer(&mut common::deep_show("screen"), &scenario);
        let outcome = &answer["replies"][0]["outcome"];
        assert_eq!(outcome, "presented", "{name}: {answer}");
        let hashed = |files: &[Vec<u8>]| format!("{:x}", Sha256::digest(files.concat()));
        let window = std::fs::read(root.join("window.png")).expect("the window's picture");
        let mut seen = BTreeMap::from([
            (
                "deep_show".to_string(),
                common::frame_hash(&answer, 0).to_string(),
            ),
            (
                "render_back".to_string(),
                common::frame_hash(&answer, 1).to_string(),
            ),
            ("window".to_string(), hashed(&[window])),
        ]);
        for (i, codec) in self
            .exports
            .as_object()
            .into_iter()
            .flatten()
            .map(|(c, _)| c)
            .enumerate()
        {
            let page = page_plays(&root.join(codec), t).filter(|_| codec == "web");
            let export = &answer["replies"][i + 2];
            let left_out = export["receipt"]["warnings"].to_string();
            let drawn = page.unwrap_or_else(|| hashed(&files(&root.join(codec))));
            seen.insert(
                codec.clone(),
                format!("{} {drawn} {left_out}", export["outcome"]),
            );
        }
        if document["camera"].is_null() {
            let mut world = common::world(&evidence, DOC);
            world["world"]["packs"] = common::packs("verbs");
            let mut show = show;
            show["session"] = json!("s");
            let sent = common::canvas(&[world, json!({ "call": show })]).remove(1);
            seen.insert(
                "the app's picture".into(),
                sent["presented"]["layers"][0]["picture"].to_string(),
            );
        }
        let _ = std::fs::remove_dir_all(&root);
        seen
    }

    fn moves_as_its_placement_does(&self, name: &str) {
        let still = self.seen(&format!("{name}-still"), self.document.clone());
        let placed = self.seen(&format!("{name}-placed"), self.placed());
        let layered = self.seen(&format!("{name}-layered"), self.layered());
        for (surface, drawn) in &placed {
            assert_ne!(
                &still[surface], drawn,
                "{surface} shows what the placement moves"
            );
        }
        assert_eq!(
            layered, placed,
            "each surface shows the layer's motion as the placement's"
        );
    }
}

#[test]
fn a_card_only_a_layer_moves_is_drawn_played_and_exported_where_the_layer_puts_it() {
    let exports = json!({"png_seq": {}, "sheet": {}, "lottie": {}, "web": {}});
    let card = flat(&[block("card", 30.0, [40.0, 80.0])]);
    moved(card, "card", exports).moves_as_its_placement_does("card");
}

#[test]
fn a_label_over_a_3d_scene_that_only_a_layer_moves_is_drawn_where_the_layer_puts_it() {
    let label = solid(sliding(), Some(block("label", 20.0, [40.0, 40.0])));
    moved(label, "label", json!({"png_seq": {}})).moves_as_its_placement_does("label");
}

#[test]
fn a_camera_only_a_layer_turns_shows_the_scene_from_where_the_layer_puts_it() {
    let turn = moving("params/orbit/azimuth", "f32", json!(40), json!(20));
    let exports = json!({"png_seq": {}, "gltf": {}, "web": {}});
    moved(solid(turn, None), "cam", exports).moves_as_its_placement_does("camera");
}

#[test]
fn a_figures_clip_in_a_layer_moves_only_the_bones_its_placement_names() {
    let mut hop = playing("move", "item", "rig");
    hop["only"] = json!(["right"]);
    one_triangle_hops(layer("rig", &hop)).moves_as_its_placement_does("figure");
}

#[test]
fn a_layers_mask_holds_back_the_bones_of_an_assets_clip_it_does_not_name() {
    let mut masked = layer("rig", &playing("move", "item", "rig"));
    masked["mask"] = json!(["items/rig#right"]);
    one_triangle_hops(masked).moves_as_its_placement_does("masked-figure");
}

#[test]
fn a_cue_that_turns_a_card_about_a_pin_only_a_layer_moves_turns_it_about_where_the_pin_is() {
    let turn = json!({"cues": [{"id": "wait", "span": "1s"},
        {"id": "turn", "targets": ["card"], "kind": "rotate", "params": {"angle": 180, "about": "pin"}, "span": "0.5s"}]});
    let mut document = flat(&[
        block("card", 30.0, [40.0, 80.0]),
        block("pin", 5.0, [80.0, 80.0]),
        item("cues@1", "a-story", turn),
    ]);
    document["packs"] = json!(["deepbuild/verbs@1.0.0"]);
    let subject = Subject {
        at: 1.75,
        ..moved(document, "pin", json!({"png_seq": {}, "lottie": {}}))
    };
    subject.moves_as_its_placement_does("cue");
}

#[test]
fn a_panels_view_of_a_scene_holds_the_grid_a_game_writes_over_it() {
    let root = common::root("animation-layers-view");
    let evidence = root.join("evidence");
    let program = common::put(&evidence, &common::unhex(common::COUNTER));
    let int = json!({"type": "i32"});
    let game = item(
        "logic@1",
        "game",
        json!({"program": program, "step_rate": 60, "writes": {"steps": int, "presses": int}}),
    );
    let ansi = vec!["ink"; 16];
    let grid = item(
        "cells@1",
        "grid",
        json!({"size": {"cols": 1, "rows": 1, "cell": [80, 80]},
            "font": {"family": "mono", "size": 60, "fallback": [], "ligatures": false},
            "palette": {"fg": "ink", "bg": "ground", "ansi": ansi, "truecolor": true},
            "grid": {"array": "game.presses", "size": [1, 1], "glyphs": ["#", "o"], "roles": ["ink", "ink"]}}),
    );
    let mut scene = solid(sliding(), None);
    for module in ["cells", "logic"] {
        scene["requires"]["modules"][module] = json!("^1");
    }
    let [bare, held] = [vec![], vec![game, grid]].map(|over| {
        for item in over {
            scene["items"][item["id"].as_str().expect("an ID")] = item.clone();
        }
        let show = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC,
            "document": scene, "t": "0s", "include": ["issues", "pixels"]});
        let calls = json!([show, {"call": "view", "panel": "main"}]);
        let replies = common::replies(&common::scenario(&evidence, &[DOC], calls));
        assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
        let view = &replies[1]["snapshot"]["sha256"];
        assert_eq!(
            view, &replies[0]["snapshots"][0]["sha256"],
            "{}",
            replies[1]
        );
        view.clone()
    });
    let _ = std::fs::remove_dir_all(&root);
    assert_ne!(bare, held, "the grid shows");
}
