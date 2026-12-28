use std::io::Write as _;
use std::process::{Command, Stdio};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas_sandbox::rewrite::hash;
use serde_json::{json, Value};

use super::{build, Given, Judge, Roads};

type Lines = (&'static str, &'static [u8]);

const CROSS: Lines = (
    "cross",
    include_bytes!("../../../../packs/roads-1.0.0/fixtures/cross.shapes"),
);
const STREET: Lines = (
    "street",
    include_bytes!("../../../../packs/roads-1.0.0/fixtures/street.shapes"),
);
const STOP_LINE: f64 = 193.25;
const SLOTS: usize = 4;
const HZ: f64 = 10.0;
const STEP: i64 = 70_560_000;
const CAR: usize = 0;
const STREETCAR: usize = 1;
const LONG: [f64; 2] = [4.5, 24.0];
const ARRAYS: [(&str, usize, &str); 9] = [
    ("pos", 0, "vec2"),
    ("heading", 64, "f64"),
    ("speed", 96, "f64"),
    ("class", 128, "i32"),
    ("state", 144, "i32"),
    ("lane", 160, "i32"),
    ("alive", 176, "bool"),
    ("entered", 192, "i32"),
    ("left", 200, "i32"),
];

fn roads((lines, shapes): Lines, more: Value) -> Result<Roads, Vec<Value>> {
    let map = json!({"kind": "equirectangular", "center": [10, 45], "scale": 1000});
    let piece = json!({"items": {"map": {"kind": "projection@1", "params": map}}});
    let mut v = json!({"roads": lines, "seed": 1, "max_vehicles": SLOTS, "classes":
        {"streetcar": {"length": LONG[STREETCAR], "v0_scale": 0.8}, "car": {"length": LONG[CAR], "v0_scale": 1}}});
    for (name, field) in more.as_object().into_iter().flatten() {
        v[name] = field.clone();
    }
    let given = Given {
        piece: &piece,
        step: STEP,
        asset: &|sha| (sha == lines).then(|| shapes.to_vec()),
        write: &|name| {
            let (_, at, ty) = ARRAYS.iter().find(|a| a.0 == name)?;
            let n = if *at < 192 { SLOTS } else { 1 };
            Some((*at as u32, n as u32, ty.to_string()))
        },
    };
    build(&v, &given)
}

const STRAIGHT: [[&str; 2]; 2] = [["west", "north"], ["south", "east"]];
const WEST_FIRST: [[&str; 2]; 2] = [["west", "east"], ["south", "north"]];
const SOUTH_FIRST: [[&str; 2]; 2] = [WEST_FIRST[1], WEST_FIRST[0]];

fn at(x: f64) -> [f64; 2] {
    let turned = x / 6_371_008.8 / 45f64.to_radians().cos();
    [10.0 + turned.to_degrees(), 45.0]
}

fn cross(removed: &[[&str; 2]], lets: [[&str; 2]; 2], green: f64) -> Result<Roads, Vec<Value>> {
    let restrictions: Vec<Value> = (removed.iter())
        .map(|[from, to]| json!({"from": from, "via": "cross", "to": to}))
        .collect();
    let phases =
        lets.map(|go| json!({"movements": [go], "green": green, "amber": 4, "all_red": 4}));
    roads(
        CROSS,
        json!({"junctions": [{"id": "cross", "at": at(200.0), "signals": true}], "restrictions": restrictions,
            "plans": [{"junction": "cross", "phases": phases}]}),
    )
}

#[derive(Clone, Copy)]
struct Body {
    nose: f64,
    speed: f64,
    class: usize,
    state: i32,
    lane: i32,
}

fn car(nose: f64, speed: f64) -> Body {
    Body {
        nose,
        speed,
        class: CAR,
        state: 0,
        lane: 0,
    }
}

fn frame(bodies: &[Body]) -> Vec<u8> {
    let mut out = vec![0u8; 208];
    let mut put = |at: usize, b: &[u8]| out[at..at + b.len()].copy_from_slice(b);
    for (i, b) in bodies.iter().enumerate() {
        put(16 * i, &(b.nose - 0.5 * LONG[b.class]).to_le_bytes());
        put(96 + 8 * i, &b.speed.to_le_bytes());
        put(128 + 4 * i, &(b.class as i32).to_le_bytes());
        put(144 + 4 * i, &b.state.to_le_bytes());
        put(160 + 4 * i, &b.lane.to_le_bytes());
        put(176 + 4 * i, &1i32.to_le_bytes());
    }
    put(192, &(bodies.len() as i32).to_le_bytes());
    out
}

fn judged(roads: &Roads, steps: i64, at: impl Fn(i64) -> Vec<Body>) -> Value {
    let mut judge = Judge::new(roads);
    for k in 0..steps {
        judge.step(k, &frame(&at(k)));
    }
    judge.result(steps)["rules"].clone()
}

fn first(rules: &Value, rule: &str) -> (String, Value) {
    let rule = &rules[rule];
    let verdict = rule["verdict"].as_str().unwrap_or_default().to_string();
    (verdict, rule["fails"][0].clone())
}

#[test]
fn a_junction_with_no_way_out_and_an_edge_no_route_reaches_are_refused_by_name() {
    assert!(cross(&STRAIGHT, WEST_FIRST, 30.0).is_ok());
    let shut = [["west", "north"], ["west", "east"]];
    let refused = format!("{:?}", cross(&shut, WEST_FIRST, 30.0).err());
    assert!(
        refused.contains("cross") && refused.contains("west"),
        "{refused}"
    );
    let unreached = [["west", "north"], ["south", "north"]];
    let refused = format!("{:?}", cross(&unreached, WEST_FIRST, 30.0).err());
    assert!(refused.contains("north"), "{refused}");
}

fn stop(id: &str, x: f64, dwell: i64) -> Value {
    json!({"id": id, "track": "street", "at": at(x), "dwell": dwell})
}

fn served(stops: Value) -> Roads {
    let transit = json!({"tracks": "street", "headway": 600, "stops": stops});
    roads(STREET, json!({"stuck_s": 2, "transit": transit})).expect("a street")
}

#[test]
fn a_timetable_row_for_no_track_is_refused_by_name() {
    let runs = |track: &str| {
        let transit = json!({"tracks": "street", "timetable": [{"track": track, "time": 60}]});
        roads(STREET, json!({"transit": transit}))
    };
    assert!(runs("street").is_ok());
    let refused = format!("{:?}", runs("tram").err());
    assert!(refused.contains("tram"), "{refused}");
}

#[test]
fn cars_that_meet_or_stand_nearer_than_their_gap_fail_roads_clear() {
    let street = roads(STREET, json!({})).expect("a street");
    let pair = |gap: f64, speed: f64| {
        judged(&street, 2, |k| {
            let on = speed * k as f64 / HZ;
            vec![car(100.0 + on, speed), car(95.5 - gap + on, speed)]
        })
    };
    assert_eq!(first(&pair(2.0, 0.0), "roads.clear").0, "PASS");
    assert_eq!(first(&pair(1.0, 5.0), "roads.clear").0, "PASS");
    for (gap, speed, vehicle) in [(1.5, 0.0, 1), (-0.5, 5.0, 1)] {
        let (verdict, fail) = first(&pair(gap, speed), "roads.clear");
        assert_eq!((verdict.as_str(), &fail["step"]), ("FAIL", &json!(0)));
        assert_eq!(fail["vehicle"], json!(vehicle), "{fail}");
    }
}

#[test]
fn a_wait_past_stuck_s_fails_unless_a_red_light_or_a_dwelling_streetcar_holds_it() {
    let street = roads(STREET, json!({"stuck_s": 2})).expect("a street");
    let waits = |steps| {
        first(
            &judged(&street, steps, |_| vec![car(100.0, 0.0)]),
            "roads.stuck",
        )
    };
    assert_eq!(waits(20).0, "PASS");
    let (verdict, fail) = waits(21);
    assert_eq!(
        (verdict.as_str(), &fail["step"], &fail["vehicle"]),
        ("FAIL", &json!(20), &json!(0))
    );
    let track = served(json!([stop("only", 30.0, 5)]));
    for (state, verdict) in [(3, "PASS"), (0, "FAIL")] {
        let rules = judged(&track, 57, |k| {
            let streetcar = Body {
                class: STREETCAR,
                state,
                ..car((23.0 + k as f64).min(30.0), 0.0)
            };
            [car(4.0, 0.0), streetcar][..1 + usize::from(k > 0)].to_vec()
        });
        assert_eq!(first(&rules, "roads.stuck").0, verdict, "state {state}");
    }
    for (lets, verdict) in [(WEST_FIRST, "FAIL"), (SOUTH_FIRST, "PASS")] {
        let mut lights = cross(&STRAIGHT, lets, 30.0).expect("a crossing");
        lights.stuck_s = 2.0;
        let at_line = Body {
            lane: lane(&lights, "west"),
            ..car(STOP_LINE, 0.0)
        };
        let rules = judged(&lights, 40, |_| vec![at_line]);
        assert_eq!(first(&rules, "roads.stuck").0, verdict, "{lets:?}");
        let inside = Body {
            lane: lights.traffic.net.lanes.len() as i32,
            ..car(205.0, 0.0)
        };
        let rules = judged(&lights, 40, |_| vec![inside]);
        assert_eq!(first(&rules, "roads.stuck").0, "FAIL", "{lets:?}");
    }
}

#[test]
fn a_streetcar_that_leaves_with_a_stop_unserved_fails_roads_dwell() {
    let track = served(json!([stop("first", 100.0, 1), stop("last", 300.0, 1)]));
    let rules = judged(&track, 330, |k| {
        let ran = k.min(96) + (k - 107).clamp(0, 200);
        let dwells = (97..=107).contains(&k);
        let on = Body {
            class: STREETCAR,
            state: if dwells { 3 } else { 0 },
            ..car(4.0 + ran as f64, if dwells { 0.0 } else { 10.0 })
        };
        vec![on; usize::from(k > 0 && ran < 296)]
    });
    let (verdict, fail) = first(&rules, "roads.dwell");
    assert_eq!((verdict.as_str(), &fail["vehicle"]), ("FAIL", &json!(0)));
    assert!(
        fail["what"].as_str().is_some_and(|w| w.contains("last")),
        "{fail}"
    );
}

#[test]
fn a_streetcar_that_never_leaves_its_stop_fails_roads_dwell_there() {
    let track = served(json!([stop("only", 100.0, 1)]));
    let rules = judged(&track, 200, |k| {
        let on = Body {
            class: STREETCAR,
            state: 3,
            ..car(4.0 + k.min(96) as f64, 0.0)
        };
        vec![on; usize::from(k > 0)]
    });
    let (verdict, fail) = first(&rules, "roads.dwell");
    assert_eq!((verdict.as_str(), &fail["step"]), ("FAIL", &json!(108)));
}

#[test]
fn a_false_speed_or_state_hides_nothing() {
    let street = roads(STREET, json!({"stuck_s": 2})).expect("a street");
    let parked = Body {
        state: 3,
        ..car(100.0, 5.0)
    };
    let near = [car(100.0, 5.0), car(94.0, 5.0)];
    for (rule, steps, vehicles, a_step) in [
        ("roads.stuck", 22, &[parked][..], 0.0),
        ("roads.clear", 2, &near, 0.0),
        ("roads.conserve", 2, &[car(100.0, 500.0)], 50.0),
    ] {
        let rules = judged(&street, steps, |k| {
            let on = |b: &Body| Body {
                nose: b.nose + a_step * k as f64,
                ..*b
            };
            vehicles.iter().map(on).collect()
        });
        assert_eq!(first(&rules, rule).0, "FAIL", "{rule}");
    }
}

#[test]
fn an_edge_counted_far_from_its_count_fails_roads_counts() {
    let counts = json!({"counts": [{"edge": "street", "from": 0, "count": 120}]});
    let street = roads(STREET, counts).expect("a street");
    let entering = |cars: i64| {
        judged(&street, 9000, move |k| match k % 2 {
            0 if k / 2 < cars => vec![car(5.0, 10.0)],
            _ => Vec::new(),
        })
    };
    assert_eq!(first(&entering(110), "roads.counts").0, "PASS");
    let (verdict, fail) = first(&entering(50), "roads.counts");
    assert_eq!(
        (verdict.as_str(), &fail["edge"]),
        ("FAIL", &json!("street"))
    );
}

#[test]
fn only_a_car_that_could_have_stopped_fails_roads_red_on_amber() {
    let lights = cross(&STRAIGHT, WEST_FIRST, 5.0).expect("a crossing");
    let west = lane(&lights, "west");
    let from = |before: f64, says: f64| {
        let rules = judged(&lights, 100, move |k| {
            vec![Body {
                lane: west,
                ..car(STOP_LINE - before + k as f64, says)
            }]
        });
        first(&rules, "roads.red")
    };
    assert_eq!(from(50.0 + 30.5, 10.0).0, "PASS");
    for says in [10.0, 30.0] {
        let (verdict, fail) = from(50.0 + 35.5, says);
        assert_eq!(
            (verdict.as_str(), &fail["step"], &fail["vehicle"]),
            ("FAIL", &json!(86), &json!(0))
        );
    }
}

fn lane(roads: &Roads, line: &str) -> i32 {
    let checked = roads.checked();
    let lanes = checked["lanes"].as_array().expect("lanes");
    lanes
        .iter()
        .position(|l| l["line"] == line)
        .expect("a lane") as i32
}

const LIBRARY: &[u8] = include_bytes!("../../../../packs/roads-1.0.0/objects/roads.wasm");
const AT_A_STOP: &str = include_str!("../../../../packs/roads-1.0.0/fixtures/dwell.json");
const AT_A_LIGHT: &str = include_str!("../../../../packs/roads-1.0.0/fixtures/red.json");
const DRIVING: i64 = 0;
const WAITING: i64 = 1;
const QUEUED: i64 = 2;
const DWELLING: i64 = 3;

fn fixture(text: &str) -> Value {
    serde_json::from_str(text).expect("a fixture")
}

fn driven(change: impl Fn(&mut Value)) -> Value {
    let mut one_streetcar = fixture(AT_A_STOP);
    let mut traffic = one_streetcar["item"].take();
    traffic["params"]["links"] = json!([{"name": "roads_ref@1.0.0", "asset": hash(LIBRARY)}]);
    change(&mut traffic["params"]);
    json!({"seed": 0, "assets": crate::first_party::assets(),
        "items": {"map": one_streetcar["items"]["map"], "traffic": traffic}})
}

fn states(steps: i64, change: impl Fn(&mut Value)) -> Vec<Vec<i64>> {
    let piece = driven(|params| change(&mut params["roads"]));
    let every: Vec<i64> = (0..steps).collect();
    let played = crate::Logic::default()
        .handle(&json!({"call": "playback", "piece": piece, "steps": steps, "at": every}));
    let arrays = played["arrays"].as_array().expect("every step's arrays");
    (arrays.iter())
        .map(|step| {
            serde_json::from_value(step["arrays"]["traffic.state"].clone()).expect("states")
        })
        .collect()
}

fn streetcar(states: &[Vec<i64>]) -> Vec<i64> {
    let mut its: Vec<i64> = states.iter().map(|vehicles| vehicles[0]).collect();
    its.dedup();
    its
}

fn crossing(roads: &mut Value) {
    let lights = &fixture(AT_A_LIGHT)["item"]["params"]["roads"];
    for name in ["roads", "junctions", "restrictions", "plans"] {
        roads[name] = lights[name].clone();
    }
}

#[test]
fn a_streetcar_that_pulls_in_to_its_stop_or_picks_up_speed_is_driving() {
    let there = [DRIVING, DWELLING, DRIVING];
    assert_eq!(streetcar(&states(600, |_| ())), there);
    let cautious = json!({"length": 24, "v0_scale": 0.8, "T": 10, "s0": 6});
    let slowly = states(900, |roads| {
        roads["classes"]["streetcar"] = cautious.clone()
    });
    assert_eq!(streetcar(&slowly), there);
    assert_eq!(
        streetcar(&states(800, crossing)),
        [DRIVING, DWELLING, DRIVING, WAITING, DRIVING]
    );
}

#[test]
fn a_streetcar_at_a_stop_before_a_junction_leaves_it_to_the_cross_street() {
    let steps = states(450, |roads| {
        crossing(roads);
        roads["junctions"][0]["signals"] = json!(false);
        roads["plans"] = json!([]);
        roads["counts"] = json!([{"edge": "south", "from": 0, "count": 300}]);
        roads["transit"]["stops"] = json!([stop("near", 183.0, 20)]);
    });
    let dwells = steps.iter().filter(|vehicles| vehicles[0] == DWELLING);
    let held = (dwells.clone()).filter(|vehicles| vehicles.contains(&QUEUED));
    assert_eq!((dwells.count(), held.count()), (200, 0));
}

type Line = (&'static str, &'static str, &'static [[f64; 2]]);

fn spot([x, y]: [f64; 2]) -> [f64; 2] {
    let [lon, lat] = at(x);
    [lon, lat - (y / 6_371_008.8).to_degrees()]
}

fn imported(lines: &[Line]) -> (String, Value) {
    let features: Vec<Value> = (lines.iter())
        .map(|(id, lanes, through)| {
            let along: Vec<[f64; 2]> = through.iter().map(|p| spot(*p)).collect();
            let tags = json!({"id": id, "highway": "secondary", "lanes": lanes, "maxspeed": "50"});
            json!({"type": "Feature", "properties": tags,
                "geometry": {"type": "LineString", "coordinates": along}})
        })
        .collect();
    let file = json!({"type": "FeatureCollection", "features": features}).to_string();
    let named = json!({"file": hash(file.as_bytes()), "from": 2000, "to": 2010});
    let call = json!({"params": {"from": "geojson", "files": [named], "key": "id"},
        "inputs": {"file": [B64.encode(&file)]}});
    let importer = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/jobs/import/geo/geo.mjs"
    );
    let mut run = (Command::new("node").arg(importer))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("node runs the importer");
    writeln!(run.stdin.take().expect("its input"), "{call}").expect("a call");
    let answer = run.wait_with_output().expect("an answer").stdout;
    let mut answer: Value = serde_json::from_slice(&answer).expect("an answer in JSON");
    let shapes = answer["outputs"]["shapes"].take();
    let bytes = B64.decode(shapes.as_str().expect("shapes"));
    (hash(&bytes.expect("base64")), shapes)
}

fn town(streets: &[Line], track: Option<Line>, more: Value) -> Value {
    let (lines, shapes) = imported(streets);
    let mut piece = driven(|params| {
        for array in ["pos", "heading", "speed", "class", "state", "lane", "alive"] {
            params["writes"][array]["count"] = json!(BUSY);
        }
        let truck = json!({"length": 12, "v0_scale": 0.8, "a": 0.8});
        params["roads"] = json!({"roads": lines, "seed": 1, "max_vehicles": BUSY, "stuck_s": 60,
            "classes": {"car": {"length": 4.5, "v0_scale": 1}, "truck": truck,
                "streetcar": {"length": 30, "v0_scale": 0.8}}});
        for (name, field) in more.as_object().into_iter().flatten() {
            params["roads"][name] = field.clone();
        }
    });
    piece["assets"][&lines] = shapes;
    if let Some(track) = track {
        let (lines, shapes) = imported(&[track]);
        piece["assets"][&lines] = shapes;
        piece["items"]["traffic"]["params"]["roads"]["transit"]["tracks"] = json!(lines);
    }
    piece
}

fn traffic(streets: &[Line], cars: u32, trucks: u32) -> (Vec<Value>, Vec<Value>) {
    let part = 1.0 / (streets.len() - 1) as f64;
    let from_to = streets
        .iter()
        .flat_map(|a| (streets.iter().filter(move |b| b.0 != a.0)).map(move |b| (a.0, b.0)));
    let shares =
        from_to.map(|(a, b)| json!({"junction": "cross", "from": a, "to": b, "share": part}));
    let counts = streets.iter().flat_map(|a| {
        [("car", cars), ("truck", trucks)]
            .map(|(class, n)| json!({"edge": a.0, "from": 0, "count": n, "class": class}))
    });
    (shares.collect(), counts.collect())
}

fn broken(piece: &Value) -> Vec<String> {
    let run =
        crate::Logic::default().handle(&json!({"call": "judge", "piece": piece, "steps": 6000}));
    let rules = run["items"]["traffic"]["rules"].as_object();
    (rules.unwrap_or_else(|| panic!("no rule ran: {run}")).iter())
        .filter(|(name, rule)| *name != "roads.counts" && rule["verdict"] != "PASS")
        .map(|(name, rule)| format!("{name} {} {}", rule["verdict"], rule["fails"][0]))
        .collect()
}

const BUSY: usize = 160;
const CORNERS: [Line; 4] = [
    ("west", "2", &[[-150.0, 0.0], [0.0, 0.0]]),
    ("east", "2", &[[150.0, 0.0], [0.0, 0.0]]),
    ("south", "2", &[[0.0, 150.0], [0.0, 0.0]]),
    ("north", "2", &[[0.0, -40.0], [0.0, 0.0]]),
];
const TURNS: Line = ("tram", "1", &[[-150.0, 0.0], [0.0, 0.0], [0.0, 150.0]]);

fn corners(signals: bool, stop: [f64; 2]) -> Value {
    let (shares, counts) = traffic(&CORNERS, 50, 12);
    let stops = [[-90.0, 0.0], stop]
        .map(|p| json!({"id": format!("{p:?}"), "track": "tram", "at": spot(p), "dwell": 15}));
    town(
        &CORNERS,
        Some(TURNS),
        json!({"junctions": [{"id": "cross", "at": spot([0.0; 2]), "signals": signals}],
            "shares": shares, "counts": counts, "transit": {"headway": 90, "stops": stops}}),
    )
}

#[test]
fn a_streetcar_and_trucks_that_turn_at_a_crossing_keep_every_rule() {
    for signals in [true, false] {
        let broken = broken(&corners(signals, [0.0, 30.0]));
        assert!(broken.is_empty(), "signals {signals}: {broken:#?}");
    }
}

#[test]
fn cars_that_change_lanes_and_queue_through_bends_keep_every_rule() {
    let streets: [Line; 3] = [
        (
            "hill",
            "4",
            &[[-200.0, 60.0], [-50.0, 60.0], [-50.0, 0.0], [0.0, 0.0]],
        ),
        ("up", "4", &[[0.0, -150.0], [0.0, 0.0]]),
        ("down", "4", &[[0.0, 150.0], [0.0, 0.0]]),
    ];
    let (shares, counts) = traffic(&streets, 120, 15);
    let across = [
        ["up", "hill"],
        ["up", "down"],
        ["down", "hill"],
        ["down", "up"],
    ];
    let lights = json!([
        {"movements": [["hill", "up"], ["hill", "down"]], "green": 25, "amber": 4, "all_red": 2},
        {"movements": across, "green": 90, "amber": 4, "all_red": 2}]);
    let broken = broken(&town(
        &streets,
        None,
        json!({"junctions": [{"id": "cross", "at": spot([0.0; 2]), "signals": true}],
            "plans": [{"junction": "cross", "phases": lights}], "shares": shares, "counts": counts}),
    ));
    assert!(broken.is_empty(), "{broken:#?}");
}

#[test]
fn a_street_too_short_to_stand_on_is_refused_with_the_junctions_at_its_ends() {
    let streets: [Line; 5] = [
        ("west", "2", &[[-150.0, 0.0], [0.0, 0.0]]),
        ("link", "2", &[[0.0, 0.0], [14.0, 0.0]]),
        ("east", "2", &[[14.0, 0.0], [150.0, 0.0]]),
        ("north", "2", &[[0.0, -150.0], [0.0, 0.0]]),
        ("south", "2", &[[14.0, 150.0], [14.0, 0.0]]),
    ];
    let thirds = [
        ("near", ["west", "link", "north"]),
        ("far", ["link", "east", "south"]),
    ];
    let shares: Vec<Value> = (thirds.iter())
        .flat_map(|(at, ends)| {
            [(0, 1), (0, 2), (1, 0), (1, 2), (2, 0), (2, 1)]
                .map(|(a, b)| json!({"junction": at, "from": ends[a], "to": ends[b], "share": 0.5}))
        })
        .collect();
    let junctions =
        json!([{"id": "near", "at": spot([0.0; 2])}, {"id": "far", "at": spot([14.0, 0.0])}]);
    let piece = town(
        &streets,
        None,
        json!({"junctions": junctions, "shares": shares}),
    );
    let refused = crate::Logic::default().handle(&json!({"call": "check", "piece": piece}));
    let found = &refused["refusals"][0];
    assert_eq!(
        (&found["line"], &found["junctions"]),
        (&json!("link"), &json!(["near", "far"])),
        "{refused}"
    );
}
