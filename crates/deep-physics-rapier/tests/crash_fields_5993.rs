use deep_canvas_physics::doc::read;
use deep_physics_rapier::bound::expand;
use serde_json::{json, Value};

fn scene() -> Value {
    json!({
        "format": 1,
        "id": "01JB5993R00000000000000001",
        "title": "A car with a latched door",
        "size": [640, 360],
        "camera": "cam",
        "transport": {"span": "1s", "frame_rate": [60, 1]},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1", "params": {"projection": "perspective", "position": [4, 2, 4], "target": [0, 0, 0], "fov": 45, "near": 0.1, "far": 100}},
            "bonnet": {"id": "bonnet", "name": "bonnet", "order": "a1", "kind": "plate@1", "params": {"grid": [4, 4], "size": [1, 1]}},
        },
        "worlds": {"lab": {
            "backend": {"name": "rapier3d"},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 2, "contacts": 8, "particles": 0},
            "shapes": {"box": {"kind": "box", "half": [0.5, 0.05, 0.5]}},
            "bodies": {
                "car": {"kind": "dynamic", "mass": 900, "shapes": [{"shape": "box"}], "dents": {"items": ["bonnet"]}},
                "door": {"kind": "dynamic", "mass": 25, "shapes": [{"shape": "box"}], "pose": {"pos": [2, 0, 0]}},
            },
            "joints": {"hinge": {
                "kind": "hinge", "a": "car", "b": "door", "limits": {"min": 0, "max": 0},
                "latch": {"torque": 100, "opens": {"min": 0, "max": 70}},
            }},
            "inputs": {"mend": {"kind": "repair", "targets": ["car"]}},
        }},
    })
}

fn refused(change: impl Fn(&mut Value)) -> Vec<String> {
    let mut scene = scene();
    change(&mut scene["worlds"]["lab"]);
    let paths = |e: Vec<deep_canvas_physics::doc::Refusal>| e.into_iter().map(|r| r.path).collect();
    match expand(Some(&scene), &scene["worlds"]["lab"]) {
        Err(e) => paths(e),
        Ok(world) => read(&world).map_or_else(paths, |_| Vec::new()),
    }
}

#[test]
fn a_dent_a_repair_or_a_latch_that_could_do_nothing_is_refused_where_it_is_written() {
    let none: [&str; 0] = [];
    assert_eq!(refused(|_| ()), none, "the car as written");
    assert_eq!(
        refused(|w| w["bodies"]["car"]["dents"]["items"] = json!(["bonnet", "boot"])),
        ["bodies/car/dents/items/1"],
        "a panel the scene doesn't have"
    );
    assert_eq!(
        refused(|w| w["bodies"]["car"]["dents"]["items"] = json!(["cam"])),
        ["bodies/car/dents/items/0"],
        "a panel with no vertices"
    );
    assert_eq!(
        refused(|w| w["inputs"]["mend"]["targets"] = json!(["car", "door"])),
        ["inputs/mend/targets/1"],
        "a repair of a body with no dents"
    );
    let hinge = |w: &mut Value, key: &str| {
        w["joints"]["hinge"].as_object_mut().unwrap().remove(key);
    };
    assert_eq!(
        refused(|w| hinge(w, "limits")),
        ["joints/hinge/latch"],
        "a latch with no limits to hold"
    );
    assert_eq!(
        refused(|w| {
            hinge(w, "limits");
            w["joints"]["hinge"]["kind"] = json!("fixed");
        }),
        ["joints/hinge/latch"],
        "a latch on a joint that doesn't turn"
    );
}
