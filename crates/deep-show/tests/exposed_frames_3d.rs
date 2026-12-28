#![cfg(target_os = "macos")]

use std::collections::BTreeSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};

use exr::prelude::{read_all_flat_layers_from_file, FlatSamples};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB6313E00000000000000001";
const SIZE: [usize; 2] = [320, 180];
const METRE: f64 = 40.0;
const FPS: usize = 24;
const SPEED: f64 = 12.0;

struct Root(PathBuf);

impl Root {
    fn new() -> Root {
        static MADE: AtomicUsize = AtomicUsize::new(0);
        let name = format!(
            "deep-show-exposed-{}-{}",
            std::process::id(),
            MADE.fetch_add(1, Ordering::Relaxed)
        );
        Root(std::env::temp_dir().join(name))
    }
}

impl Drop for Root {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

fn look(id: &str, fields: Value) -> Value {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["id"] = json!(id);
    look["basis"] = json!("physical");
    look["exposure"] = json!(0);
    look["themes"] = json!({"light": {}, "dark": {}});
    let fields = fields.as_object().expect("the look's own fields").clone();
    look.as_object_mut().expect("a look").extend(fields);
    look
}

fn plain() -> Value {
    look("plain", json!({}))
}

fn night() -> Value {
    let day = look("night", json!({})).to_string();
    let swapped = day
        .replace("#ffffff", "#held")
        .replace("#1b1d22", "#ffffff")
        .replace("#held", "#1b1d22");
    serde_json::from_str(&swapped).expect("a look")
}

fn shutter() -> Value {
    json!({"shutter_angle": 180, "samples": 8, "adaptive": false})
}

fn blurred() -> Value {
    look(
        "blurred",
        json!({"motion_blur": shutter(), "samples": {"live": 1, "export": 1}}),
    )
}

fn sampled() -> Value {
    look("sampled", json!({"samples": {"live": 1, "export": 16}}))
}

fn item(id: &str, order: &str, kind: &str, params: Value, at: Value) -> Value {
    json!({"id": id, "name": id, "order": order, "kind": kind, "params": params, "at": at})
}

fn slab(turn: f64) -> Value {
    let params = json!({"size": [1, 2, 0.1], "paint": {"fill": {"role": "ink"}}});
    item(
        "slab",
        "a1",
        "mark.box@1",
        params,
        json!({"pos": [0, 0, 0], "rot": [0, 0, turn]}),
    )
}

fn scene(solid: Value, span: &str) -> Value {
    let lens = json!({"projection": "orthographic", "position": [0, 0, 10], "target": [0, 0, 0],
                      "view_width": SIZE[0] as f64 / METRE, "near": 0.1, "far": 50});
    let id = solid["id"].as_str().expect("the solid's ID").to_string();
    let mut items = json!({"cam": item("cam", "a0", "camera@1", lens, json!({"pos": [0, 0, 0]}))});
    items[id] = solid;
    json!({"format": 1, "profile": "scene", "title": "A slab", "description": "A dark slab on a light ground.",
           "size": SIZE, "camera": "cam", "transport": {"span": span, "frame_rate": [FPS, 1]},
           "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}, "items": items})
}

fn slides(mut doc: Value) -> Value {
    let key = |t: &str, x: f64| json!({"t": t, "value": x, "interp": "linear"});
    let half = SPEED / 4.0;
    doc["channels"] = json!({"slide": {"target": "items/slab/at/pos/0", "type": "f32",
        "keys": {"k00": key("0s", -half), "k01": key("0.5s", half)}}});
    doc
}

fn sliding() -> Value {
    slides(scene(slab(0.0), "0.5s"))
}

fn opening() -> Value {
    let lens = json!({"projection": "orthographic", "position": [0, 0.5, 1.5], "target": [0, 0.1, 0.1],
                      "view_width": 0.5, "near": 0.1, "far": 50});
    let book = json!({"pages": ["left", "right"], "size": [300, 200], "angle": 60});
    let key = |t: &str, angle: f64| json!({"t": t, "value": angle, "interp": "linear"});
    json!({"format": 1, "profile": "figure", "title": "A book", "description": "A spread that opens.",
           "size": SIZE, "camera": "cam", "transport": {"span": "0.5s", "frame_rate": [FPS, 1]},
           "requires": {"modules": {"popup": "^1", "scene3d": "^1", "motion": "^1"}},
           "items": {"cam": item("cam", "a0", "camera@1", lens, json!({"pos": [0, 0, 0]})),
                     "book": {"id": "book", "name": "book", "order": "a1", "kind": "spread@1", "params": book}},
           "channels": {"open": {"target": "items/book/params/angle", "type": "f32",
               "keys": {"k00": key("0s", 40.0), "k01": key("0.5s", 160.0)}}}})
}

fn slabs(x: f64, more: Value) -> Value {
    let mut doc = scene(slab(0.0), "1s");
    doc["items"]["slab"]["visible"] = json!(false);
    let (rows, turns) = ([[x, -1.1, 0.0], [x, 1.1, 0.0]], [[0, 0, 0, 1]; 2]);
    let params = json!({"of": ["slab"], "ids": [1, 2], "pos": rows, "rot": turns});
    doc["items"]["slabs"] = item(
        "slabs",
        "a2",
        "instance@1",
        params,
        json!({"pos": [0, 0, 0]}),
    );
    let own = doc.as_object_mut().expect("a document");
    own.extend(more.as_object().expect("its worlds").clone());
    doc
}

fn swapped(transition: Value) -> Value {
    let mut doc = scene(slab(10.0), "2s");
    doc["shots"] = json!({
        "one": {"start": "0s", "end": "1s", "camera": "cam", "look": "plain"},
        "two": {"start": "1s", "end": "2s", "camera": "cam", "look": "night"}});
    if let Some(own) = transition.as_object() {
        let mut swap = json!({"from": "one", "to": "two", "span": "0.5s", "ease": "linear"});
        swap.as_object_mut().expect("a swap").extend(own.clone());
        doc["transitions"] = json!({"swap": swap});
    }
    doc
}

fn wiped() -> Value {
    let reads = json!(["outgoing", "incoming", "progress"]);
    let mut doc =
        swapped(json!({"kind": "operator", "operator": {"op": "wiping", "reads": reads}}));
    let side = |side: &str| json!({"type": "texture", "from": {"transition": side}});
    let share = json!({"type": "f32", "unit": "ratio", "from": {"transition": "progress"},
        "range": [0, 1], "default": 0});
    let sampled =
        |side: &str| json!({"op": "sample@1", "args": {"tex": side, "uv": "uv", "lod": 0}});
    let chosen = |old: Value, new: Value| json!({"op": "select@1", "args": {"f": old, "t": new, "cond": "past"}});
    let params = json!({"origin": "composed", "about": "A wipe: the new side left of the progress.",
        "inputs": {"outgoing": side("outgoing"), "incoming": side("incoming"), "progress": share},
        "steps": {"uv": {"op": "screen_uv@1"},
            "x": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
            "past": {"op": "lt@1", "args": {"a": "x", "b": "progress"}},
            "old": sampled("outgoing"), "new": sampled("incoming"),
            "shown": chosen(json!("old"), json!("new")), "covers": chosen(json!(0), json!(1))},
        "outputs": {"color": "shown", "coverage": "covers", "blend": "replace"},
        "cost": {"ns_per_px": 0.02}, "resolution": "full"});
    doc["requires"]["modules"]["effects"] = json!("^1");
    doc["items"]["wiping"] = json!({"id": "wiping", "name": "wiping", "order": "a9",
        "kind": "gpu.pass@1", "params": params});
    doc
}

fn page(kind: &str) -> Value {
    let rect = |id: &str, order: &str, role: &str, sides: [f64; 4]| {
        json!({"id": id, "name": id, "order": order, "kind": "rect@1", "at": {"pos": [0, 0, 0]},
               "params": {"box": sides, "paint": {"fill": {"role": role}}}})
    };
    let mut doc = json!({"format": 1, "profile": kind, "title": "A card", "description": "A card that slides over a page.",
        "size": SIZE, "transport": {"span": "0.25s", "frame_rate": [FPS, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "items": {"field": rect("field", "a0", "muted", [0.0, 120.0, 320.0, 60.0]),
                  "slab": rect("slab", "a1", "ink", [10.0, 40.0, 60.0, 60.0])}});
    let key = |t: &str, x: f64| json!({"t": t, "value": x, "interp": "linear"});
    doc["channels"] = json!({"slide": {"target": "items/slab/at/pos/0", "type": "f32",
        "keys": {"k00": key("0s", 0.0), "k01": key("0.25s", 100.0)}}});
    doc
}

fn answered(root: &Root, looks: &[Value], mut doc: Value, calls: &[Value]) -> Vec<Value> {
    let evidence = root.0.join("evidence");
    let mut assets = doc["assets"].as_object().cloned().unwrap_or_default();
    for look in looks {
        let sha = put(&evidence, look.to_string().as_bytes());
        let id = look["id"].as_str().expect("the look's ID");
        assets.insert(
            id.into(),
            json!({"sha256": sha, "license": {"id": "Apache-2.0", "terms": "Apache License, version 2.0.",
                "shareable": true, "credit": "Made by deep-show's tests."}}),
        );
    }
    doc["look"] = json!({"asset": format!("{}@1", looks[0]["id"].as_str().expect("an ID"))});
    doc["assets"] = Value::Object(assets);
    let shown = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": doc, "include": ["issues"]});
    let calls: Vec<Value> = std::iter::once(shown)
        .chain(calls.iter().cloned())
        .collect();
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, SIZE[0], SIZE[1]]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    answer["replies"].as_array().expect("the replies").clone()
}

fn ask(root: &Root, looks: &[Value], doc: Value, calls: &[Value]) -> Vec<Value> {
    let mut replies = answered(root, looks, doc, calls);
    let shown = replies.remove(0);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    replies
}

fn seen(looks: &[Value], doc: &Value, call: Value) -> String {
    let reply = ask(&Root::new(), looks, doc.clone(), &[call]).remove(0);
    let sha = reply["snapshots"][0]["sha256"].as_str();
    sha.unwrap_or_else(|| panic!("a picture: {reply}"))
        .to_string()
}

fn back(t: &str) -> Value {
    json!({"call": "render_back", "session": "sess-alpha", "doc": DOC, "rev": 1, "t": t})
}

fn files(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        match p.is_dir() {
            true => found.extend(files(&p)),
            false => found.push(p),
        }
    }
    found.sort();
    found
}

struct Film {
    hashes: Vec<Value>,
    frames: Vec<Vec<u8>>,
}

fn film(looks: &[Value], doc: Value, range: Value) -> Film {
    film_in(&Root::new(), looks, doc, range)
}

fn film_in(root: &Root, looks: &[Value], doc: Value, range: Value) -> Film {
    let out = root.0.join("film");
    let call = json!({"call": "export", "doc": DOC, "out": out, "range": range, "video": {"codec": "png_seq"}});
    let reply = ask(root, looks, doc, &[call]).remove(0);
    assert_eq!(reply["outcome"], "exported", "{reply}");
    let hashes = reply["receipt"]["frame_hashes"].as_array();
    let pictures = files(&out);
    let png = |p: &&PathBuf| p.extension().is_some_and(|e| e == "png");
    let read = |p: &PathBuf| image::open(p).expect("a PNG").to_rgba8().into_raw();
    Film {
        hashes: hashes.expect("the frames' hashes").clone(),
        frames: pictures.iter().filter(png).map(read).collect(),
    }
}

fn still(looks: &[Value], doc: Value, t: &str) -> Vec<u8> {
    film(looks, doc, json!({"still": {"t": t}}))
        .frames
        .remove(0)
}

fn row(rgba: &[u8], y: usize) -> Vec<u8> {
    (0..SIZE[0])
        .map(|x| rgba[(y * SIZE[0] + x) * 4 + 1])
        .collect()
}

fn between(row: &[u8]) -> usize {
    let (lo, hi) = (
        *row.iter().min().expect("px"),
        *row.iter().max().expect("px"),
    );
    assert!(
        hi > lo + 100,
        "the row holds a dark slab on a light ground: {lo} to {hi}"
    );
    row.iter()
        .filter(|&&v| v > lo.saturating_add(4) && v < hi - 4)
        .count()
}

fn differing(a: &[u8], b: &[u8]) -> usize {
    assert_eq!(a.len(), b.len());
    let (a, b) = (a.as_chunks::<4>().0, b.as_chunks::<4>().0);
    a.iter().zip(b).filter(|(p, q)| p != q).count()
}

fn swept() -> f64 {
    SPEED * METRE / FPS as f64 / 2.0
}

#[test]
fn a_moving_solid_is_blurred_over_the_shutter() {
    let sharp = between(&row(&still(&[plain()], sliding(), "0.25s"), 90));
    let ramps = between(&row(&still(&[blurred()], sliding(), "0.25s"), 90));
    assert!(
        sharp <= 4,
        "without blur its two edges are sharp: {sharp} px"
    );
    let both = 2.0 * swept();
    assert!(
        (ramps as f64 - both).abs() <= 0.2 * both,
        "it moves {:.0} px while the shutter is open, so each edge is a ramp that long: {ramps} px",
        swept()
    );
}

fn sliding_before_a_lens(sky: Option<&str>) -> Value {
    let mut doc = sliding();
    doc["items"]["cam"]["params"] = json!({"projection": "perspective", "position": [0, 0, 10],
        "target": [0, 0, 0], "fov": 60, "near": 0.1, "far": 50});
    if let Some(sha) = sky {
        doc["assets"] = json!({"hlg.mp4": {"sha256": sha, "license": "CC0-1.0"}});
        doc["items"]["sky"] = json!({"id": "sky", "name": "sky", "order": "a2", "kind": "sky@1",
            "params": {"background": {"video": {"asset": sha, "frames": {"start": "0s", "in": 0, "rate": [1, 1]}}}}});
    }
    doc
}

fn corner_of_the_frame(look: Value, sky: bool) -> [u8; 3] {
    let root = Root::new();
    let sha = put(&root.0.join("evidence"), include_bytes!("fixtures/hlg.mp4"));
    let doc = sliding_before_a_lens(sky.then_some(sha.as_str()));
    let rgba = film_in(&root, &[look], doc, json!({"still": {"t": "0.25s"}}))
        .frames
        .remove(0);
    let at = (4 * SIZE[0] + 4) * 4;
    [rgba[at], rgba[at + 1], rgba[at + 2]]
}

#[test]
fn a_blurred_frame_keeps_the_hlg_sky_video_behind_its_moving_solid() {
    let bare = corner_of_the_frame(plain(), false);
    let sharp = corner_of_the_frame(plain(), true);
    let soft = corner_of_the_frame(blurred(), true);
    assert_ne!(sharp, bare, "the sky video draws behind the sharp frame");
    let apart = (0..3).map(|c| sharp[c].abs_diff(soft[c])).max();
    assert!(
        apart <= Some(2),
        "the blurred frame's sky is the sharp frame's: {soft:?} against {sharp:?}"
    );
}

#[test]
fn a_still_edge_has_the_shades_of_every_sample() {
    let shades = |look: Value| {
        let rgba = still(&[look], scene(slab(10.0), "0.5s"), "0s");
        let greens: BTreeSet<u8> = rgba.as_chunks::<4>().0.iter().map(|p| p[1]).collect();
        greens.len()
    };
    let (one, many) = (shades(plain()), shades(sampled()));
    assert!(
        many >= 4 * one,
        "sixteen samples give a slanted edge many more shades than one: {many} against {one}"
    );
}

#[test]
fn a_printed_page_draws_every_sample_too() {
    let printed = |look: Value| {
        let sheet = json!({"size": [80, 45], "landscape": false, "margin": 0, "dpi": 100});
        let sheet = json!({"box": [0, 0, SIZE[0], SIZE[1]], "page": sheet});
        let mut doc = scene(slab(10.0), "0.5s");
        doc["requires"]["modules"]["marks2d"] = json!("^1");
        doc["items"]["page"] = item("page", "a2", "frame@1", sheet, json!({"pos": [0, 0, 0]}));
        let root = Root::new();
        let out = root.0.join("slab.png");
        let call = json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "png"}}});
        let reply = ask(&root, &[look], doc, &[call]).remove(0);
        let page = image::open(&out).unwrap_or_else(|e| panic!("a page ({e}): {reply}"));
        page.to_rgba8().into_raw()
    };
    let changed = differing(&printed(plain()), &printed(sampled()));
    assert!(
        changed > 50,
        "sixteen samples a pixel change the slab's slanted edges on a page: {changed} px"
    );
}

#[test]
fn a_pop_up_is_blurred_once() {
    let mut finer = opening();
    finer["transport"]["frame_rate"] = json!([4 * FPS, 1]);
    let sharp = film(&[plain()], finer, json!(["0s", "0.5s"])).frames;
    let swept = differing(&sharp[FPS - 1], &sharp[FPS + 1]);
    let softened = differing(&still(&[blurred()], opening(), "0.25s"), &sharp[FPS]);
    assert!(swept > 500, "the pages move: {swept} px");
    assert!(
        softened > swept / 2 && softened < swept * 13 / 10,
        "the pages sweep {swept} px while the shutter is open, and blur softens {softened}"
    );
}

#[test]
fn a_loops_second_pass_shows_its_first_shot_again() {
    let second = 705_600_000_i64;
    let mut card = page("film");
    let flat = json!({"projection": "orthographic", "target": [160, 90, 0], "view_width": 320});
    card["camera"] = json!("cam");
    card["items"]["cam"] = item("cam", "a2", "camera@1", flat, json!({"pos": [0, 0, 0]}));
    let framings = [
        ("solid", scene(slab(0.0), "0.5s"), [0, 0, 0], [4, 8]),
        ("card", card, [160, 90, 0], [320, 160]),
    ];
    for (name, mut doc, target, widths) in framings {
        let shot = |start: &str, end: &str, width: usize| json!({"start": start, "end": end, "camera": "cam", "move": "hold", "target": target, "view_width": width});
        doc["shots"] =
            json!({"one": shot("0s", "0.25s", widths[0]), "two": shot("0.25s", "0.5s", widths[1])});
        doc["transport"] = json!({"span": "0.5s", "loop": "wrap", "frame_rate": [FPS, 1]});
        let hashes = film(&[plain()], doc.clone(), json!(["0s", "0.75s"])).hashes;
        assert_ne!(hashes[0], hashes[FPS / 4], "the {name}'s two shots differ");
        assert_eq!(
            hashes[FPS / 2..],
            hashes[..FPS / 4],
            "the {name}'s second pass starts with its first shot"
        );
        let calls = [1, 3, 5]
            .map(|k| json!({"call": "eval", "doc": DOC, "t": k * second / 8, "film": true}));
        let named: Vec<Value> = (ask(&Root::new(), &[plain()], doc, &calls).iter())
            .map(|reply| reply["film"]["cameras"]["cam"]["shot"].clone())
            .collect();
        assert_eq!(
            named,
            ["one", "two", "one"],
            "the {name}'s shot as reported"
        );
    }
}

#[test]
fn a_shot_draws_in_the_look_it_names() {
    let (day, night) = (plain(), night());
    let cut = |second: &str| {
        let mut doc = scene(slab(10.0), "2s");
        doc["shots"] = json!({
            "one": {"start": "0s", "end": "1s", "camera": "cam"},
            "two": {"start": "1s", "end": "2s", "camera": "cam", "look": second}});
        doc
    };
    let both = [day.clone(), night.clone()];
    let [by_day, by_night] = [&day, &night].map(|l| {
        still(
            std::slice::from_ref(l),
            cut(l["id"].as_str().unwrap()),
            "1.5s",
        )
    });
    assert!(
        differing(&by_day, &by_night) > SIZE[0] * SIZE[1] / 2,
        "the two looks draw two pictures"
    );
    assert_eq!(
        differing(&still(&both, cut("night"), "0.5s"), &by_day),
        0,
        "a shot that names no look draws in the document's"
    );
    assert_eq!(
        differing(&still(&both, cut("night"), "1.5s"), &by_night),
        0,
        "a shot draws in the look it names"
    );
}

#[test]
fn a_shot_whose_look_is_missing_is_named_and_never_drawn_in_another() {
    let mut doc = scene(slab(0.0), "1s");
    doc["shots"] = json!({"one": {"start": "0s", "end": "1s", "camera": "cam", "look": "lost"}});
    let root = Root::new();
    let call = json!({"call": "export", "doc": DOC, "out": root.0.join("film"), "range": {"still": {"t": "0s"}}, "video": {"codec": "png_seq"}});
    let replies = answered(&root, &[plain()], doc, &[call]);
    let issues = replies[0]["issues"].as_array().into_iter().flatten();
    let named: Vec<&Value> = issues.filter(|i| i["path"] == "shots/one/look").collect();
    assert_eq!(named.len(), 1, "{}", replies[0]);
    assert_eq!(named[0]["code"], "asset_missing");
    assert_ne!(replies[1]["outcome"], "exported", "{}", replies[1]);
}

#[test]
fn a_film_names_what_it_leaves_out_of_its_look() {
    let mut doc = scene(slab(0.0), "0.5s");
    let half = json!({"size": [4, 8, 1]});
    doc["items"]["half"] = item("half", "a2", "mark.box@1", half, json!({"pos": [2, 0, 0]}));
    doc["shots"] = json!({
        "one": {"start": "0s", "end": "0.25s", "camera": "cam", "regions": [{"mask": "half", "look": "night"}]},
        "two": {"start": "0.25s", "end": "0.5s", "camera": "cam", "look": "on_twos"}});
    doc["transitions"] =
        json!({"turn": {"from": "one", "to": "two", "kind": "wipe", "span": "0.125s"}});
    let on_twos = |id: &str| look(id, json!({"time": {"quantize_hz": 12}}));
    let root = Root::new();
    let calls = [
        json!({"call": "export", "doc": DOC, "out": root.0.join("film"), "video": {"codec": "png_seq"}}),
        json!({"call": "export", "doc": DOC, "out": root.0.join("slab.exr"), "range": {"still": {"t": "0s"}}, "video": {"codec": "exr"}}),
    ];
    for reply in ask(
        &root,
        &[on_twos("plain"), night(), on_twos("on_twos")],
        doc,
        &calls,
    ) {
        let warnings = reply["receipt"]["warnings"].as_array();
        let named: Vec<&str> = (warnings.into_iter().flatten())
            .filter_map(|w| w["path"].as_str())
            .collect();
        let left_out = [
            "shots/one/regions",
            "look/time/quantize_hz",
            "shots/two/look",
            "transitions/turn",
        ];
        assert_eq!(named, left_out, "{reply}");
    }
}

#[test]
fn an_hdr_film_is_as_bright_as_its_look_says() {
    let brightest = |exposure: i32| {
        let root = Root::new();
        let video = json!({"codec": "hevc", "color": "bt2020_pq", "bit_depth": 10});
        let call = json!({"call": "export", "doc": DOC, "out": root.0.join("film.mp4"), "range": ["0s", "0.125s"], "video": video});
        let looks = [look("plain", json!({"exposure": exposure}))];
        let reply = ask(&root, &looks, sliding(), &[call]).remove(0);
        assert_eq!(reply["outcome"], "exported", "{reply}");
        let light = reply["receipt"]["content_light"]["max_cll"].as_f64();
        light.unwrap_or_else(|| panic!("the brightest pixel: {reply}"))
    };
    let [bright, darker] = [0, 1].map(brightest);
    assert!(
        (bright / darker - 2.0).abs() < 0.05,
        "one EV100 more is half the light: {bright} and {darker} nits"
    );
}

#[test]
fn a_fade_between_two_looks_mixes_the_two_pictures() {
    let looks = [plain(), night()];
    let [from, to] = ["0.5s", "1.5s"].map(|t| still(&looks, swapped(Value::Null), t));
    assert!(
        differing(&from, &to) > SIZE[0] * SIZE[1] / 2,
        "each shot draws in its own look"
    );
    let mixed = still(&looks, swapped(json!({"kind": "cross_fade"})), "1s");
    let off = |((m, a), b): ((&u8, &u8), &u8)| {
        (f64::from(*m) - (f64::from(*a) + f64::from(*b)) / 2.0).abs()
    };
    let worst = (mixed.iter().zip(&from).zip(&to))
        .map(off)
        .fold(0.0, f64::max);
    assert!(
        worst <= 1.5,
        "half way through the fade each pixel is half way between the two looks: {worst} codes off"
    );
}

#[test]
fn nothing_is_blurred_while_a_reader_holds() {
    let held = |look: Value, t: &str| {
        let mut doc = sliding();
        doc["markers"] =
            json!({"read": {"kind": "hold", "name": "read", "t": "0.125s", "span": "0.125s"}});
        still(&[look], doc, t)
    };
    assert_eq!(
        differing(&held(blurred(), "0.125s"), &held(plain(), "0.125s")),
        0,
        "the hold's first frame is sharp, its shutter closed"
    );
    assert!(
        differing(&held(blurred(), "0.375s"), &held(plain(), "0.375s")) > 0,
        "outside the hold the slab is blurred"
    );
    let card = |look: Value, t: &str| {
        let mut doc = page("film");
        doc["markers"] =
            json!({"read": {"kind": "hold", "name": "read", "t": "0.125s", "span": "0.125s"}});
        still(&[look], doc, t)
    };
    assert_eq!(
        differing(&card(blurred(), "0.125s"), &card(plain(), "0.125s")),
        0,
        "a 2D film's hold is sharp too"
    );
}

#[test]
fn a_film_and_a_still_show_an_instancers_bodies_where_their_world_has_moved_them() {
    let body = json!({"kind": "dynamic", "each": "slabs", "velocity": {"linear": [2, 0, 0]},
        "shapes": [{"shape": "slab", "contact_material": "plain"}]});
    let world = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, 0, 0], "seed": 1, "mode": "dynamic", "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 16, "particles": 0},
        "contact_materials": {"plain": {"friction": 0.5, "restitution": 0, "density": 500}},
        "shapes": {"slab": {"kind": "box", "half": [0.5, 1, 0.05]}}, "bodies": {"slabs": body},
        "outputs": {"slabs": {"from": "slabs#*", "read": "pose", "to": "items/slabs"}}});
    let sliding = slabs(-1.0, json!({"worlds": {"lab": world}}));
    let [began, slid] = [-1.0, 0.0].map(|x| slabs(x, json!({})));
    let looks = [plain()];
    let film = film(&looks, sliding.clone(), json!(["0s", "1s"]));
    let expected = [&began, &slid].map(|doc| still(&looks, doc.clone(), "0s"));
    assert!(expected[0] != expected[1], "half a second moves the slabs");
    let shown = [0, FPS / 2].map(|k| &film.frames[k]);
    assert_eq!([0, 1].map(|k| differing(shown[k], &expected[k])), [0, 0]);
    assert_eq!(
        seen(&looks, &sliding, back("0.5s")),
        seen(&looks, &slid, back("0s"))
    );
}

#[test]
fn a_transitions_own_pass_draws_its_two_sides_alone_and_is_a_fade_under_reduced_motion() {
    let looks = [plain(), night()];
    let [old, new] = ["0.5s", "1.5s"].map(|t| still(&looks, swapped(Value::Null), t));
    let shown = still(&looks, wiped(), "1s");
    let half = SIZE[0] / 2;
    for y in [10, SIZE[1] / 2] {
        let [old, new, shown] = [&old, &new, &shown].map(|picture| row(picture, y));
        let sides = new[..half].iter().chain(&old[half..]);
        let off = shown.iter().zip(sides).map(|(a, b)| a.abs_diff(*b)).max();
        assert!(off <= Some(1), "row {y} is {off:?} codes off its two sides");
    }
    let reduced = json!({"call": "eval", "doc": DOC, "t": 705_600_000, "pixels": true,
        "view": {"reduced_motion": true}});
    let faded = swapped(json!({"kind": "cross_fade"}));
    assert_eq!(
        seen(&looks, &wiped(), reduced.clone()),
        seen(&looks, &faded, reduced)
    );
}

#[test]
fn an_eval_shows_arranged_items_where_a_still_does() {
    let mut doc = scene(slab(0.0), "1s");
    let base = json!({"size": [2, 0.2, 1], "paint": {"fill": {"role": "ink"}}});
    doc["items"]["base"] = item(
        "base",
        "a2",
        "mark.box@1",
        base,
        json!({"pos": [0, -0.6, 0]}),
    );
    let looks = [plain()];
    let apart = seen(&looks, &doc, back("0s"));
    let set =
        json!({"items": ["slab", "base"], "relations": [{"a": "slab", "rel": "on", "b": "base"}]});
    doc["items"]["set"] =
        json!({"id": "set", "name": "set", "order": "a3", "kind": "arrange@1", "params": set});
    let eval = json!({"call": "eval", "doc": DOC, "t": 0, "pixels": true});
    let [still, evaluated] = [back("0s"), eval].map(|call| seen(&looks, &doc, call));
    assert_ne!(still, apart);
    assert_eq!(evaluated, still);
}

#[test]
fn a_seek_draws_the_frame_the_film_plays() {
    let whole = film(&[blurred()], sliding(), json!(["0s", "0.5s"]));
    let part = film(&[blurred()], sliding(), json!(["0.25s", "0.5s"]));
    assert_eq!(whole.hashes.len(), FPS / 2);
    assert!(
        between(&row(&whole.frames[FPS / 4], 90)) > 4,
        "the film is blurred"
    );
    assert_eq!(whole.hashes[FPS / 4..], part.hashes[..]);
}

#[test]
fn an_exr_holds_the_blurred_light_and_the_frames_own_ids() {
    let read = |look: Value| {
        let root = Root::new();
        let out = root.0.join("slab.exr");
        let call = json!({"call": "export", "doc": DOC, "out": out, "range": {"still": {"t": "0.25s"}}, "video": {"codec": "exr"}});
        let reply = ask(&root, &[look], sliding(), &[call]).remove(0);
        assert_eq!(reply["outcome"], "exported", "{reply}");
        let image = read_all_flat_layers_from_file(&out).expect("an EXR");
        let channels = &image.layer_data[0].channel_data.list;
        let named = |name: &str| {
            let of = channels.iter().find(|c| c.name.to_string() == name);
            &of.unwrap_or_else(|| panic!("the layer {name}")).sample_data
        };
        let FlatSamples::F16(green) = named("color.G") else {
            panic!("color is half floats")
        };
        let FlatSamples::U32(ids) = named("id.ID") else {
            panic!("IDs are whole numbers")
        };
        let light: Vec<f32> = green.iter().map(|v| v.to_f32()).collect();
        (light, ids.clone())
    };
    let ((sharp, sharp_ids), (soft, soft_ids)) = (read(plain()), read(blurred()));
    let ramp = |light: &[f32]| {
        let wide = light.len() / SIZE[1];
        let row = &light[90 * wide..91 * wide];
        let hi = row.iter().copied().fold(0.0, f32::max);
        let lo = row.iter().copied().fold(f32::MAX, f32::min);
        let edge = 0.03 * (hi - lo);
        row.iter()
            .filter(|&&v| v > lo + edge && v < hi - edge)
            .count()
    };
    assert!(ramp(&sharp) <= 4, "{} px", ramp(&sharp));
    assert!(
        ramp(&soft) as f64 >= 1.5 * swept(),
        "the light of the slab is spread over its path: {} px",
        ramp(&soft)
    );
    assert_eq!(soft_ids, sharp_ids, "the IDs are those of the frame's time");
}

#[test]
fn a_2d_film_with_blur_or_held_drawings_is_a_video_too() {
    let held = json!({"quantize_hz": 12, "state": {"span": "0.25s", "interp": {"ease": {"name": "in_out_cubic"}}}});
    let looks = [
        look("blurred", json!({"motion_blur": shutter()})),
        look("on_twos", json!({"time": held})),
    ];
    for look in looks {
        let name = look["id"].clone();
        let root = Root::new();
        let call = json!({"call": "export", "doc": DOC, "out": root.0.join("card.mp4"), "video": {"codec": "h264"}});
        let reply = ask(&root, &[look], page("film"), &[call]).remove(0);
        assert_eq!(reply["outcome"], "exported", "{name}: {reply}");
    }
}

#[test]
fn a_viewer_names_the_frames_the_film_holds() {
    let mut doc = sliding();
    doc["profile"] = json!("film");
    let root = Root::new();
    let film = root.0.join("film");
    let calls = [
        json!({"call": "export", "doc": DOC, "out": film, "video": {"codec": "png_seq"}}),
        json!({"call": "play", "doc": DOC, "display_hz": FPS, "to": 705_600_000 / FPS * (FPS / 2 - 1), "presented": true}),
    ];
    let replies = ask(&root, &[blurred()], doc, &calls);
    let sixth = image::open(&files(&film)[FPS / 4]).expect("a PNG");
    assert!(
        between(&row(&sixth.to_rgba8().into_raw(), 90)) > 4,
        "the film is blurred"
    );
    let shown: Vec<&Value> = (replies[1]["presented"].as_array())
        .unwrap_or_else(|| panic!("each frame shown: {}", replies[1]))
        .iter()
        .map(|p| &p["hash"])
        .collect();
    let written = replies[0]["receipt"]["frame_hashes"]
        .as_array()
        .expect("the frames' hashes");
    assert_eq!(shown, written.iter().collect::<Vec<_>>());
}
