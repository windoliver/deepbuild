use deep_canvas::canon::sha256_hex;
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::{ragdoll, source};
use serde_json::{json, Value};

const SKIN: &[u8] = include_bytes!("../../../packages/jobs/import/fixtures/scene/arm.glb");
const STEP_RATE: u32 = 120;
const FLICKS_PER_STEP: i64 = 705_600_000 / STEP_RATE as i64;
const CENTRE_OVER_FEET: f64 = 0.91;
const CENTRE_OVER_SKIN: f64 = CENTRE_OVER_FEET - 0.15;
const PERSON_Z: f64 = 7.0;
const CAR_SPEED: f64 = 10.0;
const FRONT: f64 = 1.5;
const REACH: f64 = 0.3;
const WHEEL: f64 = 0.3;
const STEPS: u64 = 90;

struct Street {
    person_x: f64,
    walks: f64,
    knock: Value,
    skin_on_body: bool,
    bone_mode: &'static str,
    tip: Option<Value>,
    car_z: f64,
    car_speed: f64,
    leaves_at: Option<u64>,
}

impl Default for Street {
    fn default() -> Street {
        Street {
            person_x: 0.0,
            walks: 0.0,
            knock: json!({"ragdoll": "doll"}),
            skin_on_body: false,
            bone_mode: "free",
            tip: None,
            car_z: 0.0,
            car_speed: CAR_SPEED,
            leaves_at: None,
        }
    }
}

impl Street {
    fn scene(&self) -> Value {
        let sha = sha256_hex(SKIN);
        let wheel = |x: f64, z: f64| {
            json!({"at": [x, -0.15, z], "radius": WHEEL,
                   "suspension": {"rest": 0.3, "travel": 0.2, "hz": 2}, "drives": z < 0.0, "steers": z > 0.0})
        };
        let bone = |mass: f64| json!({"radius": 0.1, "mass": mass, "swing": [40, 40], "twist": [-20, 20], "mode": self.bone_mode});
        let tip = self.tip.clone().unwrap_or_else(|| bone(20.0));
        let shape =
            |s: &str, m: &str, at: Value| json!([{"shape": s, "contact_material": m, "offset": {"pos": at}}]);
        let mut outputs = json!({"wheel": {"from": "car#rr", "read": "pose"}});
        if self.skin_on_body {
            outputs["stand"] = json!({"from": "person", "read": "pose", "to": "items/figure/at"});
        }
        let figure = [self.person_x, CENTRE_OVER_FEET, PERSON_Z];
        let doc = json!({
            "format": 1, "profile": "scene", "size": [640, 360],
            "transport": {"frame_rate": [STEP_RATE, 1], "span": "1s"},
            "items": {
                "figure": {"kind": "group@1", "at": {"pos": figure}},
                "skin": {"kind": "mesh.asset@1", "parent": "figure", "at": {"pos": [0, -CENTRE_OVER_SKIN, 0]},
                         "params": {"sha256": sha, "node": {"scene": 0}}}
            },
            "worlds": {"street": {
                "kind": "physics.world@1", "dimensions": 3, "step_rate": STEP_RATE, "substeps": 4,
                "gravity": [0, -9.81, 0], "mode": "dynamic",
                "capacity": {"bodies": 8, "shapes": 8, "joints": 4, "contacts": 128, "particles": 0},
                "backend": {"name": "rapier3d", "version": "=0.36.1"},
                "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
                "shapes": {
                    "ground": {"kind": "box", "half": [50, 0.5, 50]},
                    "hull": {"kind": "box", "half": [0.8, 0.45, 1.5]},
                    "capsule": {"kind": "capsule", "radius": 0.3, "half_height": 0.6}
                },
                "bodies": {
                    "ground": {"kind": "static", "shapes": shape("ground", "m", json!([0, 0, 0])), "pose": {"pos": [0, -0.5, 0]}},
                    "car": {"kind": "vehicle", "shapes": shape("hull", "m", json!([0, 0.3, 0])), "mass": 1000,
                            "pose": {"pos": [0, 0.69, self.car_z]}, "velocity": {"linear": [0, 0, self.car_speed]},
                            "vehicle": {"wheels": {"fl": wheel(0.8, 1.25), "fr": wheel(-0.8, 1.25),
                                                   "rl": wheel(0.8, -1.25), "rr": wheel(-0.8, -1.25)}}},
                    "person": {"kind": "character", "shapes": shape("capsule", "m", json!([0, 0, 0])),
                               "pose": {"pos": figure}, "character": {"knock": self.knock}}
                },
                "ragdolls": {"doll": {"skin": "skin", "map": {"root": bone(60.0), "tip": tip}}},
                "inputs": {"walk": {"kind": "move", "targets": ["person"]}, "off": {"kind": "deactivate", "targets": ["person"]}},
                "outputs": outputs
            }}
        });
        let read = |s: &str| (s == sha).then(|| SKIN.to_vec());
        source::sourced(&doc, &read).into_owned()
    }

    fn call(&self, call: &str) -> Value {
        let walk = json!({"step": 0, "kind": "move", "target": "person", "data": {"velocity": [self.walks, 0, 0]}});
        let leaves = |step: u64| json!({"step": step, "kind": "deactivate", "target": "person"});
        let track: Vec<Value> = std::iter::once(walk)
            .chain(self.leaves_at.map(leaves))
            .collect();
        let call = json!({"call": call, "scene": self.scene(), "world": "street", "steps": STEPS,
                          "track": track, "read": ["car", "person", "doll#root", "doll#tip"]});
        Run::new(None).unwrap().answer(&call).unwrap()
    }

    fn run(&self) -> Value {
        let reply = self.call("bake");
        assert_eq!(reply["ok"], json!(true), "{reply}");
        reply
    }

    fn refusal(&self) -> (String, String) {
        let issue = &self.call("check")["issues"][0];
        let word = |k: &str| issue[k].as_str().unwrap_or_default().to_string();
        (word("code"), word("path"))
    }
}

fn knocks(reply: &Value) -> Vec<&Value> {
    let rows = reply["occurrences"].as_array().unwrap().iter();
    rows.filter(|r| r["kind"] == "knocked").collect()
}

fn vector(v: &Value) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap())
}

fn apart(a: [f64; 3], b: [f64; 3]) -> f64 {
    a.iter()
        .zip(b)
        .map(|(x, y)| (x - y) * (x - y))
        .sum::<f64>()
        .sqrt()
}

fn bends(reply: &Value, axis: [f64; 3]) -> Vec<[f64; 2]> {
    let start = reply["ragdolls"]["doll"]["start"].as_u64().unwrap() as usize;
    let turn = |bone: &str, k: usize| {
        [0, 1, 2, 3].map(|i| reply["bodies"][bone][k]["rot"][i].as_f64().unwrap())
    };
    let bend = |k: usize| {
        let ([a, b, c, d], [x, y, z, w]) = (turn("doll#root", k), turn("doll#tip", k));
        let v = [
            d * x - a * w - b * z + c * y,
            d * y + a * z - b * w - c * x,
            d * z - a * y + b * x - c * w,
        ];
        let s = d * w + a * x + b * y + c * z;
        let along: f64 = (0..3).map(|i| v[i] * axis[i]).sum();
        let aside = apart(v, axis.map(|x| x * along));
        [2.0 * (along / s).atan(), 2.0 * aside.asin()].map(f64::to_degrees)
    };
    (start..=STEPS as usize).map(bend).collect()
}

#[test]
fn a_hinged_bone_folds_only_the_way_it_names_and_no_further_when_a_car_hits_it() {
    let folds = |toward: f64, mode: Value| {
        let tip = json!({"radius": 0.1, "length": 1, "mass": 20, "mode": mode,
                         "hinge": {"toward": [0, 0, toward], "min": 0, "max": 60}});
        let street = Street {
            tip: Some(tip),
            ..Street::default()
        };
        let bends = bends(&street.run(), [toward, 0.0, 0.0]);
        for (k, [fold, aside]) in bends.iter().enumerate() {
            assert!(*aside < 1.0, "it bends {aside}° aside {k} steps in");
            assert!((-3.0..63.0).contains(fold), "it folds {fold}° {k} steps in");
        }
        bends.iter().map(|[fold, _]| *fold).fold(0.0, f64::max)
    };
    let (over_the_car, away) = (folds(-1.0, json!("free")), folds(1.0, json!("free")));
    assert!(over_the_car > 20.0, "it folds {over_the_car}° over the car");
    assert!(away < over_the_car / 2.0, "it folds {away}° away from it");
    let held = folds(-1.0, json!({"driven": {"hz": 8}}));
    assert!(held < over_the_car - 5.0, "driven, it folds {held}°");
}

#[test]
fn a_person_who_has_walked_goes_limp_where_they_are_and_at_the_speed_they_walk() {
    let walks = 1.5;
    let person_x = -0.6;
    for skin_on_body in [false, true] {
        let reply = Street {
            person_x,
            walks,
            skin_on_body,
            ..Street::default()
        }
        .run();
        let rows = knocks(&reply);
        let [row] = rows[..] else {
            panic!("one knock, not {rows:?}")
        };
        assert_eq!(
            [&row["vehicle"], &row["character"]],
            [&json!("car"), &json!("person")]
        );
        let k = row["step"].as_u64().unwrap() as usize;
        let person = vector(&reply["bodies"]["person"][k]["pos"]);
        let root = &reply["bodies"]["doll#root"][k];
        let feet = vector(&root["pos"])[0] - person[0];
        assert!(person[0] > person_x + 0.5, "the person walked to {person:?}");
        let full = walks / f64::from(STEP_RATE);
        for j in 1..k {
            let [was, now] = [j - 1, j].map(|j| vector(&reply["bodies"]["person"][j]["pos"]));
            let stride = apart(was, now);
            assert!((stride - full).abs() < 0.1 * full, "step {j}: {stride} m");
        }
        assert!(feet.abs() < 0.05, "the ragdoll starts {feet} m from the person");
        let along = root["linear"][0].as_f64().unwrap();
        assert!((along - walks).abs() < 0.2, "it starts at {along} m/s");
    }
}

#[test]
fn a_skin_its_character_body_moves_is_drawn_where_its_ragdoll_is() {
    let street = Street {
        person_x: -0.6,
        walks: 1.5,
        skin_on_body: true,
        ..Street::default()
    };
    let reply = street.run();
    let arrays = ragdoll::arrays(&street.scene(), "street", FLICKS_PER_STEP, &reply);
    let start = reply["ragdolls"]["doll"]["start"].as_u64().unwrap();
    assert_eq!(json!(start), knocks(&reply)[0]["step"]);
    let last = STEPS as usize;
    let bone = &reply["ragdolls"]["doll"]["bones"]["root"][last];
    let simulated = [12, 13, 14].map(|i| bone[i].as_f64().unwrap());
    let places = &arrays["street.doll.pose_positions"];
    let names = places["ragdoll"]["bones"].as_array().unwrap();
    let root = names.iter().position(|n| n == "root").unwrap();
    let own = &places["steps"][last - start as usize];
    let mut drawn = vector(&reply["bodies"]["person"][last]["pos"]);
    drawn[1] -= CENTRE_OVER_SKIN;
    for bone in 0..=root {
        let own = vector(&own["values"][0][1][bone]);
        drawn = [0, 1, 2].map(|i| drawn[i] + own[i]);
    }
    let off = apart(drawn, simulated);
    assert!(off < 1e-3, "drawn at {drawn:?}, simulated at {simulated:?}");
}

#[test]
fn a_knock_reads_the_speed_the_car_closes_at_not_the_speed_it_drives_at() {
    let beside = 1.05;
    let closing = CAR_SPEED * (1.0f64 - ((beside - 0.8) / 0.3f64).powi(2)).sqrt();
    let at = |speed: f64| Street {
        person_x: beside,
        knock: json!({"speed": speed, "ragdoll": "doll"}),
        ..Street::default()
    };
    let read = at(closing - 0.3).run();
    let speed = knocks(&read)[0]["speed"].as_f64().unwrap();
    assert!((speed - closing).abs() < 0.2, "{speed} m/s, not {closing}");
    assert_eq!(knocks(&at(closing + 0.3).run()).len(), 0);
}

#[test]
fn a_knock_names_a_ragdoll_of_its_world_whose_bones_can_be_pushed() {
    let path = "bodies/person/character/knock/ragdoll".to_string();
    let with = |knock: Value, bone_mode| {
        Street {
            knock,
            bone_mode,
            ..Street::default()
        }
        .refusal()
    };
    let refusals = [
        with(json!({"ragdoll": "nobody"}), "free"),
        with(json!({"speed": 4}), "free"),
        with(json!({"ragdoll": "doll"}), "kinematic"),
    ];
    let codes = ["ref_unresolved", "physics.missing_field", "out_of_range"];
    assert_eq!(refusals, codes.map(|c| (c.to_string(), path.clone())));
}

#[test]
fn a_car_too_slow_to_knock_a_person_stops_at_them_and_never_moves_them() {
    let reply = Street {
        car_z: PERSON_Z - REACH - FRONT - 0.492,
        car_speed: 2.0,
        ..Street::default()
    }
    .run();
    assert_eq!(knocks(&reply).len(), 0);
    let bodies = &reply["bodies"];
    let stood = vector(&bodies["person"][0]["pos"]);
    for k in 0..=STEPS as usize {
        let now = vector(&bodies["person"][k]["pos"]);
        assert!(apart(now, stood) < 2e-3, "moved to {now:?} at step {k}");
    }
    let car = &bodies["car"][STEPS as usize];
    let front = vector(&car["pos"])[2] + FRONT;
    let gap = PERSON_Z - REACH - front;
    assert!(gap.abs() < 0.05, "the car stands {gap} m from the person");
    assert!(vector(&car["linear"])[2].abs() < 0.2, "{car}");
}

#[test]
fn a_person_switched_off_leaves_the_road_to_the_car() {
    let reply = Street {
        knock: Value::Null,
        leaves_at: Some(5),
        ..Street::default()
    }
    .run();
    let car = &reply["bodies"]["car"][STEPS as usize];
    let speed = vector(&car["linear"])[2];
    assert!(speed > 0.95 * CAR_SPEED, "the car slowed to {speed} m/s");
}

#[test]
fn a_wheel_is_drawn_rolling_the_way_its_car_drives() {
    let reply = Street::default().run();
    let samples = reply["outputs"]["series"]["wheel"].as_array().unwrap();
    let read = |k: usize| {
        let rot = |i: usize| samples[k]["rot"][i].as_f64().unwrap();
        (vector(&samples[k]["pos"])[2], 2.0 * rot(0).atan2(rot(3)))
    };
    let ((from, still), (to, turned)) = (read(0), read(1));
    let rolls = (to - from) / WHEEL;
    assert!(rolls > 0.2, "the car drove {} m", to - from);
    let off = turned - still - rolls;
    assert!(off.abs() < 0.02, "turned {turned} rad, not {rolls}");
}

#[test]
fn a_knock_comes_alike_in_a_world_whose_logic_writes_outputs_between_its_steps() {
    let call = json!({"scene": Street::default().scene(), "world": "street"});
    let played = |writes: bool| {
        let mut live = Run::new(None).unwrap().live(&call).unwrap();
        let mut knocked = Vec::new();
        for step in 0..STEPS as i64 {
            if writes {
                live.write_outputs(step * FLICKS_PER_STEP, &[]).unwrap();
            }
            let rows = live.step().unwrap().into_iter();
            knocked.extend(rows.filter(|r| r["kind"] == "knocked"));
        }
        (knocked, live.hash())
    };
    let alone = played(false);
    assert_eq!(alone.0.len(), 1, "{:?}", alone.0);
    assert_eq!(played(true), alone);
}
