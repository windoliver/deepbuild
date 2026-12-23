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
    let mut assets = Map::new();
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
    let root = Root::new();
    let out = root.0.join("film");
    let call = json!({"call": "export", "doc": DOC, "out": out, "range": range, "video": {"codec": "png_seq"}});
    let reply = ask(&root, looks, doc, &[call]).remove(0);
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
    let second = 705_600_000;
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
    let brightest = |stops: i32| {
        let root = Root::new();
        let video = json!({"codec": "hevc", "color": "bt2020_pq", "bit_depth": 10});
        let call = json!({"call": "export", "doc": DOC, "out": root.0.join("film.mp4"), "range": ["0s", "0.125s"], "video": video});
        let looks = [look("plain", json!({"exposure": stops}))];
        let reply = ask(&root, &looks, sliding(), &[call]).remove(0);
        assert_eq!(reply["outcome"], "exported", "{reply}");
        let light = reply["receipt"]["content_light"]["max_cll"].as_f64();
        light.unwrap_or_else(|| panic!("the brightest pixel: {reply}"))
    };
    let (bright, brighter) = (brightest(0), brightest(1));
    assert!(
        (brighter / bright - 2.0).abs() < 0.05,
        "one stop more is twice the light: {bright} and {brighter} nits"
    );
}

#[test]
fn a_fade_between_two_looks_mixes_the_two_pictures() {
    let (day, night) = (plain(), night());
    let doc = |fades: bool| {
        let mut doc = scene(slab(10.0), "2s");
        doc["shots"] = json!({
            "one": {"start": "0s", "end": "1s", "camera": "cam", "look": "plain"},
            "two": {"start": "1s", "end": "2s", "camera": "cam", "look": "night"}});
        if fades {
            doc["transitions"] = json!({"fade": {"from": "one", "to": "two", "kind": "cross_fade", "span": "0.5s", "ease": "linear"}});
        }
        doc
    };
    let looks = [day, night];
    let [from, to] = ["0.5s", "1.5s"].map(|t| still(&looks, doc(false), t));
    assert!(
        differing(&from, &to) > SIZE[0] * SIZE[1] / 2,
        "each shot draws in its own look"
    );
    let mixed = still(&looks, doc(true), "1s");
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
