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

fn lens_above_the_room() -> Value {
    json!({"projection": "perspective", "position": [0, 0, 3.2], "target": [0, 0, 0], "fov": 68, "near": 0.05, "far": 50})
}

fn night() -> Value {
    json!({"roles": {"accent": "#10d020", "ink": "#e0c010", "health": "#30c050", "ground": "#000000"}})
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
    frames: [usize; 2],
) -> Vec<Value> {
    let mut one = drawn_one_after_another(dir, room, asked, class, &[more], frames);
    one.remove(0)
}

fn drawn_one_after_another(
    dir: &Path,
    room: &Value,
    asked: &Value,
    class: &str,
    looks: &[Value],
    [from, count]: [usize; 2],
) -> Vec<Vec<Value>> {
    let look = json!({
        "roles": {"accent": "#ff2010", "ink": "#2040ff", "health": "#30c050", "ground": "#000000"},
        "status": {"pass": "#007429", "fail": "#bf232b", "invalid": "#8645b0", "blocked": "#a44700", "inconclusive": "#666600",
                   "running": "#0063b8", "needs_you": "#8a5900", "stale": "#326c6f", "idle": "#636464"},
        "status_treatment": {"core_min_px": 4, "glyph": {"pass": "✓", "fail": "✗", "invalid": "⊘", "blocked": "■", "inconclusive": "?", "running": "↻", "needs_you": "!", "stale": "◇", "idle": "○"}}, "min_distance": 0.1,
    });
    let doc = dir.join("doc.json");
    std::fs::write(&doc, room.to_string()).expect("the document is written");
    let verdicts = dir.join("verdicts.json");
    std::fs::write(
        &verdicts,
        json!({"hardware": "yes", "emulated": "no"}).to_string(),
    )
    .expect("the ray verdicts are written");
    let call = |more: &Value| {
        let look = with(look.clone(), more);
        let night = with(look.clone(), &night());
        let call = json!({"call": "view3d", "class": class, "doc": doc, "look": look, "looks": {"again": look, "night": night}, "size": SIZE, "fps": FPS,
                          "from": from, "frames": count, "capture": "every", "targets": ["linear", "final"], "probes": true, "receipt": true});
        with(call, asked)
    };
    let calls: Vec<Value> = looks.iter().map(call).collect();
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
        json!({"out": dir, "calls": calls})
    )
    .expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let rays = !room["light_policy"].is_null();
    let frames = |reply: &Value| {
        assert!(!rays || reply["receipt"]["light"] == "rays", "{reply}");
        (reply["frames"].as_array().cloned()).unwrap_or_else(|| panic!("a frame, not {reply}"))
    };
    (answer["replies"].as_array().expect("replies").iter())
        .map(frames)
        .collect()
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

fn in_a_shot_with_the_look(name: &str, mut room: Value) -> Value {
    room["shots"] =
        json!({"one": {"start": "0s", "end": "10s", "camera": room["camera"], "look": name}});
    room
}

fn room_with_a_screen_seen_through_a_second_view() -> Value {
    let mut room = room_lit_by_a_screen_whose_picture_changes();
    let close = json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": [1, -0.4, 2.4], "target": [1, -0.4, 0],
                                                      "view_width": 1, "near": 0.05, "far": 50}});
    let mirror = json!({"kind": "display@1", "at": {"pos": [-0.6, -0.4, 0.1]},
                        "params": {"size": [0.8, 0.5], "bezel": 0.02, "paint": {"fill": {"role": "ink"}}}});
    let view = json!({"kind": "inset@1", "params": {"face": "mirror#screen", "size": [0.6, 0.4], "px_per_unit": 200, "view": {"camera": "close"}}});
    for (id, item) in [("close", close), ("mirror", mirror), ("view", view)] {
        add(&mut room, id, item);
    }
    room
}

fn room_with_a_picture_cast_on_its_floor() -> Value {
    let mut room = room_lit_by_a_screen_whose_picture_changes();
    room["items"]["lamp"] = room_where_a_channel_moves(LAMP)["items"]["lamp"].clone();
    let page = &mut room["items"]["page"];
    page["at"] = json!({"pos": [-0.6, -0.4, 1], "rot": [90, 0, 0]});
    let params = page["params"].as_object_mut().expect("params");
    params.remove("face");
    params.insert(
        "project".into(),
        json!({"from": "axis", "onto": "floor", "fade": {"edge": 0}}),
    );
    room
}

fn room_whose_second_view_turns() -> Value {
    let mut room = room_with_a_screen_seen_through_a_second_view();
    let turns = room_where_a_channel_moves(("items/close/params/position/0", [1.0, 0.5]));
    room["channels"] = turns["channels"].clone();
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

fn room_with_a_ball_and_a_failed_part_drawn_as_their_boxes() -> Value {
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

fn held_still(mut room: Value) -> Value {
    room.as_object_mut().expect("a room").remove("channels");
    room["transport"]["span"] = json!("10s");
    room
}

fn rooms_a_live_view_rests_in() -> Vec<(&'static str, Value, Value)> {
    let turned = json!({"viewer": [{"frame": 0, "camera": {"azimuth": 20}}]});
    let rooms = [
        ("bounce light", room_where_a_channel_moves(LAMP), json!({})),
        (
            "a screen",
            without_rays(room_lit_by_a_screen_whose_picture_changes()),
            json!({}),
        ),
        (
            "a screen, also seen through a second view, in a shot with its own look",
            in_a_shot_with_the_look(
                "night",
                without_rays(room_with_a_screen_seen_through_a_second_view()),
            ),
            json!({}),
        ),
        (
            "chips",
            without_rays(room_with_bright_chips_that_hang_in_the_air()),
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
            without_rays(room_with_a_ball_and_a_failed_part_drawn_as_their_boxes()),
            json!({"states": {"verdict:part": "fail"}}),
        ),
        (
            "a view turned by hand",
            without_rays(room_where_a_channel_moves(LAMP)),
            turned,
        ),
    ];
    Vec::from(rooms.map(|(what, room, asked)| (what, held_still(room), asked)))
}

fn rooms_that_are_still() -> Vec<(&'static str, Value, Value)> {
    let sparks = held_still(without_rays(room_with_sparks_that_hang_in_the_air()));
    let mut rooms = rooms_a_live_view_rests_in();
    rooms.push(("sparks", sparks, json!({})));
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
                let same = |p: &str| plain[p] == blurred[p];
                if !same("linear") || !same("pixel_hash") {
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

#[test]
fn a_fade_between_two_looks_blurs_what_moves_in_both() {
    let dir = folder("faded");
    let mut room = room_where_a_card_flies_past();
    let brighter = |look: &Value| with(with(look.clone(), &night()), &json!({"exposure": 2}));
    let shown = |room: &Value, look: &Value| -> Vec<f64> {
        let second = json!({"looks": {"night": brighter(look)}});
        let frame = drawn(&dir, room, &second, "export", look.clone(), [2, 1]).remove(0);
        let name = frame["final"].as_str().expect("a final picture");
        let picture = image::open(dir.join(format!("{name}.png"))).expect("a PNG");
        let codes = picture.to_rgb8().into_raw();
        codes.into_iter().map(f64::from).collect()
    };
    let fade = |room: &mut Value, second: &str| {
        let shot = |start: &str, end: &str| json!({"start": start, "end": end, "camera": "cam"});
        room["shots"] = json!({"one": shot("0s", "0.2s"), "two": shot("0.2s", "1s")});
        if !second.is_empty() {
            room["shots"]["two"]["look"] = json!(second);
        }
        room["transitions"] = json!({"fade": {"from": "one", "to": "two", "kind": "cross_fade", "span": "0.2s", "ease": "linear"}});
    };
    let off = |a: &[f64], b: &[f64]| {
        (a.iter().zip(b)).fold(0.0, |most: f64, (a, b)| most.max((a - b).abs()))
    };
    let by_samples = json!({"shutter_angle": 360, "samples": 4});
    let by_velocity = json!({"shutter_angle": 360, "method": "velocity"});
    let mut wrong = Vec::new();
    for blur in [&by_samples, &by_velocity] {
        let [sharp, day] = [json!({}), json!({"motion_blur": blur})]
            .map(|more| with(json!({"exposure": 4, "samples": {"export": 4}}), &more));
        fade(&mut room, "");
        let sharp_day = shown(&room, &sharp);
        let halves = [&day, &brighter(&day)].map(|look| shown(&room, look));
        assert!(
            off(&sharp_day, &halves[0]) > 10.0,
            "the card is blurred: {blur}"
        );
        assert!(
            off(&halves[0], &halves[1]) > 10.0,
            "the looks differ: {blur}"
        );
        fade(&mut room, "night");
        let mean = halves[0].iter().zip(&halves[1]).map(|(a, b)| (a + b) / 2.0);
        let most = off(&shown(&room, &day), &mean.collect::<Vec<_>>());
        if most > 1.5 {
            wrong.push(format!("{blur}: {most} codes"));
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        wrong.is_empty(),
        "half way through a fade each pixel is half of each look's: {wrong:#?}"
    );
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
    let cam = lens_above_the_room();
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
fn a_ball_half_way_to_its_box_keeps_its_pattern_when_another_item_appears() {
    let dir = folder("pattern");
    let mut room = without_rays(room_where_a_channel_moves(LAMP));
    let half_way = json!({"bands": [{"below_px": BEAD_PX, "show": "box"}], "margin": 0.5});
    add(&mut room, "bead", ball([-0.4, 0.4, 0.4], half_way));
    let mut card = json!({"kind": "mark.box@1", "at": {"pos": [1.2, 0.4, 0.4]}, "params": {"size": [0.5, 0.4, 0.4]}, "material": "plaster"});
    card["adjust"] = json!({"opacity": 0});
    add(&mut room, "a-card", card);
    room["channels"] = json!({"shows": {"target": "items/a-card/adjust/opacity", "type": "f32", "keys": {
        "hidden": {"t": "0s", "value": 0, "interp": "hold"}, "shown": {"t": "0.2s", "value": 1, "interp": "hold"}}}});
    let film = frames(&dir, &room, "export", json!({}), [0, LAST + 1]);
    let unlike: Vec<usize> = (0..=LAST)
        .filter(|&k| {
            film[k]["final"] != frames(&dir, &room, "export", json!({}), [k, 1])[0]["final"]
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        unlike.is_empty(),
        "frames {unlike:?} of the film are not the frame drawn alone"
    );
}

#[test]
fn two_cards_on_one_spot_keep_their_order_however_many_small_ones_lie_there() {
    let dir = folder("cards");
    let [few, many] = [1, 4200].map(|small| {
        let mut room = without_rays(room_where_a_channel_moves(LAMP));
        let card = |size: [f64; 2], material: &str| json!({"kind": "mark.box@1", "at": {"pos": [0, 0, 0.5]}, "params": {"size": [size[0], size[1], 0.02]}, "material": material});
        for k in 0..small {
            add(&mut room, &format!("a{k:04}"), card([0.2, 0.2], "plaster"));
        }
        for (id, color) in [("first", [1, 0, 0]), ("second", [0, 0, 1])] {
            let paint = json!({"kind": "material@1", "params": {"base_color": [color[0], color[1], color[2], 1], "unlit": true}});
            add(&mut room, &format!("paint-{id}"), paint);
            add(&mut room, id, card([2.4, 1.0], &format!("paint-{id}")));
        }
        frames(&dir, &room, "export", json!({}), [0, 1])[0]["final"].clone()
    });
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(few, many, "the picture with one small card and with 4,200");
}

#[test]
fn a_path_traced_final_with_blur_draws_a_still_box_that_stands_in_for_a_ball_at_its_own_size() {
    let dir = folder("final");
    let room = without_rays(room_with_a_ball_and_a_failed_part_drawn_as_their_boxes());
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
fn a_part_that_failed_is_outlined_in_a_plain_frame_a_blurred_one_and_a_live_window() {
    let dir = folder("outlined");
    let asked = json!({"states": {"verdict:part": "fail"}});
    let looks = [
        json!({}),
        json!({"motion_blur": {"shutter_angle": 90, "samples": 2, "adaptive": false}}),
        json!({"history": {"mode": "antialias", "window": 2}}),
    ];
    let [part, ball] = ["part", "ball"].map(|failed| {
        let mut room = without_rays(room_with_a_ball_and_a_failed_part_drawn_as_their_boxes());
        room["status_bindings"]["checked"]["target"] =
            json!(format!("items/{failed}/params/paint/stroke"));
        drawn_one_after_another(&dir, &room, &asked, "live", &looks, [2, 1])
    });
    let _ = std::fs::remove_dir_all(&dir);
    let lost: Vec<&Value> = (looks.iter().zip(part.iter().zip(&ball)))
        .filter(|(_, (a, b))| a[0]["pixel_hash"] == b[0]["pixel_hash"])
        .map(|(look, _)| look)
        .collect();
    assert!(lost.is_empty(), "{lost:?}");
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

#[test]
fn a_screen_shows_the_colors_of_the_look_that_draws_it() {
    let dir = folder("colors");
    let all = json!({"kind": "mark.box@1", "visible": false, "params": {"size": [9, 9, 4]}, "at": {"pos": [0, 0, 1]}, "material": "plaster"});
    let part = json!({"mask": "all", "look": "night", "edge": "straight", "width": 1, "seed": 3});
    let mut room = room_lit_by_a_screen_whose_picture_changes();
    room["items"]["cam"]["params"] = lens_above_the_room();
    add(&mut room, "all", all);
    let store = add_axes_with_a_drawn_title(&mut room, &dir);
    let mut shown = |own: &[Value], shot: Value| {
        let shot = with(json!({"start": "0s", "end": "10s", "camera": "cam"}), &shot);
        room["shots"] = json!({"one": shot});
        let looks: Vec<Value> = (own.iter())
            .map(|own| with(json!({"exposure": 4, "samples": {"export": 1}}), own))
            .collect();
        let drawn = drawn_one_after_another(&dir, &room, &store, "export", &looks, [1, 1]);
        let hashes = drawn.iter().map(|frames| frames[0]["pixel_hash"].clone());
        hashes.collect::<Vec<_>>()
    };
    let by_day = shown(&[json!({})], json!({})).remove(0);
    let by_night = shown(&[night()], json!({})).remove(0);
    let in_a_shot = shown(&[json!({})], json!({"look": "night"}));
    let in_a_part = shown(&[json!({})], json!({"regions": [part]}));
    let day_then_night = shown(&[json!({}), night()], json!({}));
    let _ = std::fs::remove_dir_all(&dir);
    assert_ne!(by_day, by_night);
    assert_eq!(
        [&in_a_shot[..], &in_a_part, &day_then_night].concat(),
        [&by_night, &by_night, &by_day, &by_night].map(Value::clone)
    );
}

fn add_axes_with_a_drawn_title(room: &mut Value, dir: &Path) -> Value {
    let title = br##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100"><path d="M 10 10 L 190 10 L 190 90 L 10 90 Z" fill="#000000"/></svg>"##;
    let sha = "b0215c395adfb98a93a6c36b4dc0b0f09f39319a2e5825d4f8403c1edf03fb6d";
    let shelf = dir.join(&sha[..2]);
    std::fs::create_dir_all(&shelf).expect("the store's folder");
    std::fs::write(shelf.join(&sha[2..]), title).expect("the title is stored");
    let scale = |range: &str| json!({"kind": "scale@1", "params": {"type": "linear", "domain": [0, 1], "range": range, "nice": false}});
    let drawn = json!({"kind": "vector@1", "params": {"src": sha, "size": [200, 100], "colors": {"#000000": "ink"}, "alt": "a title"}});
    let axes = json!({"kind": "axes3d@1", "at": {"pos": [-1.2, -0.6, 0.3]}, "params": {
        "x": "xs", "y": "ys", "z": "zs", "lengths": [1, 0.5, 0.5], "up": "z", "ticks": {"size": 0.05}, "titles": {"x": "drawn"}}});
    let items = [
        ("xs", scale("x")),
        ("ys", scale("y")),
        ("zs", scale("z")),
        ("drawn", drawn),
        ("axes", axes),
    ];
    for (id, item) in items {
        add(room, id, item);
    }
    room["requires"]["modules"]["vector"] = json!("^1");
    json!({"store": dir})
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
    for (what, room, asked) in rooms_a_live_view_rests_in() {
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

fn room_in_fog(more: Value) -> Value {
    let mut room = room_where_a_channel_moves(("items/haze/params/density", [0.1, 2.0]));
    room["budget"] = json!({"class": "showpiece"});
    room["items"]["cam"]["params"] = lens_above_the_room();
    room["items"]["sky"]["params"]["froxels"] =
        json!({"cells": [16, 8], "slices": 16, "range": 10});
    let fog = json!({"kind": "fog", "size": [4, 2, 2], "density": 0.5});
    let haze = json!({"kind": "volume@1", "at": {"pos": [0, 0, 1]}, "params": with(fog, &more)});
    add(&mut room, "haze", haze);
    room
}

fn room_through_a_lens_that_moves(moves: (&str, [f64; 2])) -> Value {
    let mut room = room_where_a_channel_moves(moves);
    let wide_open = json!({"aperture": {"f_stop": 0.5}, "exposure": 8});
    room["items"]["cam"]["params"] = with(lens_above_the_room(), &wide_open);
    let blur = json!({"kind": "effect@1", "params": {"kind": "dof", "dof": {
        "focus": 1, "coc": "physical", "taps": 64, "rotate": "pixel_hash", "far_over_near": "refuse"}}});
    add(&mut room, "lens", blur);
    room
}

#[test]
fn a_live_view_draws_the_live_samples_only_while_something_it_shows_changes() {
    let dir = folder("changes");
    let settles = json!({"samples": {"live": 1, "export": 3, "at_rest": "settle"}});
    let mut waves = held_still(pool_where_only_a_thing_out_of_sight_moves());
    waves["items"]["wet"]["params"]["water"] = json!({});
    let mut sparks = held_still(room_with_sparks_that_hang_in_the_air());
    sparks["items"]["chips"]["params"]["motion"]["ballistic"]["velocity"] = json!([0.3, 0, 0]);
    let hangs = json!({"noise": {"scale": 0.5, "amount": 1}});
    let drifts = json!({"noise": {"scale": 0.5, "amount": 1, "drift": 2}});
    let [for_two_frames, always, never]: [[u64; 7]; 3] =
        [[1, 2, 1, 1, 1, 2, 3], [1; 7], [1, 2, 3, 3, 3, 3, 3]];
    let rooms = [
        (
            "a cast picture",
            room_with_a_picture_cast_on_its_floor(),
            for_two_frames,
        ),
        (
            "a second view",
            room_whose_second_view_turns(),
            for_two_frames,
        ),
        ("fog that thickens", room_in_fog(json!({})), for_two_frames),
        (
            "a lens that pulls its focus",
            room_through_a_lens_that_moves(("items/lens/params/dof/focus", [1.0, 3.0])),
            for_two_frames,
        ),
        (
            "a lens that lets in less light",
            room_through_a_lens_that_moves(("items/cam/params/exposure", [8.0, 12.0])),
            for_two_frames,
        ),
        ("waves", waves, always),
        ("sparks that fly", sparks, always),
        ("fog that drifts", held_still(room_in_fog(drifts)), always),
        (
            "fog that hangs still",
            held_still(room_in_fog(hangs)),
            never,
        ),
    ];
    let mut wrong = Vec::new();
    for (what, room, expected) in rooms {
        let room = without_rays(room);
        let frames = drawn(&dir, &room, &json!({}), "live", settles.clone(), [0, 7]);
        let counts = samples_drawn(&frames);
        if counts != expected {
            wrong.push(format!("{what}: {counts:?}, not {expected:?}"));
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(wrong.is_empty(), "{wrong:#?}");
}

#[test]
fn a_kept_final_is_drawn_again_when_anything_it_shows_changes() {
    let dir = folder("kept");
    let mut room = without_rays(room_where_a_channel_moves(LAMP));
    let sign = json!({"kind": "mark.box@1", "at": {"pos": [0.6, 0, 0.3]}, "params": {"size": [1.4, 1, 0.1], "paint": {"fill": {"role": "accent"}}}});
    add(&mut room, "sign", sign);
    room["items"]["sign"]["layer"] = json!("signs");
    room["layers"]["signs"] = json!({"writer": "agent:b", "title": "Signs", "order": "a1"});
    room["collections"] = json!({"signs": {"members": ["sign"]}});
    room["motif_slots"] = json!({"wander": "signs"});
    let room = in_a_shot_with_the_look("own", room);
    let day = json!({"roles": {"accent": "#ff2010", "ink": "#2040ff", "health": "#30c050", "ground": "#000000"},
                     "motifs": {"wander": {"motion": "drift", "amount": 0.8, "hz": 1}}});
    let by_day = with(path_traced(), &json!({"looks": {"own": day}}));
    let kept = json!({"store": dir});
    let final_with = |change: &Value, store: &Value| {
        let asked = with(with(by_day.clone(), change), store);
        drawn(&dir, &room, &asked, "export", json!({}), [LAST, 1])[0]["linear"].clone()
    };
    let moved =
        json!({"op": "set", "id": "sign", "path": "items/sign/at/pos", "value": [-0.6, 0, 0.3]});
    let changes = [
        ("a look its shot names", json!({"looks": {"own": night()}})),
        ("a hidden layer", json!({"hidden": ["signs"]})),
        (
            "a patch",
            json!({"patches": [{"frame": 0, "writer": "agent:b", "ops": [moved]}]}),
        ),
        ("motion held still", json!({"reduced_motion": true})),
    ];
    let first = final_with(&json!({}), &kept);
    let mut stale = Vec::new();
    for (what, change) in changes {
        let [again, never_kept] = [&kept, &json!({})].map(|store| final_with(&change, store));
        if again == first || again != never_kept {
            stale.push(what);
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    assert!(stale.is_empty(), "{stale:?}");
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
