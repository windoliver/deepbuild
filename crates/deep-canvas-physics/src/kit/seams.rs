use serde_json::{json, Value};

use super::fixtures::{fixture, material, world};
use super::{
    body_of, farthest, kind_is, path, reading, Fixture, Measure, Reading, Tolerance, Trace,
};

const SPEED: f64 = 5.0;
const HALF: f64 = 0.25;
const STEPS: u64 = 480;
const RAISED_TILE: u32 = 11;
const HEIGHT: f64 = 0.0005;
const TRAVEL: f64 = 20.0;
const TRAVEL_WITHIN: f64 = 0.005;

fn slide(floor: Value, shapes: Value) -> Value {
    let mut shapes = shapes;
    shapes["box"] = json!({"kind": "box", "half": [HALF, HALF, HALF]});
    let block = json!({"kind": "dynamic", "shapes": [{"shape": "box", "contact_material": "ice"}],
                       "pose": {"pos": [0, HALF, 0]}, "velocity": {"linear": [SPEED, 0, 0]}, "sleep": false});
    let mut w = world(
        json!({"contact_materials": {"ice": material(0.0, 0.0)}, "shapes": shapes,
                             "bodies": {"floor": floor, "box": block}}),
    );
    w["capacity"] =
        json!({"bodies": 4, "shapes": 64, "joints": 0, "contacts": 256, "particles": 0});
    w
}

pub fn tiles(raised: bool) -> Value {
    let tile = |i: u32| {
        let up = raised && i == RAISED_TILE;
        let y = if up { 0.2 } else { -0.1 };
        json!({"shape": "tile", "contact_material": "ice", "offset": {"pos": [f64::from(i) - 0.5, y, 0]}})
    };
    let floor = json!({"kind": "static", "shapes": (0..40).map(tile).collect::<Vec<_>>()});
    slide(
        floor,
        json!({"tile": {"kind": "box", "half": [0.5, 0.1, 0.5]}}),
    )
}

fn mesh() -> Value {
    let vertices: Vec<[f64; 3]> = (0..3)
        .flat_map(|z| (0..41).map(move |x| [f64::from(x) - 1.0, 0.0, f64::from(z) - 1.0]))
        .collect();
    let squares = (0..2u32).flat_map(|z| (0..40u32).map(move |x| z * 41 + x));
    let triangles: Vec<[u32; 3]> = squares
        .flat_map(|a| [[a, a + 41, a + 1], [a + 1, a + 41, a + 42]])
        .collect();
    let floor =
        json!({"kind": "static", "shapes": [{"shape": "ground", "contact_material": "ice"}]});
    slide(
        floor,
        json!({"ground": {"kind": "mesh", "vertices": vertices, "triangles": triangles}}),
    )
}

fn field() -> Value {
    let floor = json!({"kind": "static", "shapes": [{"shape": "ground", "contact_material": "ice"}],
                       "pose": {"pos": [19, 0, 0]}});
    let ground = json!({"kind": "heightfield", "cols": 41, "rows": 3, "heights": vec![0.0; 123],
                        "scale": [40, 1, 2]});
    slide(floor, json!({"ground": ground}))
}

fn sliding(name: &str, w: Value) -> Fixture {
    let m = Measure::Slide {
        body: "box",
        from: 1,
    };
    fixture(name, w, STEPS, m, SPEED, Tolerance::Relative(0.001))
}

fn raised_tile() -> Fixture {
    let m = Measure::Tile {
        body: "box",
        floor: "floor",
        shape: RAISED_TILE,
        far: 9.75 + 0.03,
    };
    let answer = (10.0 - HALF) / SPEED;
    fixture(
        "seam_raised_tile",
        tiles(true),
        STEPS,
        m,
        answer,
        Tolerance::Steps(1.0),
    )
}

pub(super) fn slid(t: &Trace, body: &str, from: usize, answer: f64) -> Reading {
    let states = path(t, body);
    let speeds = t.states.iter().enumerate().skip(from);
    let along = speeds.filter_map(|(k, s)| Some((k, body_of(s, body)?.linear[0])));
    let worst = farthest(along, answer);
    let mut r = reading(
        worst.map(|w| w.1),
        json!({"body": body, "step": worst.map(|w| w.0)}),
    );
    let off = states
        .iter()
        .enumerate()
        .skip(from)
        .find(|(_, p)| (p[1] - HALF).abs() > HEIGHT);
    let moved = states.last().zip(states.first()).map(|(z, a)| z[0] - a[0]);
    if let Some((k, p)) = off {
        r.extra.insert("step".into(), json!(k));
        r.broke = Some(format!(
            "body {body}'s centre is at height {:.5} m at step {k}, off {HALF} m by more than {HEIGHT} m, at x = {:.4} m",
            p[1], p[0]
        ));
    } else if let Some(d) = moved.filter(|d| (d - TRAVEL).abs() > TRAVEL_WITHIN) {
        r.broke = Some(format!("body {body} has moved {d:.5} m by the last step, not {TRAVEL} m within {TRAVEL_WITHIN} m"));
    }
    r
}

pub(super) fn tile(t: &Trace, body: &str, floor: &str, shape: u32, far: f64) -> Reading {
    let names = |r: &super::Row| {
        let (a, b) = (
            (r.raw.a.as_str(), r.raw.a_use),
            (r.raw.b.as_deref(), r.raw.b_use),
        );
        (a.0 == body && b.0 == Some(floor) && b.1 == Some(shape))
            || (b.0 == Some(body) && a.0 == floor && a.1 == Some(shape))
    };
    let row = t.rows.iter().find(|r| kind_is(r, "hit") && names(r));
    let crossed = path(t, body).iter().position(|p| p[0] > far);
    let mut r = reading(
        row.map(|r| f64::from(r.step) / t.rate),
        json!({"body": body, "floor": floor, "shape": shape}),
    );
    if let Some(k) = crossed {
        r.extra.insert("step".into(), json!(k));
        r.broke = Some(format!(
            "body {body}'s centre passed x = {far} m at step {k}, riding over {floor}'s shape use {shape}"
        ));
    }
    r
}

pub fn all() -> Vec<Fixture> {
    vec![
        sliding("seam_slide_tiles", tiles(false)),
        sliding("seam_slide_mesh", mesh()),
        sliding("seam_slide_heightfield", field()),
        raised_tile(),
    ]
}
