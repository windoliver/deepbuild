use std::collections::BTreeMap;
use std::sync::OnceLock;

use deep_canvas::color::{srgb_decode, srgb_encode};
use deep_canvas::ops;
use deep_canvas_motion::quat::{self, Arc, Quat};
use deep_canvas_scene3d::look::Look3;
use serde_json::{json, Map, Value};

const SKY: &str = "deep_canvas_scene3d::sky::parse (top)";
const MATERIAL: &str = "deep_canvas_scene3d::light::material (base_color)";

fn hex(v: f64) -> Value {
    Value::String(format!("{:016x}", v.to_bits()))
}

fn hexes(v: &[f64]) -> Value {
    v.iter().map(|x| hex(*x)).collect()
}

fn row(def: &str, name: &str, kind: &str, args: &[&[f64]], t: Option<f64>, want: &[f64], out: &[f64]) -> Value {
    json!({
        "def": def, "row": name, "kind": kind,
        "args": args.iter().map(|a| hexes(a)).collect::<Vec<_>>(),
        "t": t.map(hex), "want": hexes(want), "out": hexes(out),
    })
}

fn sky_decode(code: u8) -> Result<f64, String> {
    let look = Look3::from_roles(BTreeMap::new());
    let params = json!({"top": format!("#{code:02x}{code:02x}{code:02x}")});
    deep_canvas_scene3d::sky::parse("sky", &params, &look, None)
        .map(|s| s.top[0])
        .map_err(|r| format!("{SKY} refused code {code}: {} at {}", r.code, r.path))
}

fn material_decode(code: u8) -> Result<f64, String> {
    let look = Look3::from_roles(BTreeMap::from([("paint".to_string(), [code; 3])]));
    let mat = json!({"kind": "material@1", "params": {"base_color": {"role": "paint"}}});
    let item = json!({"material": "m"});
    match deep_canvas_scene3d::light::material(&item, |n: &str| (n == "m").then_some(&mat), &look, "box") {
        Ok(Some(m)) => Ok(m.base[0]),
        Ok(None) => Err(format!("{MATERIAL} read no material at code {code}")),
        Err(r) => Err(format!("{MATERIAL} refused code {code}: {} at {}", r.code, r.path)),
    }
}

fn decodes() -> Value {
    let core: Vec<f64> = (0..=255u8).map(|c| srgb_decode(f64::from(c) / 255.0)).collect();
    let mut sites = Map::new();
    let mut trips = Map::new();
    let mut errors = Vec::new();
    trips.insert("deep_canvas::color::srgb_decode".into(), hexes(&core.iter().map(|v| srgb_encode(*v)).collect::<Vec<_>>()));
    for (name, decode) in [(SKY, sky_decode as fn(u8) -> Result<f64, String>), (MATERIAL, material_decode)] {
        let mut values = Vec::new();
        for c in 0..=255u8 {
            match decode(c) {
                Ok(v) => values.push(v),
                Err(e) => {
                    errors.push(Value::String(e));
                    values.push(f64::NAN);
                }
            }
        }
        trips.insert(name.into(), hexes(&values.iter().map(|v| srgb_encode(*v)).collect::<Vec<_>>()));
        sites.insert(name.into(), hexes(&values));
    }
    let edge = 0.04045_f64;
    let planted: Vec<f64> = (0..=255u8).map(|c| ops::pow(f64::from(c) / 255.0, 2.2)).collect();
    json!({
        "core": hexes(&core),
        "sites": sites,
        "planted": {"planted_decode_by_plain_2_2_power": hexes(&planted)},
        "encoded": trips,
        "errors": errors,
        "edge": {"linear": hex(srgb_decode(edge)), "power": hex(srgb_decode(edge.next_up())), "want": hex(edge / 12.92)},
    })
}

fn neg(q: Quat) -> Quat {
    q.map(|c| -c)
}

fn table_rows() -> Vec<Value> {
    let mut rows = Vec::new();
    let zero3 = [0.0; 3];
    rows.push(row("deep_canvas_scene3d::geom::unit", "normalize of the zero vector", "zero", &[&zero3], None, &zero3, &deep_canvas_scene3d::geom::unit(zero3)));
    let zero2 = [0.0; 2];
    rows.push(row("deep_canvas_drawn::geometry::unit", "normalize of the zero vector", "zero", &[&zero2], None, &zero2, &deep_canvas_drawn::geometry::unit(zero2)));
    let zero4 = [0.0; 4];
    rows.push(row("deep_canvas_motion::quat::normalized", "normalize of the zero quaternion", "identity", &[&zero4], None, &quat::IDENTITY, &quat::normalized(zero4)));
    let raw = [2.0, 3.0, 4.0, 5.0];
    rows.push(row("deep_canvas_motion::quat::normalized", "normalize of (2, 3, 4, 5)", "length", &[&raw], None, &[], &quat::normalized(raw)));

    let q = quat::normalized(raw);
    let half = ops::rad(179.0) / 2.0;
    let turned: Quat = [0.0, ops::sin(half), 0.0, ops::cos(half)];
    let a = q;
    let b = quat::normalized([5.0, 2.0, 3.0, 4.0]);
    let r = ops::sqrt(0.5);
    type Slerp = fn(Quat, Quat, f64) -> Quat;
    let defs: [(&str, Slerp); 2] = [
        ("deep_canvas_motion::quat::slerp", quat::slerp),
        ("deep_canvas_motion::quat::blend(Arc::Short)", |a, b, w| quat::blend(Arc::Short, a, b, w)),
    ];
    for (def, slerp) in defs {
        for t in [0.0, 0.25, 0.5, 1.0] {
            rows.push(row(def, &format!("slerp between q and -q at t = {t}"), "q", &[&q, &neg(q)], Some(t), &q, &slerp(q, neg(q), t)));
        }
        for t in [0.0, 0.25, 0.5, 0.75, 1.0] {
            rows.push(row(def, &format!("slerp between rotations 179 degrees apart at t = {t}"), "unit", &[&quat::IDENTITY, &turned], Some(t), &[], &slerp(quat::IDENTITY, turned, t)));
        }
        rows.push(row(def, "three.js slerp a to b at t = 0 returns a", "oracle", &[&a, &b], Some(0.0), &a, &slerp(a, b, 0.0)));
        rows.push(row(def, "three.js slerp a to b at t = 1 returns b", "oracle", &[&a, &b], Some(1.0), &b, &slerp(a, b, 1.0)));
        let (x, z) = ([1.0, 0.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0]);
        rows.push(row(def, "three.js slerp x to z at t = 0.5", "oracle", &[&x, &z], Some(0.5), &[r, 0.0, r, 0.0], &slerp(x, z, 0.5)));
        let (up, down) = ([0.0, r, 0.0, r], [0.0, -r, 0.0, r]);
        rows.push(row(def, "three.js slerp +y to -y at t = 0.5 returns the identity", "oracle", &[&up, &down], Some(0.5), &quat::IDENTITY, &slerp(up, down, 0.5)));
    }
    rows
}

fn planted_normalize_dividing_by_length(a: [f64; 3]) -> [f64; 3] {
    let n = ops::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    a.map(|c| c / n)
}

fn planted_slerp_without_sign_alignment(a: Quat, b: Quat, w: f64) -> Quat {
    let cos = quat::dot(a, b).clamp(-1.0, 1.0);
    if cos > 1.0 - 1e-12 {
        return quat::normalized(std::array::from_fn(|k| a[k] + (b[k] - a[k]) * w));
    }
    let theta = ops::acos(cos);
    let (sa, sb, s) = (ops::sin((1.0 - w) * theta), ops::sin(w * theta), ops::sin(theta));
    quat::normalized(std::array::from_fn(|k| (a[k] * sa + b[k] * sb) / s))
}

fn planted_rows() -> Vec<Value> {
    let zero3 = [0.0; 3];
    let mut rows = vec![row("planted_normalize_dividing_by_length", "normalize of the zero vector", "zero", &[&zero3], None, &zero3, &planted_normalize_dividing_by_length(zero3))];
    let q = quat::normalized([2.0, 3.0, 4.0, 5.0]);
    for t in [0.0, 0.25, 0.5, 1.0] {
        rows.push(row("planted_slerp_without_sign_alignment", &format!("slerp between q and -q at t = {t}"), "q", &[&q, &neg(q)], Some(t), &q, &planted_slerp_without_sign_alignment(q, neg(q), t)));
    }
    rows
}

pub fn table() -> String {
    json!({"decode": decodes(), "rows": table_rows(), "planted": planted_rows()}).to_string()
}

static TABLE: OnceLock<String> = OnceLock::new();

#[no_mangle]
pub extern "C" fn table_ptr() -> usize {
    TABLE.get_or_init(table).as_ptr() as usize
}

#[no_mangle]
pub extern "C" fn table_len() -> usize {
    TABLE.get_or_init(table).len()
}
