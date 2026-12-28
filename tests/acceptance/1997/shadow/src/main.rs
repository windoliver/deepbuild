use std::collections::BTreeMap;

use deep_canvas::document::check_in;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels};
use deep_scene3d_render::shadow::light_clip;
use serde_json::{json, Value};

const AXES: [(&str, [f64; 3]); 6] = [
    ("down", [0.0, -1.0, 0.0]),
    ("plus_x", [1.0, 0.0, 0.0]),
    ("minus_x", [-1.0, 0.0, 0.0]),
    ("plus_y", [0.0, 1.0, 0.0]),
    ("plus_z", [0.0, 0.0, 1.0]),
    ("minus_z", [0.0, 0.0, -1.0]),
];

fn rot_toward(shine: [f64; 3]) -> [f64; 3] {
    match shine {
        [x, _, _] if x > 0.5 => [0.0, -90.0, 0.0],
        [x, _, _] if x < -0.5 => [0.0, 90.0, 0.0],
        [_, y, _] if y > 0.5 => [90.0, 0.0, 0.0],
        [_, y, _] if y < -0.5 => [-90.0, 0.0, 0.0],
        [_, _, z] if z > 0.5 => [0.0, 180.0, 0.0],
        _ => [0.0, 0.0, 0.0],
    }
}

fn document(sun: &str, at: Value, channels: Value) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "Shadow fit", "size": [64, 48], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "transport": {"span": "2s"},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": 30, "elevation": 35, "distance": 14}, "fov": 40}},
            "block": {"id": "block", "kind": "mark.box@1", "name": "B", "order": "b0", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 1, 0]}},
            sun: {"id": sun, "kind": "light.sun@1", "name": "S", "order": "c0", "params": {"illuminance": 10000, "shadow": true}, "at": at}
        },
        "channels": channels
    })
}

fn finite(m: &[f64; 16]) -> bool {
    m.iter().all(|v| v.is_finite())
}

fn planted_fit_with_unguarded_normalize(toward: [f64; 3]) -> [f64; 16] {
    let n = |a: [f64; 3]| {
        let l = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt();
        a.map(|c| c / l)
    };
    let l = n(toward);
    let z = l.map(|c| -c);
    let helper = [0.0, 1.0, 0.0];
    let x = n([helper[1] * z[2] - helper[2] * z[1], helper[2] * z[0] - helper[0] * z[2], helper[0] * z[1] - helper[1] * z[0]]);
    let y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    let mut m = [0.0; 16];
    for k in 0..3 {
        m[k * 4] = x[k];
        m[k * 4 + 1] = y[k];
        m[k * 4 + 2] = z[k];
    }
    m[15] = 1.0;
    m
}

fn fits() -> Value {
    let look = Look3::from_roles(BTreeMap::from([("accent".to_string(), [26, 163, 200])]));
    let mut out = Vec::new();
    for (name, shine) in AXES {
        let id = format!("sun_{name}");
        let doc = document(&id, json!({"pos": [0, 6, 0], "rot": rot_toward(shine)}), json!({}));
        let entry = match evaluate(&doc, 0, &look, &mut Labels::new()) {
            Err(r) => json!({"light": id, "refused": format!("{} at {}", r.code, r.path)}),
            Ok(scene) => {
                let toward = scene.sun.as_ref().map(|s| s.toward).unwrap_or(shine.map(|c| -c));
                let clip = light_clip(&scene, toward, 0.0);
                let planted = planted_fit_with_unguarded_normalize(toward);
                json!({
                    "light": id, "toward": toward,
                    "clip": clip.map(|m| m.iter().map(|v| v.to_string()).collect::<Vec<_>>()),
                    "finite": clip.map(|m| finite(&m)),
                    "planted_finite": finite(&planted),
                })
            }
        };
        out.push(entry);
    }
    let look_scene = evaluate(&document("sun_down", json!({"pos": [0, 6, 0], "rot": [-90, 0, 0]}), json!({})), 0, &look, &mut Labels::new());
    let zero = look_scene.ok().map(|scene| {
        let clip = light_clip(&scene, [0.0; 3], 0.0);
        json!({"clip": clip.map(|m| m.iter().map(|v| v.to_string()).collect::<Vec<_>>()), "finite": clip.map(|m| finite(&m))})
    });
    json!({"axes": out, "zero_toward": zero})
}

fn refusal() -> Value {
    let sealed = Registry::new(BuildSet::Core)
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .seal();
    let sealed = match sealed {
        Ok(s) => s,
        Err(e) => return json!({"blocked": format!("the core with motion and scene3d does not seal: {} {}", e.code, e.what)}),
    };
    let flat = json!({"target": "items/lamp/at/scale/2", "type": "f32",
        "keys": {"k0": {"t": "0s", "value": 1, "interp": "linear"}, "k1": {"t": "1s", "value": 0, "interp": "linear"}, "k2": {"t": "2s", "value": 1, "interp": "linear"}}});
    let flattened = document("lamp", json!({"pos": [0, 6, 0], "rot": [-60, 0, 0]}), json!({"flatten": flat}));
    let steady = document("lamp", json!({"pos": [0, 6, 0], "rot": [-60, 0, 0]}), json!({}));
    let report = |doc: &Value| {
        let r = check_in(doc, &sealed);
        json!({"ok": r.ok, "issues": r.issues.iter().map(|i| json!({"code": i.code, "severity": i.severity, "ids": i.ids, "path": i.path, "actual": i.actual, "what": i.what})).collect::<Vec<_>>()})
    };
    let look = Look3::from_roles(BTreeMap::from([("accent".to_string(), [26, 163, 200])]));
    let at_one = evaluate(&flattened, FLICKS_PER_SECOND, &look, &mut Labels::new())
        .ok()
        .and_then(|s| s.sun.map(|s| s.toward.iter().map(|v| v.to_string()).collect::<Vec<_>>()));
    json!({"zero_at": "1s", "zero_at_flicks": FLICKS_PER_SECOND, "flattened": report(&flattened), "steady": report(&steady), "toward_at_1s": at_one})
}

fn main() {
    println!("{}", json!({"fits": fits(), "refusal": refusal()}));
}
