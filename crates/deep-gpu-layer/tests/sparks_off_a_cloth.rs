mod common;

use serde_json::{json, Value};

const HUNG_AT: f64 = 2.0;
const THREE_QUARTERS_OF_A_SECOND: i64 = 529_200_000;

fn sparks_off_a_cloth_falling_at(gravity: f64, follow: bool) -> Value {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let spring = json!({"hz": 60, "damping_ratio": 1});
    let cloth = json!({"kind": "soft@1", "shape": "cloth", "origin": [-0.6, HUNG_AT, -0.6],
        "du": [0.4, 0, 0], "dv": [0, 0, 0.4], "nu": 4, "nv": 4, "edges": "grid", "masses": {"default": 0.01},
        "stretch": spring, "shear": spring, "bend": spring, "damping": 0, "contact_material": "cloth"});
    json!({
        "format": 1, "id": "sparks-off-a-cloth", "profile": "scene", "title": "Sparks", "description": "Sparks off a falling cloth.",
        "size": [320, 240], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1", "physics": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "worlds": {"air": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
            "gravity": [0, -gravity, 0], "seed": 1, "mode": "dynamic",
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 16},
            "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": 60},
            "contact_materials": {"cloth": {}}, "shapes": {}, "bodies": {}, "soft": {"cloth": cloth},
            "outputs": {"sheet": {"from": "cloth", "read": "particle_positions", "to": {"skin": {"item": "sheet"}}}}}},
        "items": {
            "cam": item("cam", "camera@1", json!({"projection": "perspective", "position": [0, 1, 6], "target": [0, 1, 0], "fov": 45})),
            "sheet": item("sheet", "plate@1", json!({"grid": [3, 3], "size": [1.2, 1.2], "two_sided": true, "paint": {"fill": {"role": "ink"}}})),
            "sparks": item("sparks", "particles@1", json!({
                "count": 32, "life": 1, "follow": follow,
                "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}},
                "emit": {"shape": {"surface": {"of": "sheet"}},
                         "bursts": [{"t": "0f", "count": 16}, {"t": "30f", "count": 16}]}})),
        },
    })
}

struct Heights {
    born: Vec<f64>,
    later: Vec<f64>,
}

fn heights(name: &str, docs: &[Value]) -> Vec<Heights> {
    let dir = std::env::temp_dir().join(format!("deep-cloth-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let read = |(k, doc): (usize, &Value)| {
        let path = dir.join(format!("{k}.json"));
        std::fs::write(&path, doc.to_string()).expect("the document is written");
        json!({"call": "particles", "doc": path, "t": [THREE_QUARTERS_OF_A_SECOND]})
    };
    let calls: Vec<Value> = docs.iter().enumerate().map(read).collect();
    let replies = common::run(&dir, &[], json!(calls));
    std::fs::remove_dir_all(&dir).ok();
    let distinct = |points: Vec<&Value>| {
        let height = |p: &Value| (p[1].as_f64().expect("a height") * 10.0).round() / 10.0;
        let mut all: Vec<f64> = points.into_iter().map(height).collect();
        all.dedup();
        all
    };
    let of = |reply: &Value| {
        let sparks = &reply["items"]["sparks"];
        let rows = |v: &'_ Value| v.as_array().unwrap_or_else(|| panic!("{reply}")).clone();
        let (particles, cpu) = (rows(&sparks["particles"]), rows(&sparks["at"][0]["cpu"]));
        Heights {
            born: distinct(particles.iter().map(|p| &p["from"]).collect()),
            later: distinct(cpu.iter().collect()),
        }
    };
    replies.iter().map(of).collect()
}

#[test]
fn sparks_leave_a_falling_cloth_where_it_has_fallen_to_when_each_is_born() {
    let [fast, slow] = [9.81, 4.905].map(|g| sparks_off_a_cloth_falling_at(g, false));
    let born: Vec<Vec<f64>> = heights("born", &[fast, slow])
        .into_iter()
        .map(|h| h.born)
        .collect();
    assert_eq!(born, [[HUNG_AT, 0.8], [HUNG_AT, 1.4]]);
}

#[cfg(target_os = "macos")]
#[test]
fn chips_off_a_hanging_cloth_are_where_they_are_whichever_frame_is_drawn_first() {
    const LAST: u64 = 45;
    let mut doc = sparks_off_a_cloth_falling_at(9.81, false);
    let cloth = &mut doc["worlds"]["air"]["soft"]["cloth"];
    cloth["pins"] = json!(["r0c0", "r0c3"]);
    for spring in ["stretch", "shear", "bend"] {
        cloth[spring]["hz"] = json!(4);
    }
    doc["items"]["chip"] = doc["items"]["sheet"].clone();
    doc["items"]["chip"]["id"] = json!("chip");
    doc["items"]["chip"]["visible"] = json!(false);
    doc["items"]["chip"]["params"]["size"] = json!([0.05, 0.05]);
    let chips = &mut doc["items"]["sparks"]["params"];
    chips["draw"] = json!({"mesh": {"of": ["chip"]}});
    chips["count"] = json!(256);
    chips["emit"]["bursts"] = json!([{"t": "30f", "count": 256}]);
    let mut before_any = doc.clone();
    before_any["items"]["sparks"]["params"]["emit"]["bursts"][0]["t"] = json!("50f");
    let last_picture_from = |from: u64, doc: &Value| {
        let name = format!("deep-chips-{from}-{}", std::process::id());
        let dir = std::env::temp_dir().join(name);
        std::fs::create_dir_all(&dir).expect("the test's folder");
        let path = dir.join("doc.json");
        std::fs::write(&path, doc.to_string()).expect("the document is written");
        let film = json!([{"call": "view3d", "doc": path, "fps": 60, "size": [320, 240],
            "look": {"roles": {"ink": "#ffffff", "ground": "#000000"}},
            "from": from, "frames": LAST - from + 1, "capture": [LAST], "targets": ["final"]}]);
        let reply = common::run(&dir, &[], film).remove(0);
        std::fs::remove_dir_all(&dir).ok();
        let frames = reply["frames"].as_array();
        let picture = frames.and_then(|f| f.last()?["final"].as_str().map(str::to_string));
        picture.unwrap_or_else(|| panic!("a picture: {reply}"))
    };
    let chips = last_picture_from(LAST, &doc);
    assert_eq!(last_picture_from(0, &doc), chips);
    assert_ne!(
        last_picture_from(LAST, &before_any),
        chips,
        "the chips show"
    );
}

#[test]
fn sparks_that_follow_a_falling_cloth_fall_with_it() {
    let docs = [false, true].map(|follow| sparks_off_a_cloth_falling_at(9.81, follow));
    let later: Vec<Vec<f64>> = heights("later", &docs)
        .into_iter()
        .map(|h| h.later)
        .collect();
    assert_eq!(later, [vec![HUNG_AT, 0.8], vec![-0.8]]);
}
