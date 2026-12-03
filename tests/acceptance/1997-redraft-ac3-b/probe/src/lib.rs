use deep_canvas::{color, ops};
use deep_canvas_motion::quat::{self, Quat};
use deep_canvas_scene3d::geom;

fn reading(v: f64) -> String {
    if v.is_nan() {
        "nan".to_string()
    } else if v == f64::INFINITY {
        "+inf".to_string()
    } else if v == f64::NEG_INFINITY {
        "-inf".to_string()
    } else {
        format!("{:016x}", v.to_bits())
    }
}

fn row(out: &mut String, name: &str, values: &[f64]) {
    out.push_str(name);
    for v in values {
        out.push(' ');
        out.push_str(&reading(*v));
    }
    out.push('\n');
}

fn about(axis: [f64; 3], degrees: f64) -> Quat {
    let n = ops::sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]);
    let half = ops::rad(degrees) / 2.0;
    let s = ops::sin(half) / n;
    [axis[0] * s, axis[1] * s, axis[2] * s, ops::cos(half)]
}

fn length(q: Quat) -> f64 {
    ops::sqrt(quat::dot(q, q))
}

pub fn table() -> String {
    let mut out = String::new();
    row(&mut out, "quat.normalized zero", &quat::normalized([0.0; 4]));
    row(&mut out, "geom.unit zero", &geom::unit([0.0; 3]));
    for (label, axis, degrees) in [("z30", [0.0, 0.0, 1.0], 30.0), ("xyz70", [1.0, 2.0, 3.0], 70.0)] {
        let q = about(axis, degrees);
        let minus = q.map(|c| -c);
        for t in [0.0, 0.25, 0.5, 1.0] {
            row(&mut out, &format!("quat.slerp {label} -{label} t={t}"), &quat::slerp(q, minus, t));
        }
    }
    for (label, a, b) in [
        ("identity z179", quat::IDENTITY, about([0.0, 0.0, 1.0], 179.0)),
        ("x10 x189", about([1.0, 0.0, 0.0], 10.0), about([1.0, 0.0, 0.0], 189.0)),
        ("xyz0 xyz179", quat::IDENTITY, about([1.0, 2.0, 3.0], 179.0)),
    ] {
        for t in [0.25, 0.5, 0.75] {
            let s = quat::slerp(a, b, t);
            row(&mut out, &format!("quat.slerp {label} t={t}"), &[s[0], s[1], s[2], s[3], length(s)]);
        }
    }
    row(
        &mut out,
        "srgb_decode 0.04045",
        &[color::srgb_decode(0.04045), deep_canvas_marks::finish::srgb_decode(0.04045), 0.04045 / 12.92],
    );
    for code in 0..256u32 {
        let encoded = code as f64 / 255.0;
        let core = color::srgb_decode(encoded);
        let finish = deep_canvas_marks::finish::srgb_decode(encoded);
        row(
            &mut out,
            &format!("srgb code={code}"),
            &[core, finish, color::srgb_encode(core), deep_canvas_marks::finish::srgb_encode(finish)],
        );
    }
    out
}

static TABLE: std::sync::OnceLock<String> = std::sync::OnceLock::new();

#[no_mangle]
pub extern "C" fn table_ptr() -> *const u8 {
    TABLE.get_or_init(table).as_ptr()
}

#[no_mangle]
pub extern "C" fn table_len() -> usize {
    TABLE.get_or_init(table).len()
}
