#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [usize; 2] = [96, 48];
const BLOCK: usize = 8;
const STEP: i64 = 11_760_000;
const FPS: usize = 10;
const LAST: usize = 4;
const BEAD: f64 = 0.5;
const BEAD_PX: f64 = BEAD * SIZE[0] as f64 / 4.0;
const SIX_FRAMES_AT_30_FPS: (&str, &str) = (
    "../deep-show/tests/fixtures/hlg.mp4",
    "db9f94676583112049b9243094c69bfd21a5e7b0327899198bd97c5cbe1dfed6",
);
const LAMP: (&str, [f64; 2]) = ("items/lamp/at/pos/0", [-1.0, 1.0]);
const MOVES: [(&str, [f64; 2]); 5] = [
    LAMP,
    ("items/screen/at/pos/0", [-1.5, 1.5]),
    ("items/glow/params/emission_strength", [0.0, 40.0]),
    ("items/sky/params/ambient_top/1", [0.0, 4.0]),
    ("items/section/params/planes/0/offset", [2.5, 1.0]),
];

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-476-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn room_where_a_channel_moves((target, [from, to]): (&str, [f64; 2])) -> Value {
    let panel = |material: &str, size: [f64; 3], pos: [f64; 3]| json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": pos}, "material": material});
    let paint = |more: Value| {
        let mut params =
            json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0});
        (params.as_object_mut().expect("params")).extend(more.as_object().expect("fields").clone());
        json!({"kind": "material@1", "params": params})
    };
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 2.4], "target": [0, 0, 0],
                                               "view_width": 4, "near": 0.05, "far": 50}},
        "sky": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
        "plaster": paint(json!({})),
        "glow": paint(json!({"emission": [1, 1, 1, 1], "emission_strength": 0})),
        "floor": panel("plaster", [4.0, 2.0, 0.1], [0.0, 0.0, -0.05]),
        "left": panel("plaster", [0.1, 2.0, 2.0], [-2.05, 0.0, 1.0]),
        "right": panel("glow", [0.1, 2.0, 2.0], [2.05, 0.0, 1.0]),
        "back": panel("plaster", [4.0, 0.1, 2.0], [0.0, 1.05, 1.0]),
        "screen": panel("plaster", [0.1, 1.0, 1.2], [-1.5, 0.4, 0.6]),
        "lamp": {"kind": "light.point@1", "params": {"power": 800, "radius": 0.05, "range": 30, "shadow": true}, "at": {"pos": [-1, 0, 1.6]}},
        "section": {"kind": "cutaway@1", "params": {"class": "document", "planes": [{"normal": [0, 0, 1], "offset": 2.5}]}},
        "bounce": {"kind": "light.probe@1", "at": {"pos": [0, 0, 1]}, "params": {
            "type": "irradiance", "size": [4, 2, 2], "irradiance": {"spacing": 0.5, "bounces": 1, "rays": 64, "include": "walls"}}},
    });
    for (k, (id, item)) in (items.as_object_mut().expect("items").iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "moves-476", "profile": "scene", "title": "A room where one thing moves",
        "description": "A #476 fixture.", "size": SIZE, "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "light_policy": {"rays": "auto", "effects": ["gi"], "gi": {"bounces": 2}},
        "collections": {"walls": {"members": ["floor", "left", "right", "back"]}},
        "items": items,
        "channels": {"moves": {"target": target, "type": "f32", "keys": {
            "from": {"t": "0.1s", "value": from, "interp": "linear"}, "to": {"t": "0.3s", "value": to, "interp": "linear"}}}},
    })
}

fn with(mut of: Value, more: &Value) -> Value {
    (of.as_object_mut().expect("an object")).extend(more.as_object().expect("fields").clone());
    of
}

fn frames(dir: &Path, room: &Value, class: &str, more: Value, frames: [usize; 2]) -> Vec<Value> {
    drawn(dir, room, &json!({}), class, more, frames)
}

fn drawn(
    dir: &Path,
    room: &Value,
    asked: &Value,
    class: &str,
    more: Value,
    [from, count]: [usize; 2],
) -> Vec<Value> {
    let look = json!({
        "roles": {"accent": "#ff2010", "ink": "#2040ff", "health": "#30c050", "ground": "#000000"},
        "status": {"pass": "#007429", "fail": "#bf232b", "invalid": "#8645b0", "blocked": "#a44700", "inconclusive": "#666600",
                   "running": "#0063b8", "needs_you": "#8a5900", "stale": "#326c6f", "idle": "#636464"},
        "status_treatment": {"core_min_px": 4, "glyph": {"pass": "✓", "fail": "✗", "invalid": "⊘", "blocked": "■", "inconclusive": "?", "running": "↻", "needs_you": "!", "stale": "◇", "idle": "○"}}, "min_distance": 0.1,
    });
    let look = with(look, &more);
    let doc = dir.join("doc.json");
    std::fs::write(&doc, room.to_string()).expect("the document is written");
    let verdicts = dir.join("verdicts.json");
    std::fs::write(
        &verdicts,
        json!({"hardware": "yes", "emulated": "no"}).to_string(),
    )
    .expect("the ray verdicts are written");
    let call = json!({"call": "view3d", "class": class, "doc": doc, "look": look, "looks": {"again": look}, "size": SIZE, "fps": FPS,
                      "from": from, "frames": count, "capture": "every", "targets": ["linear", "final"], "probes": true, "receipt": true});
    let call = with(call, asked);
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .arg("--ray-verdicts")
        .arg(&verdicts)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(
        child.stdin.take().expect("stdin"),
        "{}",
        json!({"out": dir, "calls": [call]})
    )
    .expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let reply = &answer["replies"][0];
    let rays = !room["light_policy"].is_null();
    assert!(!rays || reply["receipt"]["light"] == "rays", "{reply}");
    (reply["frames"].as_array().cloned()).unwrap_or_else(|| panic!("a frame, not {reply}"))
}

fn traced(frames: &[Value]) -> Vec<bool> {
    (frames.iter())
        .map(|f| f["probes"][0]["traced"] == json!(true))
        .collect()
}

fn blocks(dir: &Path, frame: &Value) -> Vec<f64> {
    let name = frame["linear"].as_str().expect("a linear file");
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear file");
    let mut means = vec![0.0; 3 * SIZE[0] * SIZE[1] / (BLOCK * BLOCK)];
    for (k, px) in bytes.as_chunks::<16>().0.iter().enumerate() {
        let [x, y] = [k % SIZE[0] / BLOCK, k / SIZE[0] / BLOCK];
        for (c, v) in px.as_chunks::<4>().0[..3].iter().enumerate() {
            means[3 * (y * SIZE[0] / BLOCK + x) + c] +=
                f64::from(f32::from_le_bytes(*v)) / (BLOCK * BLOCK) as f64;
        }
    }
    means
}

fn light(dir: &Path, frame: &Value) -> f64 {
    let green: Vec<f64> = blocks(dir, frame).into_iter().skip(1).step_by(3).collect();
    green.iter().sum::<f64>() / green.len() as f64
}

fn largest_change(a: &[f64], b: &[f64]) -> f64 {
    let brightest = a.iter().chain(b).copied().fold(0.0, f64::max);
    let changes = a.iter().zip(b).map(|(a, b)| (a - b).abs());
    changes.fold(0.0, f64::max) / brightest
}

fn add(room: &mut Value, id: &str, mut item: Value) {
    let mut more = json!({"id": id, "name": id, "layer": "main", "order": "b0"});
    (item.as_object_mut().expect("an item")).append(more.as_object_mut().expect("its names"));
    room["items"][id] = item;
}

fn room_whose_still_lamp_has_a_filter_that_turns() -> Value {
    let step = |op: &str, args: Value| json!({"op": op, "args": args});
    let steps = json!({
        "side": step("split@1", json!({"x": "uv", "pick": "x"})),
        "turned": step("add@1", json!({"a": "side", "b": "t"})),
        "angle": step("mul@1", json!({"a": "turned", "b": std::f64::consts::TAU})),
        "wave": step("sin@1", json!({"x": "angle"})),
        "half": step("mul@1", json!({"a": "wave", "b": 0.5})),
        "share": step("add@1", json!({"a": "half", "b": 0.5})),
        "rgb": step("compose@1", json!({"x": "share", "y": "share", "z": "share"})),
    });
    let mut room = room_where_a_channel_moves((LAMP.0, [LAMP.1[0]; 2]));
    room["items"]["lamp"]["params"]["function"] = json!("bright_side");
    let filter = json!({"kind": "gpu.material@1", "params": {
        "kind": "material", "origin": "composed", "about": "Light on one side of a lamp, which turns once a second.",
        "inputs": {}, "outputs": {"filter": "rgb"}, "cost": {"ns_per_px": 50}, "steps": steps}});
    add(&mut room, "bright_side", filter);
    room
}

fn room_lit_by_a_screen_whose_picture_changes() -> Value {
    let width = "items/page/params/content/red/params/box/2";
    let mut room = room_where_a_channel_moves((width, [30.0, 50.0]));
    let fill = |order: &str, role: &str, width: f64| json!({"kind": "rect@1", "order": order, "params": {"box": [0, 0, width, 60], "paint": {"fill": {"role": role}}}});
    let content = json!({"blue": fill("a0", "ink", 100.0), "red": fill("a1", "accent", 30.0)});
    let monitor = json!({"kind": "display@1", "at": {"pos": [1, -0.4, 0.1]},
                         "params": {"size": [0.8, 0.5], "bezel": 0.02, "paint": {"fill": {"role": "ink"}}}});
    add(&mut room, "monitor", monitor);
    let page = json!({"kind": "inset@1", "params": {"face": "monitor#screen", "size": [0.5, 0.3], "px_per_unit": 200, "content": content}});
    add(&mut room, "page", page);
    room["items"]["lamp"]["kind"] = json!("light.area@1");
    room["items"]["lamp"]["params"] = json!({"power": 800, "shape": "rect", "size": [1, 0.6], "range": 30, "shadow": true, "emission": "page"});
    room
}

fn room_with_bright_chips_that_hang_in_the_air() -> Value {
    let mut room = room_where_a_channel_moves(LAMP);
    let shine = json!({"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "emission": [1, 1, 1, 1], "emission_strength": 20}});
    let chip = json!({"kind": "mark.box@1", "visible": false, "params": {"size": [0.2, 0.2, 0.2]}, "material": "shine"});
    let chips = json!({"kind": "particles@1", "at": {"pos": [0, 0, 1]}, "params": {
        "count": 16, "life": 10, "emit": {"shape": "sphere", "radius": 0.6, "bursts": [{"t": "0s", "count": 16}]},
        "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0]}},
        "draw": {"mesh": {"of": ["chip"], "orient": "fixed"}}}});
    for (id, item) in [("shine", shine), ("chip", chip), ("chips", chips)] {
        add(&mut room, id, item);
    }
    room
}

fn room_with_sparks_that_hang_in_the_air() -> Value {
    let mut room = room_with_bright_chips_that_hang_in_the_air();
    let chips = room["items"]["chips"]["params"].as_object_mut();
    chips.expect("params").remove("draw");
    room
}

fn room_with_a_painted_board() -> Value {
    let mut room = room_where_a_channel_moves(LAMP);
    let fields =
        json!({"team": "i32", "tone": "f64", "pos": "vec3", "radius": "f64", "shape": "i32"});
    let splats = json!({"kind": "logic@1", "params": {"step_rate": 60, "emits": {"splat": {"fields": fields, "max_per_step": 8}}}});
    let board = json!({"kind": "mark.box@1", "at": {"pos": [0.8, 0, 0.3]}, "params": {"size": [1.2, 0.8, 0.1], "paint": {"fill": {"role": "ink"}}}});
    let coat = json!({"kind": "paint.layer@1", "params": {
        "onto": ["board"], "density": 80, "size": 2048, "stamps": {"list": "splats.occurrences", "kind": "splat"}, "shapes": ["blob"]}});
    for (id, item) in [("splats", splats), ("board", board), ("coat", coat)] {
        add(&mut room, id, item);
    }
    room["budget"] = json!({"class": "showpiece"});
    room["occurrences"] = json!({"splats.occurrences": [
        {"t": 0, "step": 0, "kind": "splat", "a": 0, "b": 0, "team": 1, "tone": 0.5, "pos": [0.8, 0, 0.35], "radius": 0.3, "shape": 0}]});
    room
}

fn room_with_a_unit_at_full_health() -> Value {
    let mut room = room_where_a_channel_moves(LAMP);
    let baked = |ty: &str, value: Value| {
        json!({"type": ty, "count": 1, "every": STEP, "linear": false,
               "steps": [{"step": 0, "changed": [[0, 1]], "values": [[0, [value]]]}]})
    };
    room["arrays"] = json!({"army.live": baked("bool", json!(true)), "army.gen": baked("i32", json!(0)),
                            "army.pos": baked("vec3", json!([0.8, -0.2, 0.4])), "army.hp": baked("f64", json!(1.0))});
    let column = |name: &str, to: &str| json!({"array": format!("army.{name}"), "as": to});
    let tank = json!({"kind": "mark.box@1", "visible": false, "params": {"size": [0.4, 0.4, 0.4]}, "material": "plaster"});
    let units = json!({"kind": "instance@1", "params": {
        "of": ["tank"], "live": column("live", "bool"), "gen": column("gen", "u32"), "pos": column("pos", "f32")}});
    let health =
        json!({"kind": "mark.bar@1", "params": {"anchor": "units", "fill": column("hp", "f64")}});
    for (id, item) in [("tank", tank), ("units", units), ("health", health)] {
        add(&mut room, id, item);
    }
    room
}

fn ball(pos: [f64; 3], lod: Value) -> Value {
    json!({"kind": "ball@1", "at": {"pos": pos}, "params": {"radius": BEAD / 2.0}, "material": "plaster", "lod": lod})
}

fn room_with_a_ball_and_a_failed_part_drawn_as_their_boxes_and_a_bead_half_way_to_its_own() -> Value
{
    let mut room = room_where_a_channel_moves(LAMP);
    let boxed_below = |px: f64| json!({"bands": [{"below_px": px, "show": "box"}], "margin": 0.1});
    let part = json!({"kind": "mark.box@1", "at": {"pos": [1.2, 0.4, 0.4]}, "params": {"size": [0.5, 0.4, 0.4]}, "material": "plaster", "lod": boxed_below(4000.0)});
    add(
        &mut room,
        "ball",
        ball([0.6, -0.4, 0.4], boxed_below(4000.0)),
    );
    add(
        &mut room,
        "bead",
        ball([-0.4, 0.4, 0.4], boxed_below(BEAD_PX)),
    );
    add(&mut room, "part", part);
    room["status_bindings"] =
        json!({"checked": {"target": "items/part/params/paint/stroke", "source": "verdict:part"}});
    room
}

fn without_rays(mut room: Value) -> Value {
    room.as_object_mut().expect("a room").remove("light_policy");
    (room["items"].as_object_mut().expect("items")).remove("bounce");
    room
}

fn rooms_that_are_still() -> Vec<(&'static str, Value, Value)> {
    let turned = json!({"viewer": [{"frame": 0, "camera": {"azimuth": 20}}]});
    let mut rooms = vec![
        ("bounce light", room_where_a_channel_moves(LAMP), json!({})),
        (
            "a screen",
            without_rays(room_lit_by_a_screen_whose_picture_changes()),
            json!({}),
        ),
        (
            "chips",
            without_rays(room_with_bright_chips_that_hang_in_the_air()),
            json!({}),
        ),
        (
            "sparks",
            without_rays(room_with_sparks_that_hang_in_the_air()),
            json!({}),
        ),
        (
            "paint",
            without_rays(room_with_a_painted_board()),
            json!({}),
        ),
        (
            "a selected unit's bar",
            without_rays(room_with_a_unit_at_full_health()),
            json!({"selection": ["units#0.0"]}),
        ),
        (
            "a ball and a failed part drawn as their boxes and a bead half way to its own",
            without_rays(
                room_with_a_ball_and_a_failed_part_drawn_as_their_boxes_and_a_bead_half_way_to_its_own(),
            ),
            json!({"states": {"verdict:part": "fail"}}),
        ),
        (
            "a view turned by hand",
            without_rays(room_where_a_channel_moves(LAMP)),
            turned,
        ),
    ];
    for (_, room, _) in &mut rooms {
        room.as_object_mut().expect("a room").remove("channels");
        room["transport"]["span"] = json!("10s");
    }
    rooms
}

fn box_out_of_sight() -> Value {
    json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [30, 40, -20]}, "material": "plaster"})
}

fn rooms_where_only_a_thing_out_of_sight_moves() -> Vec<(&'static str, Value, Value)> {
    let mut rooms = rooms_that_are_still();
    let moves = json!({"target": "items/stray/at/pos/0", "type": "f32", "keys": {
        "from": {"t": "0s", "value": 30, "interp": "linear"}, "to": {"t": "10s", "value": 530, "interp": "linear"}}});
    for (_, room, _) in &mut rooms {
        add(room, "stray", box_out_of_sight());
        room["channels"] = json!({"moves": moves});
    }
    rooms
}

fn room_whose_wall_reads_an_array_that_flashes_between_frames() -> Value {
    let mut room = room_where_a_channel_moves(("items/stray/at/pos/0", [30.0, 50.0]));
    for (key, t) in [("from", "0.05s"), ("to", "0.15s")] {
        room["channels"]["moves"]["keys"][key]["t"] = json!(t);
    }
    add(&mut room, "stray", box_out_of_sight());
    let steps = json!({"i": {"op": "const@1", "args": {"value": 0, "type": "u32"}},
                       "h": {"op": "read@1", "args": {"buf": "heat", "i": "i"}},
                       "base": {"op": "compose@1", "args": {"x": "h", "y": "h", "z": "h"}}});
    let heat = json!({"kind": "gpu.material@1", "params": {
        "kind": "material", "origin": "composed", "about": "Grey by the heat.",
        "inputs": {"heat": {"type": "f32", "from": {"array": {"source": "game.heat", "as": "f32", "count": 2}}, "default": 0}},
        "steps": steps, "outputs": {"base_color": "base"}, "cost": {"ns_per_px": 2}}});
    add(&mut room, "heat", heat);
    room["items"]["plaster"]["params"]["op"] = json!("heat");
    let step =
        |at: usize, v: f64| json!({"step": at, "changed": [[0, 2]], "values": [[0, [v, v]]]});
    room["arrays"] = json!({"game.heat": {"type": "f64", "count": 2, "every": STEP, "linear": false,
                                          "steps": [step(0, 0.2), step(4, 0.9), step(5, 0.2)]}});
    without_rays(room)
}

fn room_a_camera_flies_through_beside_a_sunlit_painted_wall() -> Value {
    let mut room = room_where_a_channel_moves(("items/cam/params/position/0", [0.0, 1.0]));
    room["items"]["cam"]["params"] = json!({"projection": "perspective", "position": [0, -2, 5], "target": [0, 0, 0.5], "fov": 40, "near": 0.05, "far": 50});
    let sun = json!({"kind": "light.sun@1", "params": {"illuminance": 60000, "shadow": true}, "at": {"rot": [-35, 20, 0]}});
    let sign = json!({"kind": "mark.box@1", "at": {"pos": [0.9, 0.3, 0.6]}, "params": {"size": [0.1, 1, 1.2], "paint": {"fill": {"role": "accent"}}}});
    add(&mut room, "sun", sun);
    add(&mut room, "sign", sign);
    room
}

fn room_a_camera_comes_to_from_beyond_its_lamps_range() -> Value {
    let mut room = room_where_a_channel_moves(("items/cam/params/position/0", [40.0, 0.0]));
    room["items"]["lamp"]["params"]["range"] = json!(6);
    room["channels"]["aims"] = room["channels"]["moves"].clone();
    room["channels"]["aims"]["target"] = json!("items/cam/params/target/0");
    room
}

#[test]
fn bounce_light_follows_whatever_changes_it_and_a_played_frame_equals_it_alone() {
    let dir = folder("played");
    let mut films: Vec<(&str, Value, [bool; LAST + 1])> = (MOVES.iter())
        .map(|&moves| {
            let room = room_where_a_channel_moves(moves);
            (moves.0, room, [true, false, true, true, false])
        })
        .collect();
    films.push((
        "a filter that turns",
        room_whose_still_lamp_has_a_filter_that_turns(),
        [true; LAST + 1],
    ));
    films.push((
        "a camera that comes to the lamp",
        room_a_camera_comes_to_from_beyond_its_lamps_range(),
        [true, false, false, true, false],
    ));
    films.push((
        "a camera that flies past a sunlit painted wall",
        room_a_camera_flies_through_beside_a_sunlit_painted_wall(),
        [true, false, true, true, false],
    ));
    let stale: Vec<String> = films
        .into_iter()
        .filter_map(|(what, room, traces)| {
            let played = frames(&dir, &room, "export", json!({}), [0, LAST + 1]);
            let alone = frames(&dir, &room, "export", json!({}), [LAST, 1]);
            let same = played[LAST]["linear"] == alone[0]["linear"];
            let traced = traced(&played);
            (!same || traced != traces).then(|| {
                format!(
                    "{what}: traced {traced:?}, light {:.4} played and {:.4} alone",
                    light(&dir, &played[LAST]),
                    light(&dir, &alone[0])
                )
            })
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(stale.is_empty(), "{stale:#?}");
}

#[test]
fn a_frame_blurred_by_what_moves_out_of_sight_is_the_frame_without_blur() {
    let dir = folder("blurred");
    let samples = json!({"samples": {"live": 2, "export": 2}});
    let blurs = [
        json!({"shutter_angle": 90, "samples": 2, "adaptive": false}),
        json!({"shutter_angle": 90, "method": "velocity"}),
    ];
    let mut lost = Vec::new();
    for (what, mut room, asked) in rooms_where_only_a_thing_out_of_sight_moves() {
        if !room["light_policy"].is_null() {
            room["light_policy"]["soft"] = json!({"method": "pcf"});
        }
        for class in ["live", "export"] {
            let draw = |look: &Value| {
                let frames = drawn(&dir, &room, &asked, class, look.clone(), [2, 1]);
                frames.last().expect("a frame").clone()
            };
            let plain = draw(&samples);
            for blur in &blurs {
                let blurred = draw(&with(samples.clone(), &json!({"motion_blur": blur})));
                if plain["linear"] != blurred["linear"] {
                    let [a, b] = [&plain, &blurred].map(|f| blocks(&dir, f));
                    let change = largest_change(&a, &b);
                    lost.push(format!("{what}, {class}, {blur}: {change:.4}"));
                }
            }
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(lost.is_empty(), "{lost:#?}");
}

fn path_traced() -> Value {
    json!({"export": {"frames": "path_traced", "path": {"samples": 64}, "match": {"iou": 0, "exposure": 100}}})
}

fn room_where_a_card_flies_past() -> Value {
    let mut room = room_where_a_channel_moves(("items/card/at/pos/0", [-1.0, 1.0]));
    let card = json!({"kind": "mark.box@1", "at": {"pos": [-1, 0, 0.8]}, "params": {"size": [1, 1, 0.1]}, "material": "plaster"});
    add(&mut room, "card", card);
    without_rays(room)
}

#[test]
fn what_a_look_leaves_out_of_its_blur_is_drawn_where_the_frame_has_it() {
    let dir = folder("left-out");
    let room = room_where_a_card_flies_past();
    let samples = json!({"samples": {"export": 2}});
    let by_samples = json!({"shutter_angle": 360, "samples": 2});
    let by_velocity = json!({"shutter_angle": 360, "method": "velocity"});
    let ways = [
        ("samples", json!({}), &by_samples),
        ("velocity", json!({}), &by_velocity),
        ("a path-traced final", path_traced(), &by_samples),
    ];
    let mut wrong = Vec::new();
    for (what, asked, blur) in ways {
        let without_the_card = with(blur.clone(), &json!({"exclude": ["card"]}));
        let looks = [
            samples.clone(),
            with(samples.clone(), &json!({"motion_blur": blur})),
            with(samples.clone(), &json!({"motion_blur": without_the_card})),
        ];
        let [sharp, blurred, left_out] = looks.map(|look| {
            let frames = drawn(&dir, &room, &asked, "export", look, [2, 1]);
            blocks(&dir, &frames[0])
        });
        let changes = [&blurred, &left_out].map(|other| largest_change(&sharp, other));
        if changes[0] < 0.1 || changes[1] > 0.05 {
            wrong.push(format!(
                "{what}: blur changes the frame by {:.3}, and by {:.3} without the card",
                changes[0], changes[1]
            ));
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(wrong.is_empty(), "{wrong:#?}");
}

fn pool_where_only_a_thing_out_of_sight_moves() -> Value {
    let stray = ("items/stray/at/pos/0", [30.0, 530.0]);
    let mut room = without_rays(room_where_a_channel_moves(stray));
    let wet = json!({"kind": "material@1", "params": {"water": {"waves": [], "ripples": {"strength": 0}}}});
    let pool = json!({"kind": "plate@1", "at": {"pos": [0, -0.6, 1]}, "params": {"grid": [4, 4], "size": [3, 1.6]}, "material": "wet"});
    for (id, item) in [("stray", box_out_of_sight()), ("wet", wet), ("pool", pool)] {
        add(&mut room, id, item);
    }
    room["items"]["cam"]["params"] = json!({"projection": "perspective", "position": [0, 0.5, 4], "target": [0, -0.5, 0.8], "fov": 45, "near": 0.05, "far": 50});
    room
}

#[test]
fn a_blurred_or_windowed_frame_gives_back_every_picture_it_was_asked_for() {
    let dir = folder("asked");
    let pool = pool_where_only_a_thing_out_of_sight_moves();
    let pictures = [
        "ids",
        "depth",
        "normal",
        "reflection",
        "reflection_hit",
        "foam",
    ];
    let asked = json!({"targets": pictures});
    let samples = json!({"samples": {"export": 2}, "vary": ["time"]});
    let blur = json!({"motion_blur": {"shutter_angle": 360, "samples": 2}});
    let window = json!({"history": {"mode": "antialias", "window": 2}});
    let ways = [
        ("export", samples.clone()),
        ("export", with(samples, &blur)),
        ("live", window),
    ];
    let [sharp, blurred, windowed] =
        ways.map(|(class, look)| drawn(&dir, &pool, &asked, class, look, [2, 1]).remove(0));
    let of_the_water = ["normal", "reflection"].map(|p| {
        let name = sharp[p].as_str().expect("the sharp frame's picture");
        std::fs::read(dir.join(format!("{name}.f32"))).expect("its file")
    });
    let _ = std::fs::remove_dir_all(&dir);
    assert!((of_the_water.iter()).all(|bytes| bytes.iter().any(|b| *b != 0)));
    let lost = [&sharp, &blurred, &windowed].map(|frame| {
        let lost = pictures.into_iter().filter(|p| !frame[*p].is_string());
        lost.collect::<Vec<_>>()
    });
    assert!(
        lost.iter().all(Vec::is_empty),
        "lost sharp, blurred and through a window: {lost:?}"
    );
    let changed = pictures.into_iter().filter(|p| sharp[*p] != blurred[*p]);
    let changed: Vec<&str> = changed.collect();
    assert!(changed.is_empty(), "blur changes {changed:?}");
}

type Lit = fn(Value) -> Value;

fn with_traced_shadows(mut room: Value) -> Value {
    room["light_policy"]["effects"] = json!(["shadows", "gi"]);
    room
}

#[test]
fn a_ball_that_has_just_begun_to_turn_into_its_box_is_traced_as_the_ball_alone() {
    let dir = folder("half-way");
    let cam = json!({"projection": "perspective", "position": [0, 0, 3.2], "target": [0, 0, 0], "fov": 68, "near": 0.05, "far": 50});
    let px = BEAD * SIZE[0] as f64 / 2.0 / 34f64.to_radians().tan() / (3.2 - 0.4);
    let begun = json!({"bands": [{"below_px": px / 1.099, "show": "box"}], "margin": 0.1});
    let ways: [(&str, Value, Lit); 2] = [
        ("a room with traced shadows", json!({}), with_traced_shadows),
        ("a path-traced final", path_traced(), without_rays),
    ];
    let mut wrong = Vec::new();
    for (what, asked, lit) in ways {
        let [alone, turning] = [Value::Null, begun.clone()].map(|lod| {
            let mut room = lit(room_where_a_channel_moves(LAMP));
            room["items"]["cam"]["params"] = cam.clone();
            add(&mut room, "bead", ball([-0.4, 0.4, 0.4], lod));
            let frames = drawn(&dir, &room, &asked, "export", json!({}), [LAST, 1]);
            blocks(&dir, &frames[0])
        });
        let change = largest_change(&alone, &turning);
        if change > 0.05 {
            wrong.push(format!("{what}: {change:.3} of the brightest block"));
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(wrong.is_empty(), "{wrong:#?}");
}

#[test]
fn a_path_traced_final_with_blur_draws_a_still_box_that_stands_in_for_a_ball_at_its_own_size() {
    let dir = folder("final");
    let room = without_rays(
        room_with_a_ball_and_a_failed_part_drawn_as_their_boxes_and_a_bead_half_way_to_its_own(),
    );
    let asked = with(path_traced(), &json!({"states": {"verdict:part": "fail"}}));
    let blur = json!({"motion_blur": {"shutter_angle": 180}});
    let [sharp, blurred] = [json!({}), blur].map(|look| {
        let frames = drawn(&dir, &room, &asked, "export", look, [LAST, 1]);
        blocks(&dir, &frames[0])
    });
    let _ = std::fs::remove_dir_all(&dir);
    let change = largest_change(&sharp, &blurred);
    assert!(change < 0.1, "{change:.3} of the brightest block");
}

#[test]
fn a_frame_drawn_through_a_live_window_shows_what_a_plain_frame_shows() {
    let dir = folder("windowed");
    let window = json!({"history": {"mode": "antialias", "window": 2}});
    let changes: Vec<(&str, f64)> = (rooms_where_only_a_thing_out_of_sight_moves().iter())
        .map(|(what, room, asked)| {
            let [plain, windowed] = [&json!({}), &window].map(|look| {
                let frames = drawn(&dir, room, asked, "live", look.clone(), [2, 1]);
                blocks(&dir, frames.last().expect("a frame"))
            });
            (*what, largest_change(&plain, &windowed))
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(changes.iter().all(|(_, c)| *c < 0.12), "{changes:#.3?}");
}

#[test]
fn the_part_of_a_frame_a_second_look_draws_shows_what_the_first_look_shows() {
    let dir = folder("looks");
    let zone = json!({"kind": "mark.box@1", "visible": false, "params": {"size": [2, 2, 2]}, "at": {"pos": [1, 0, 1]}, "material": "plaster"});
    let again = json!({"mask": "zone", "look": "again", "edge": "torn", "width": 4, "seed": 3});
    let one_sample = json!({"exposure": 4, "samples": {"export": 1}});
    let mut lost = Vec::new();
    for (what, mut room, asked) in rooms_that_are_still() {
        add(&mut room, "zone", zone.clone());
        let [whole, parted] = [json!([]), json!([again])].map(|regions| {
            room["shots"] =
                json!({"one": {"start": "0s", "end": "10s", "camera": "cam", "regions": regions}});
            let frames = drawn(&dir, &room, &asked, "export", one_sample.clone(), [1, 1]);
            frames.last().expect("a frame")["pixel_hash"].clone()
        });
        if whole != parted {
            lost.push(what);
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(lost.is_empty(), "{lost:?}");
}

fn samples_drawn(frames: &[Value]) -> Vec<u64> {
    (frames.iter())
        .map(|f| f["samples"]["drawn"].as_u64().expect("samples drawn"))
        .collect()
}

#[test]
fn a_live_view_of_a_still_room_adds_samples_until_it_holds_the_exports() {
    let dir = folder("rests");
    let settles = json!({"samples": {"live": 1, "export": 3, "at_rest": "settle"}, "motion_blur": {"samples": 8}});
    let mut restless = Vec::new();
    for (what, room, asked) in rooms_that_are_still() {
        let counts = samples_drawn(&drawn(
            &dir,
            &room,
            &asked,
            "live",
            settles.clone(),
            [90, 5],
        ));
        if counts != [1, 2, 3, 3, 3] {
            restless.push(format!("{what}: {counts:?}"));
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(restless.is_empty(), "{restless:#?}");
}

#[test]
fn a_still_room_under_a_video_sky_adds_samples_only_once_the_video_has_ended() {
    let dir = folder("video");
    let video = Path::new(env!("CARGO_MANIFEST_DIR")).join(SIX_FRAMES_AT_30_FPS.0);
    let mut room = without_rays(room_where_a_channel_moves(LAMP));
    room.as_object_mut().expect("a room").remove("channels");
    let shown = json!({"asset": SIX_FRAMES_AT_30_FPS.1, "frames": {"start": "0s", "in": 0, "rate": [1, 1]}});
    room["items"]["sky"]["params"] =
        json!({"ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0], "background": {"video": shown}});
    let asked = json!({"assets": {(SIX_FRAMES_AT_30_FPS.1): video}, "licenses": {(SIX_FRAMES_AT_30_FPS.1): "CC0-1.0"}});
    let settles = json!({"samples": {"live": 2, "export": 3, "at_rest": "settle"}});
    let counts = samples_drawn(&drawn(&dir, &room, &asked, "live", settles, [0, 6]));
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(counts, [1, 2, 2, 1, 2, 3]);
}

#[test]
fn a_view_that_a_hand_is_turning_draws_the_live_samples_until_the_hand_stops() {
    let dir = folder("hand");
    let mut room = without_rays(room_where_a_channel_moves(LAMP));
    room.as_object_mut().expect("a room").remove("channels");
    let turns = json!({"viewer": [{"frame": 2, "camera": {"azimuth": 5}}, {"frame": 3, "camera": {"azimuth": 10}}]});
    let settles = json!({"samples": {"live": 2, "export": 3, "at_rest": "settle"}});
    let counts = samples_drawn(&drawn(&dir, &room, &turns, "live", settles, [0, 6]));
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(counts, [1, 2, 2, 2, 1, 2]);
}

#[test]
fn a_section_that_sweeps_through_a_room_blurs_and_a_live_frame_of_it_is_the_same_reached_by_a_seek()
{
    let dir = folder("section");
    let room = room_where_a_channel_moves(MOVES[4]);
    let samples = json!({"samples": {"export": 2}});
    let blur = json!({"motion_blur": {"shutter_angle": 180, "samples": 2}});
    let [sharp, blurred] = [samples.clone(), with(samples, &blur)]
        .map(|look| frames(&dir, &room, "export", look, [2, 1])[0]["linear"].clone());
    let window = json!({"history": {"mode": "antialias", "window": 4}});
    let [played, sought] = [[0, 3], [2, 1]].map(|which| {
        let frames = frames(&dir, &room, "live", window.clone(), which);
        frames.last().expect("a frame")["linear"].clone()
    });
    let _ = std::fs::remove_dir_all(&dir);
    assert_ne!(
        sharp, blurred,
        "the section stood still while the shutter was open"
    );
    assert_eq!(
        played, sought,
        "the live frame depends on how it was reached"
    );
}

#[test]
fn a_wall_that_reads_an_array_shows_its_own_values_after_a_blurred_frame() {
    let dir = folder("arrays");
    let room = room_whose_wall_reads_an_array_that_flashes_between_frames();
    let blur =
        json!({"samples": {"export": 2}, "motion_blur": {"shutter_angle": 360, "samples": 2}});
    let played = frames(&dir, &room, "export", blur.clone(), [1, 2]);
    let alone = frames(&dir, &room, "export", blur, [2, 1]);
    let [played, alone] = [&played[1], &alone[0]].map(|f| light(&dir, f));
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(played, alone);
}
