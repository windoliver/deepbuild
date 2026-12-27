use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const SECOND: u64 = 705_600_000;
const STEPS: u64 = 240;

fn bouncing() -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4, "span": 2 * SECOND,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 16, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0, "restitution": 0.8, "density": 1000}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "floor": {"kind": "box", "half": [20, 0.1, 20]}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}},
            "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}], "pose": {"pos": [0, 0.6, 0]},
                     "velocity": {"linear": [1.5, 0, 0]}}
        },
        "outputs": {"ball": {"from": "ball", "read": "position"}}
    })
}

fn hits(ids: Value) -> Value {
    json!({"kinds": ["hit"], "ids": ids})
}

fn x_at(at: Value) -> Value {
    json!({"output": {"path": "outputs/ball/0", "at": at}})
}

fn of_hits(measure: &str) -> Value {
    json!({"occurrences": {"list": "occurrences", "filter": hits(json!(["ball", "floor"])), "measure": measure}})
}

fn answered(call: Value) -> Value {
    Run::new(None).unwrap().answer(&call).unwrap()
}

#[test]
fn a_fit_reads_each_probe_as_the_query_reads_it_and_stops_once_read() {
    let at_hit = |nth: Value| x_at(json!({"list": "occurrences", "filter": hits(json!(["ball", "floor"])), "nth": nth}));
    let store = std::env::temp_dir().join(format!("deep-4241-{}", std::process::id()));
    std::fs::create_dir_all(&store).unwrap();
    let baked = answered(json!({"call": "bake", "world": bouncing(), "steps": STEPS, "store": store, "read": []}));
    assert_eq!(baked["ok"], true, "{baked}");
    for (probe, whole) in [
        (x_at(json!(SECOND / 3 + 7)), false),
        (at_hit(json!("first")), false),
        (at_hit(json!(2)), false),
        (at_hit(json!("last")), true),
        (of_hits("first"), false),
        (of_hits("last"), true),
        (of_hits("count"), true),
    ] {
        let read = answered(json!({"call": "readings", "world": bouncing(), "probes": [&probe]}));
        let asked = answered(
            json!({"call": "query", "world": bouncing(), "steps": STEPS, "store": store, "probe": &probe, "expect": {"value": 0}}),
        );
        assert!(asked["result"]["value"].is_number(), "{probe}: {asked}");
        assert_eq!(read["readings"], json!([asked["result"]["value"]]), "{probe}");
        assert_eq!(read["steps"].as_u64().unwrap() == STEPS, whole, "{probe}: {read}");
    }
    std::fs::remove_dir_all(&store).unwrap();
    let never = json!({"occurrences": {"list": "occurrences", "filter": hits(json!(["ball", "nothing"])), "measure": "first"}});
    let read = answered(json!({"call": "readings", "world": bouncing(), "probes": [never]}));
    assert_eq!(read, json!({"ok": true, "readings": [null], "steps": STEPS}));
}
