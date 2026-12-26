#![cfg(target_os = "macos")]
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

use deep_canvas::{base64, canon::sha256_hex};
use serde_json::{json, Value};

const CAR: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/car.glb");
const STEPS: usize = 90;
const WHERE_THE_CAR_IS_SHA: &str =
    "11636cbb6cbd4aa52ea3a565560508a474973a264f772db5a5f15bd6460c69bd";
const WHERE_THE_CAR_IS: &str = "AGFzbQEAAAABBQFgAX4AAwMCAAAFBAEBAgIGGQR/AEEAC38AQYAIC38AQYAQC38AQYCABAsHRgcGbWVtb3J5AgAIcmVhZHNfYXQDAAhmaXJlc19hdAMBCXdyaXRlc19hdAMCCWFzc2V0c19hdAMDBGluaXQAAARzdGVwAAEKKQICAAskAEGACEEBNgIAQYQIRAAAAAAAQJ9AOQMAQYAQQRArAwA5AwAL";

struct Gate {
    ahead: f64,
    follows: bool,
}

fn a_car_and_a_gate_its_own_place_moves(car_x: f64, gate: &Gate) -> Value {
    let body = |kind: &str, shape: &str, pos: [f64; 3]| json!({"kind": kind, "shapes": [{"shape": shape, "contact_material": "m"}], "pose": {"pos": pos}});
    let wheel = |x: f64, z: f64, steers: bool| {
        json!({"at": [x, -0.2, z], "radius": 0.3, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 4.0},
            "grip": 1.0, "steers": steers, "drives": !steers})
    };
    let mut kart = body("vehicle", "chassis", [car_x, 0.8, 20.0]);
    kart["mass"] = json!(400.0);
    kart["vehicle"] = json!({"steer_max": 30.0, "wheels": {
        "fl": wheel(0.7, 1.2, true), "fr": wheel(-0.7, 1.2, true),
        "rl": wheel(0.7, -1.2, false), "rr": wheel(-0.7, -1.2, false)}});
    let mut bar = body("kinematic", "bar", [car_x, 0.8, 100.0]);
    if gate.follows {
        bar["follow"] = json!("items/pacer/at/pos");
    }
    json!({
        "format": 1, "profile": "scene", "size": [640, 360], "seed": 1,
        "transport": {"frame_rate": [60, 1], "span": "1.5s"},
        "items": {
            "rivals": {"kind": "logic@1", "params": {
                "program": WHERE_THE_CAR_IS_SHA, "step_rate": 60, "reads": ["track.kart.pos"],
                "fires": {"track": ["drive"]}, "writes": {"along": {"type": "f64"}},
                "race": {"line": "line", "width": 8, "cars": [
                    {"body": "kart", "skill": 0.8, "drive_max": 2000, "brake_max": 4000}]}}},
            "line": {"kind": "curve@1", "params": {"mode": "linear", "closed": false, "points": [
                [0, 0, 10], [0, 0, 60], [0, 0, 110]]}},
            "pacer": {"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [car_x, 0.8, 100]}},
        },
        "drivers": {"paces": {"target": "items/pacer/at/pos/2", "expr": format!("20 + (a - 20) * 0.5 + {}", gate.ahead),
            "vars": {"a": "rivals.along"}}},
        "worlds": {"track": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "gravity": [0, -9.81, 0],
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"density": 500, "friction": 0.5, "restitution": 0}},
            "shapes": {"chassis": {"kind": "box", "half": [0.8, 0.3, 1.5]}, "bar": {"kind": "box", "half": [2, 0.5, 0.1]},
                "slab": {"kind": "box", "half": [200, 0.5, 200]}},
            "bodies": {"ground": body("static", "slab", [0.0, -0.5, 0.0]), "kart": kart, "bar": bar},
            "inputs": {"drive": {"kind": "drive", "targets": ["kart"], "on": {"logic": "rivals"}}},
            "outputs": {"place": {"from": "kart", "read": "pos"}},
        }},
    })
}

fn played(document: &Value) -> Value {
    let test = std::thread::current().name().unwrap().to_owned();
    let out = std::env::temp_dir().join(format!("deep-drive-{}-{test}", std::process::id()));
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
        .arg("--out")
        .arg(&out)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-drive starts");
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut read = || {
        let mut line = String::new();
        stdout.read_line(&mut line).unwrap();
        serde_json::from_str::<Value>(&line).unwrap()
    };
    assert_eq!(read()["ready"], true);
    let call = json!({"call": "play", "document": document,
        "seed": 1, "span": {"steps": STEPS}, "values": ["rivals.along"],
        "assets": {WHERE_THE_CAR_IS_SHA: WHERE_THE_CAR_IS, sha256_hex(CAR): base64::encode(CAR)}});
    writeln!(stdin, "{call}").unwrap();
    let reply = read();
    let _ = child.kill();
    let _ = child.wait();
    let _ = std::fs::remove_dir_all(&out);
    assert_eq!(reply["ok"], true, "the play is refused: {reply}");
    reply
}

fn places_read(reply: &Value) -> Vec<f64> {
    let steps = reply["values"]["rivals.along"].as_array().unwrap();
    assert_eq!(steps.len(), STEPS);
    steps.iter().map(|v| v[0].as_f64().unwrap()).collect()
}

#[test]
fn a_played_car_is_held_back_by_the_gate_its_own_place_moves() {
    let [held, free] = [true, false].map(|follows| {
        let ahead = 1.8;
        let gate = Gate { ahead, follows };
        places_read(&played(&a_car_and_a_gate_its_own_place_moves(0.0, &gate)))[STEPS - 1]
    });
    assert!(
        free > 21.0,
        "the car drives on when nothing holds it: {free} m"
    );
    assert!(
        free - held > 0.2,
        "{held} m behind the gate, {free} m without it"
    );
}

#[test]
fn a_race_beside_a_gate_it_never_meets_is_played_and_judged_as_without_one() {
    let [beside, alone] = [true, false].map(|follows| {
        let ahead = 40.0;
        let gate = Gate { ahead, follows };
        played(&a_car_and_a_gate_its_own_place_moves(3.3, &gate))
    });
    assert!(
        !alone["race"][0]["off"].is_null(),
        "the car starts off the line's width: {}",
        alone["race"]
    );
    for told in ["race", "tracks"] {
        assert_eq!(beside[told], alone[told], "{told}");
    }
    let [beside, alone] = [&beside, &alone].map(places_read);
    for k in 1..STEPS {
        assert!(
            alone[k - 1] <= beside[k] && beside[k] <= alone[k],
            "step {k} reads the car within the step before it: {} m, between {} and {}",
            beside[k],
            alone[k - 1],
            alone[k]
        );
    }
}

#[test]
fn a_raced_car_shaped_by_a_stored_mesh_is_played_and_judged_as_one_shaped_by_a_box() {
    let ahead = 40.0;
    for follows in [true, false] {
        let shaped = |chassis: Value, lift: f64| {
            let mut document = a_car_and_a_gate_its_own_place_moves(3.9, &Gate { ahead, follows });
            let world = &mut document["worlds"]["track"];
            world["shapes"]["chassis"] = chassis;
            world["bodies"]["kart"]["shapes"][0]["offset"] = json!({"pos": [0, lift, 0]});
            played(&document)
        };
        let plain = shaped(json!({"kind": "box", "half": [0.2, 0.25, 0.8]}), 0.45);
        let body = json!({"asset": sha256_hex(CAR), "part": ["body"]});
        let stored = shaped(json!({"kind": "convex", "from": body}), 0.0);
        let most = |reply: &Value| reply["race"][0]["off"]["most"].as_f64();
        for reply in [&plain, &stored] {
            let half_the_track_less_half_the_car =
                most(reply).expect("the car starts off the track");
            assert!((half_the_track_less_half_the_car - 3.8).abs() < 1e-6);
        }
        assert_eq!(
            stored["race"][0]["off"]["step"],
            plain["race"][0]["off"]["step"]
        );
        let [stored, plain] = [&stored, &plain].map(|r| places_read(r)[STEPS - 1]);
        assert!(plain > 21.0, "the car drives on: {plain} m");
        assert!(
            (stored - plain).abs() < 1e-3,
            "{stored} m as the stored mesh, {plain} m as a box"
        );
    }
}
