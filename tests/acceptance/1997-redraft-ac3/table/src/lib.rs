use std::collections::BTreeMap;
use std::sync::OnceLock;

use deep_canvas::camera::screen_basis;
use deep_canvas::color;
use deep_canvas::ops;
use deep_canvas_marks::finish;
use deep_canvas_motion::quat::{self, Quat};
use deep_canvas_scene3d::geom;
use deep_canvas_scene3d::light;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::sky;
use serde_json::{json, Value};

pub fn canonical(x: f64) -> String {
    if x.is_nan() {
        "nan".to_string()
    } else if x == f64::INFINITY {
        "+inf".to_string()
    } else if x == f64::NEG_INFINITY {
        "-inf".to_string()
    } else {
        format!("{:016x}", x.to_bits())
    }
}

struct Table {
    lines: Vec<String>,
}

impl Table {
    fn row(&mut self, definition: &str, row: &str, values: &[f64]) {
        let shown: Vec<String> = values.iter().map(|v| canonical(*v)).collect();
        self.lines.push(format!("{definition}\t{row}\t{}", shown.join(",")));
    }

    fn refused(&mut self, definition: &str, row: &str, why: &str) {
        self.lines.push(format!("{definition}\t{row}\trefused {why}"));
    }
}

fn code(c: u32) -> f64 {
    f64::from(c) / 255.0
}

fn decode_rows(t: &mut Table, name: &str, decode: fn(f64) -> f64, encode: fn(f64) -> f64) {
    for c in 0..256u32 {
        t.row(&format!("{name}.decode"), &format!("code {c}"), &[decode(code(c))]);
    }
    t.row(&format!("{name}.decode"), "0.04045", &[decode(0.04045), 0.04045 / 12.92]);
    for c in 0..256u32 {
        let back = encode(decode(code(c)));
        t.row(&format!("{name}.encode"), &format!("decode code {c}"), &[back, back * 255.0]);
    }
}

fn light_rows(t: &mut Table) {
    let mat = json!({ "kind": "material@1", "params": { "base_color": "probe" } });
    let item = json!({ "material": "m" });
    for c in 0..256u32 {
        let byte = c as u8;
        let look = Look3::from_roles(BTreeMap::from([("probe".to_string(), [byte, byte, byte])]));
        let named = |n: &str| (n == "m").then_some(&mat);
        match light::material(&item, named, &look, "probe") {
            Ok(Some(m)) => t.row("deep-canvas-scene3d.light.base_color", &format!("code {c}"), &m.base[..3]),
            Ok(None) => t.refused("deep-canvas-scene3d.light.base_color", &format!("code {c}"), "none"),
            Err(r) => t.refused("deep-canvas-scene3d.light.base_color", &format!("code {c}"), &format!("{} {}", r.code, r.path)),
        }
    }
}

fn sky_rows(t: &mut Table) {
    let look = Look3::from_roles(BTreeMap::new());
    for c in 0..256u32 {
        let params = json!({ "top": format!("#{c:02x}{c:02x}{c:02x}") });
        match sky::parse("probe", &params, &look, None) {
            Ok(s) => t.row("deep-canvas-scene3d.sky.top", &format!("code {c}"), &s.top),
            Err(r) => t.refused("deep-canvas-scene3d.sky.top", &format!("code {c}"), &format!("{} {}", r.code, r.path)),
        }
    }
}

fn vector_rows(t: &mut Table) {
    let vectors: [(&str, [f64; 3]); 5] = [
        ("zero", [0.0, 0.0, 0.0]),
        ("3 4 0", [3.0, 4.0, 0.0]),
        ("1e-300 0 0", [1e-300, 0.0, 0.0]),
        ("straight down", [0.0, -1.0, 0.0]),
        ("1 2 3", [1.0, 2.0, 3.0]),
    ];
    for (row, v) in vectors {
        t.row("deep-canvas-scene3d.geom.unit", row, &geom::unit(v));
        let (right, up) = screen_basis(v);
        t.row("deep-canvas.camera.screen_basis", row, &[right, up].concat());
    }
    let quats: [(&str, Quat); 3] = [
        ("zero", [0.0, 0.0, 0.0, 0.0]),
        ("1 2 3 4", [1.0, 2.0, 3.0, 4.0]),
        ("1e-300 0 0 0", [1e-300, 0.0, 0.0, 0.0]),
    ];
    for (row, q) in quats {
        t.row("deep-canvas-motion.quat.normalized", row, &quat::normalized(q));
    }
}

fn about(axis: [f64; 3], degrees: f64) -> Quat {
    let n = ops::sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]);
    let half = ops::rad(degrees) / 2.0;
    let s = ops::sin(half) / n;
    [axis[0] * s, axis[1] * s, axis[2] * s, ops::cos(half)]
}

fn slerp_rows(t: &mut Table) {
    let q = about([1.0, 2.0, 3.0], 30.0);
    let minus = q.map(|c| -c);
    for w in [0.0, 0.25, 0.5, 1.0] {
        t.row("deep-canvas-motion.quat.slerp", &format!("q to -q at {w}"), &quat::slerp(q, minus, w));
    }
    let a = quat::IDENTITY;
    let b = about([0.0, 1.0, 0.0], 179.0);
    for w in [0.0, 0.25, 0.5, 0.75, 1.0] {
        let r = quat::slerp(a, b, w);
        let length = ops::sqrt(quat::dot(r, r));
        t.row("deep-canvas-motion.quat.slerp", &format!("179 degrees apart at {w}"), &[r.as_slice(), &[length]].concat());
    }
}

pub fn arch() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "aarch64"
    } else if cfg!(target_arch = "x86_64") {
        "x86_64"
    } else if cfg!(target_arch = "wasm32") {
        "wasm32"
    } else {
        "other"
    }
}

pub fn table() -> String {
    let mut t = Table { lines: Vec::new() };
    decode_rows(&mut t, "deep-canvas.color", color::srgb_decode, color::srgb_encode);
    decode_rows(&mut t, "deep-canvas-marks.finish", finish::srgb_decode, finish::srgb_encode);
    light_rows(&mut t);
    sky_rows(&mut t);
    vector_rows(&mut t);
    slerp_rows(&mut t);
    let head: Value = json!({ "arch": arch(), "rows": t.lines.len() });
    format!("{head}\n{}\n", t.lines.join("\n"))
}

static TABLE: OnceLock<String> = OnceLock::new();

#[no_mangle]
pub extern "C" fn acceptance_table_ptr() -> *const u8 {
    TABLE.get_or_init(table).as_ptr()
}

#[no_mangle]
pub extern "C" fn acceptance_table_len() -> usize {
    TABLE.get_or_init(table).len()
}
