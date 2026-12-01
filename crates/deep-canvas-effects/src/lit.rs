use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::shipped::{param, pass, texture, G};

pub const GROUND: &str = "lit.ground@1";
pub const FACE: &str = "lit.face@1";
pub const GLASS: &str = "lit.glass@1";
pub const NAMES: [&str; 3] = [GROUND, FACE, GLASS];

pub const LAMPS: usize = 4;
pub const SURFACES: usize = 32;
const HALF: usize = SURFACES / 2;

pub const MATERIALS: [&str; 4] = ["metal", "plastic", "glass", "paper"];

const KD: [f64; 4] = [0.8, 0.92, 0.95, 1.0];
const KS: [f64; 4] = [0.6, 0.3, 0.5, 0.03];
const SHINE: [f64; 4] = [40.0, 40.0, 120.0, 6.0];
const REFRACT_PT: f64 = 6.0;
const METAL_TINT: f64 = 0.3;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Lamp {
    Distant {
        direction: [f32; 3],
        spread_deg: f32,
        intensity: f32,
    },
    Pointer {
        height: f32,
        radius: f32,
        intensity: f32,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Light {
    pub scale: f32,
    pub origin: [f32; 2],
    pub ambient: f32,
    pub lamps: Vec<Lamp>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Surface {
    pub rect: [f32; 4],
    pub radius: f32,
    pub height: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Face {
    pub surface: Surface,
    pub fill: [f32; 4],
    pub material: usize,
    pub ink: [f32; 4],
    pub floor: f32,
    pub glare: bool,
    pub texts: [[f32; 4]; TEXTS],
    pub text_count: usize,
}

pub const TEXTS: usize = 4;
const TEXT_MARGIN: f64 = 2.0;
const TEXT_FEATHER: f64 = 14.0;

const POINTER: usize = 0;
const COMMON: usize = 8 + LAMPS * 6;

fn common(light: &Light) -> Vec<f32> {
    let mut out = vec![
        0.0,
        0.0,
        0.0,
        light.scale,
        light.origin[0],
        light.origin[1],
        light.ambient,
        light.lamps.len().min(LAMPS) as f32,
    ];
    for i in 0..LAMPS {
        out.extend(match light.lamps.get(i) {
            Some(Lamp::Distant {
                direction,
                spread_deg,
                intensity,
            }) => {
                let squares: f32 = direction.iter().map(|d| d * d).sum();
                let n = (deep_canvas::ops::sqrt(f64::from(squares)) as f32).max(1e-6);
                [
                    1.0,
                    direction[0] / n,
                    direction[1] / n,
                    direction[2] / n,
                    deep_canvas::ops::tan(f64::from(spread_deg.to_radians())) as f32,
                    *intensity,
                ]
            }
            Some(Lamp::Pointer {
                height,
                radius,
                intensity,
            }) => [2.0, 0.0, 0.0, *height, *radius, *intensity],
            None => [0.0; 6],
        });
    }
    out
}

pub fn ground_params(light: &Light, ground: [f32; 4], surfaces: &[Surface]) -> Vec<f32> {
    let mut out = common(light);
    out.extend(ground);
    out.push(surfaces.len().min(SURFACES) as f32);
    for s in surfaces.iter().take(SURFACES) {
        out.extend(s.rect);
        out.extend([s.radius, s.height]);
    }
    out
}

pub fn face_params(light: &Light, face: &Face) -> Vec<f32> {
    let mut out = common(light);
    out.extend(face.fill);
    out.extend(face.surface.rect);
    out.extend([
        face.surface.radius,
        face.surface.height,
        face.material as f32,
        f32::from(u8::from(face.glare)),
    ]);
    out.extend(face.ink);
    out.push(face.floor);
    out.push(0.0);
    out.push(face.text_count.min(TEXTS) as f32);
    for t in face.texts {
        out.extend(t);
    }
    out
}

pub fn excess(params: &[f32]) -> Vec<f32> {
    let mut p = params.to_vec();
    if let Some(h) = p.get_mut(COMMON + 17) {
        *h = 1.0;
    }
    p
}

pub fn point(params: &mut [f32], pointer: Option<[f32; 2]>) {
    if params.len() < COMMON {
        return;
    }
    let [x, y] = pointer.unwrap_or([0.0, 0.0]);
    params[POINTER] = f32::from(u8::from(pointer.is_some()));
    params[POINTER + 1] = x;
    params[POINTER + 2] = y;
}

pub fn pointer_lit(params: &[f32]) -> bool {
    params.get(POINTER).is_some_and(|on| *on > 0.5)
        && (0..LAMPS).any(|i| params.get(8 + i * 6) == Some(&2.0))
}

fn at(p: &[f32], i: usize) -> f64 {
    f64::from(p.get(i).copied().unwrap_or(0.0))
}

fn lamp_arrays(p: &[f32]) -> (Value, Value) {
    let on = at(p, POINTER) > 0.5;
    let (mut a, mut b) = (Vec::new(), Vec::new());
    for i in 0..LAMPS {
        let l = |k: usize| at(p, 8 + i * 6 + k);
        let kind = l(0);
        if kind == 2.0 {
            a.push(json!([at(p, POINTER + 1), at(p, POINTER + 2), l(3), l(4)]));
            b.push(json!([if on { 2.0 } else { 0.0 }, l(5), 0.0, 0.0]));
        } else {
            a.push(json!([l(1), l(2), l(3), l(4)]));
            b.push(json!([kind, l(5), 0.0, 0.0]));
        }
    }
    (Value::Array(a), Value::Array(b))
}

pub fn named(operator: &str, p: &[f32]) -> BTreeMap<String, Value> {
    let (lamp_a, lamp_b) = lamp_arrays(p);
    let mut out = BTreeMap::from([
        ("scale".to_string(), json!(at(p, 3))),
        ("origin".into(), json!([at(p, 4), at(p, 5)])),
        ("ambient".into(), json!(at(p, 6))),
        ("lamps".into(), json!(at(p, 7))),
        ("lamp_a".into(), lamp_a),
        ("lamp_b".into(), lamp_b),
    ]);
    let v4 = |i: usize| json!([at(p, i), at(p, i + 1), at(p, i + 2), at(p, i + 3)]);
    if operator == GROUND {
        out.insert("ground".into(), v4(COMMON));
        let count = at(p, COMMON + 4) as usize;
        out.insert("count".into(), json!(count.min(SURFACES)));
        let (mut rects, mut shapes) = (Vec::new(), Vec::new());
        for i in 0..SURFACES {
            let s = COMMON + 5 + i * 6;
            if i < count {
                rects.push(v4(s));
                shapes.push(json!([at(p, s + 4), at(p, s + 5), 1.0, 0.0]));
            } else {
                rects.push(json!([0.0, 0.0, 0.0, 0.0]));
                shapes.push(json!([0.0, 1.0, 0.0, 0.0]));
            }
        }
        out.insert("rects_a".into(), Value::Array(rects[..HALF].to_vec()));
        out.insert("rects_b".into(), Value::Array(rects[HALF..].to_vec()));
        out.insert("shapes_a".into(), Value::Array(shapes[..HALF].to_vec()));
        out.insert("shapes_b".into(), Value::Array(shapes[HALF..].to_vec()));
    } else {
        out.insert("fill".into(), v4(COMMON));
        out.insert("rect".into(), v4(COMMON + 4));
        out.insert("shape".into(), v4(COMMON + 8));
        out.insert("ink".into(), v4(COMMON + 12));
        out.insert("floor".into(), json!(at(p, COMMON + 16)));
        out.insert("hdr".into(), json!(at(p, COMMON + 17)));
        out.insert("text_count".into(), json!(at(p, COMMON + 18)));
        out.insert(
            "texts".into(),
            Value::Array((0..TEXTS).map(|k| v4(COMMON + 19 + k * 4)).collect()),
        );
    }
    out
}

fn f(g: &mut G, op: &str, x: &str) -> String {
    g.s(op, json!({"x": x}))
}

fn ab(g: &mut G, op: &str, a: &str, b: &str) -> String {
    g.s(op, json!({"a": a, "b": b}))
}

fn clamp(g: &mut G, x: &str, lo: f64, hi: f64) -> String {
    g.s("clamp@1", json!({"x": x, "lo": lo, "hi": hi}))
}

fn mix(g: &mut G, a: &str, b: &str, t: &str) -> String {
    g.s("mix@1", json!({"a": a, "b": b, "t": t}))
}

fn compose(g: &mut G, parts: &[&str]) -> String {
    let keys = ["x", "y", "z", "w"];
    let args: serde_json::Map<String, Value> = parts
        .iter()
        .zip(keys)
        .map(|(p, k)| (k.to_string(), json!(p)))
        .collect();
    g.s("compose@1", Value::Object(args))
}

fn sdf(g: &mut G, p: &str, rect: &str, r: &str) -> String {
    let xy = g.split(rect, "xy");
    let wh = g.split(rect, "zw");
    let half = g.mulk(&wh, 0.5);
    let c = g.add(&xy, &half);
    let d = g.sub(p, &c);
    let d = f(g, "abs@1", &d);
    let inner = g.sub(&half, r);
    let q = g.sub(&d, &inner);
    let zero = g.c(json!([0.0, 0.0]));
    let out = ab(g, "max@1", &q, &zero);
    let len = f(g, "length@1", &out);
    let qx = g.split(&q, "x");
    let qy = g.split(&q, "y");
    let m = ab(g, "max@1", &qx, &qy);
    let m = ab(g, "min@1", &m, "z0");
    let s = g.add(&len, &m);
    g.sub(&s, r)
}

fn gradient(g: &mut G, p: &str, rect: &str, r: &str) -> (String, String) {
    let xy = g.split(rect, "xy");
    let wh = g.split(rect, "zw");
    let half = g.mulk(&wh, 0.5);
    let c = g.add(&xy, &half);
    let d = g.sub(p, &c);
    let side = f(g, "sign@1", &d);
    let ad = f(g, "abs@1", &d);
    let inner = g.sub(&half, r);
    let q = g.sub(&ad, &inner);
    let zero = g.c(json!([0.0, 0.0]));
    let out = ab(g, "max@1", &q, &zero);
    let len = f(g, "length@1", &out);
    let safe = ab(g, "max@1", &len, "tiny");
    let round = g.div(&out, &safe);
    let round = g.mul(&round, &side);
    let qx = g.split(&q, "x");
    let qy = g.split(&q, "y");
    let wide = g.s("gt@1", json!({"a": qx, "b": qy}));
    let sx = g.split(&side, "x");
    let sy = g.split(&side, "y");
    let along_x = compose(g, &[&sx, "z0"]);
    let along_y = compose(g, &["z0", &sy]);
    let flat = g.select(&along_y, &along_x, &wide);
    let corner = g.s("gt@1", json!({"a": len, "b": 0.0}));
    let n = g.select(&flat, &round, &corner);
    (g.split(&n, "x"), g.split(&n, "y"))
}

fn near_text(g: &mut G, p: &str) -> String {
    let mut b = G::named("t");
    let r = b.s("index@1", json!({"a": "texts", "i": "k"}));
    let xy = b.split(&r, "xy");
    let wh = b.split(&r, "zw");
    let half = b.mulk(&wh, 0.5);
    let c = b.add(&xy, &half);
    let d = b.sub(p, &c);
    let d = f(&mut b, "abs@1", &d);
    let q = b.sub(&d, &half);
    let out = b.s("max@1", json!({"a": q, "b": [0.0, 0.0]}));
    let len = f(&mut b, "length@1", &out);
    let qx = b.split(&q, "x");
    let qy = b.split(&q, "y");
    let m = ab(&mut b, "max@1", &qx, &qy);
    let m = b.s("min@1", json!({"a": m, "b": 0.0}));
    let dist = b.add(&len, &m);
    b.named_step("nearest", "min@1", json!({"a": "nearest", "b": dist}));
    let rep = g.s(
        "repeat@1",
        json!({"count": "text_count", "index": "k", "accumulate": {
            "nearest": {"type": "f32", "init": 1e9},
        }, "body": b.done()}),
    );
    let nearest = format!("{rep}.nearest");
    let fade = g.s(
        "smoothstep@1",
        json!({"lo": TEXT_MARGIN, "hi": TEXT_FEATHER, "x": nearest}),
    );
    g.s("sub@1", json!({"a": 1.0, "b": fade}))
}

fn decode(g: &mut G, x: &str) -> String {
    let low = g.mulk(x, 1.0 / 12.92);
    let up = g.s("add@1", json!({"a": x, "b": 0.055}));
    let up = g.mulk(&up, 1.0 / 1.055);
    let up = g.s("pow@1", json!({"a": up, "b": [2.4, 2.4, 2.4]}));
    let cond = g.s("gt@1", json!({"a": x, "b": [0.04045, 0.04045, 0.04045]}));
    g.select(&low, &up, &cond)
}

fn encode(g: &mut G, x: &str) -> String {
    let x = clamp(g, x, 0.0, 1.0);
    let low = g.mulk(&x, 12.92);
    let up = g.s(
        "pow@1",
        json!({"a": x, "b": [1.0 / 2.4, 1.0 / 2.4, 1.0 / 2.4]}),
    );
    let up = g.mulk(&up, 1.055);
    let up = g.s("sub@1", json!({"a": up, "b": 0.055}));
    let cond = g.s(
        "gt@1",
        json!({"a": x, "b": [0.0031308, 0.0031308, 0.0031308]}),
    );
    g.select(&low, &up, &cond)
}

fn window_point(g: &mut G) -> String {
    let pix = g.s("pixel@1", json!({}));
    let pixf = g.convert(&pix, "vec2<f32>");
    let centre = g.s("add@1", json!({"a": pixf, "b": [0.5, 0.5]}));
    let pt = g.div(&centre, "scale");
    g.add(&pt, "origin")
}

fn onehot(g: &mut G, x: &str) -> String {
    let v = compose(g, &[x, x, x, x]);
    let hit = g.s("eq@1", json!({"a": v, "b": [0.0, 1.0, 2.0, 3.0]}));
    let zero = g.c(json!([0.0, 0.0, 0.0, 0.0]));
    let one = g.c(json!([1.0, 1.0, 1.0, 1.0]));
    g.select(&zero, &one, &hit)
}

fn weights(g: &mut G) -> String {
    let mut ws = Vec::new();
    for l in 0..LAMPS {
        let b = g.s("index@1", json!({"a": "lamp_b", "i": l}));
        let kind = g.split(&b, "x");
        let inten = g.split(&b, "y");
        let on = g.s("gt@1", json!({"a": kind, "b": 0.5}));
        let w = g.select("z0", &inten, &on);
        ws.push(w);
    }
    let parts: Vec<&str> = ws.iter().map(String::as_str).collect();
    compose(g, &parts)
}

fn lamp_term(g: &mut G, weights: &str, sum: &str) -> String {
    let wsum = ab(g, "dot@1", weights, "one4");
    let t = ab(g, "dot@1", weights, sum);
    let safe = ab(g, "max@1", &wsum, "tiny");
    let t = g.div(&t, &safe);
    let none = g.s("le@1", json!({"a": wsum, "b": 0.0}));
    g.select(&t, "z1", &none)
}

fn shared(g: &mut G) {
    g.named_step("z0", "const@1", json!({"value": 0.0}));
    g.named_step("z1", "const@1", json!({"value": 1.0}));
    g.named_step("tiny", "const@1", json!({"value": 1e-6}));
    g.named_step("one4", "const@1", json!({"value": [1.0, 1.0, 1.0, 1.0]}));
}

fn common_inputs() -> serde_json::Map<String, Value> {
    let arr = |n: &str, len: usize| {
        let d = Value::Array(vec![json!([0.0, 0.0, 0.0, 0.0]); len]);
        param(n, &format!("array<vec4<f32>, {len}>"), d, [-1e6, 1e6])
    };
    let mut m = serde_json::Map::new();
    m.insert(
        "scale".into(),
        param("scale", "f32", json!(1.0), [0.01, 64.0]),
    );
    m.insert(
        "origin".into(),
        param("origin", "vec2<f32>", json!([0.0, 0.0]), [-1e6, 1e6]),
    );
    m.insert(
        "ambient".into(),
        param("ambient", "f32", json!(0.0), [0.0, 1.0]),
    );
    m.insert("lamp_a".into(), arr("lamp_a", LAMPS));
    m.insert(
        "lamps".into(),
        param("lamps", "f32", json!(0.0), [0.0, LAMPS as f64]),
    );
    m.insert("lamp_b".into(), arr("lamp_b", LAMPS));
    m
}

pub fn ground() -> Value {
    let mut g = G::new();
    shared(&mut g);
    let p = window_point(&mut g);
    let mut c = G::named("c");
    let a = c.s("index@1", json!({"a": "lamp_a", "i": "l"}));
    let b = c.s("index@1", json!({"a": "lamp_b", "i": "l"}));
    let kind = c.split(&b, "x");
    let axy = c.split(&a, "xy");
    let az = c.split(&a, "z");
    let aw = c.split(&a, "w");
    let hz = c.div("bh", &az);
    let off = c.mul(&axy, &hz);
    let qd = c.add(&p, &off);
    let rd = c.mul("bh", &aw);
    let toward = c.sub(&axy, &p);
    let toward = c.mul(&toward, &hz);
    let qp = c.add(&p, &toward);
    let rp = c.mul(&aw, &hz);
    let pointer = c.s("gt@1", json!({"a": kind, "b": 1.5}));
    let q = c.select(&qd, &qp, &pointer);
    let rho = c.select(&rd, &rp, &pointer);
    let rho = c.s("max@1", json!({"a": rho, "b": 1e-4}));
    let sq = sdf(&mut c, &q, "brect", "br");
    let t = c.div(&sq, &rho);
    let t = clamp(&mut c, &t, -1.0, 1.0);
    let ac = f(&mut c, "acos@1", &t);
    let tt = c.mul(&t, &t);
    let rest = c.s("sub@1", json!({"a": 1.0, "b": tt}));
    let rest = ab(&mut c, "max@1", &rest, "z0");
    let root = f(&mut c, "sqrt@1", &rest);
    let tr = c.mul(&t, &root);
    let cov = c.sub(&ac, &tr);
    let cov = c.mulk(&cov, 1.0 / std::f64::consts::PI);
    let v = c.s("sub@1", json!({"a": 1.0, "b": cov}));
    let v = mix(&mut c, "z1", &v, "beff");
    let lf = c.convert("l", "f32");
    let hot = onehot(&mut c, &lf);
    let vv = compose(&mut c, &[&v, &v, &v, &v]);
    let step = mix(&mut c, "one4", &vv, &hot);
    c.named_step("v4", "mul@1", json!({"a": "v4", "b": step}));

    let mut b = G::named("b");
    let sixteen = b.ty(json!(HALF), "u32");
    let lo = b.s("lt@1", json!({"a": "i", "b": sixteen}));
    let fifteen = b.ty(json!(HALF - 1), "u32");
    let ia = ab(&mut b, "min@1", "i", &fifteen);
    let ib = ab(&mut b, "max@1", "i", &sixteen);
    let ib = b.sub(&ib, &sixteen);
    let ra = b.s("index@1", json!({"a": "rects_a", "i": ia}));
    let rb = b.s("index@1", json!({"a": "rects_b", "i": ib}));
    let sa = b.s("index@1", json!({"a": "shapes_a", "i": ia}));
    let sb = b.s("index@1", json!({"a": "shapes_b", "i": ib}));
    b.named_step("brect", "select@1", json!({"f": rb, "t": ra, "cond": lo}));
    let shape = b.select(&sb, &sa, &lo);
    b.named_step("br", "split@1", json!({"x": shape, "pick": "x"}));
    b.named_step("bh", "split@1", json!({"x": shape, "pick": "y"}));
    b.named_step("bon", "split@1", json!({"x": shape, "pick": "z"}));
    let s = sdf(&mut b, &p, "brect", "br");
    let inside = b.s("lt@1", json!({"a": s, "b": 0.0}));
    b.named_step(
        "beff",
        "select@1",
        json!({"f": "bon", "t": "z0", "cond": inside}),
    );
    let ss = b.mul(&s, &s);
    let hh = b.mul("bh", "bh");
    let den = b.add(&ss, &hh);
    let den = f(&mut b, "sqrt@1", &den);
    let den = b.s("max@1", json!({"a": den, "b": 1e-6}));
    let ratio = b.div(&s, &den);
    let fcontact = b.s("sub@1", json!({"a": 1.0, "b": ratio}));
    let fcontact = b.mulk(&fcontact, 0.5);
    let fcontact = b.mul(&fcontact, "beff");
    let open = b.s("sub@1", json!({"a": 1.0, "b": fcontact}));
    b.named_step("sky", "mul@1", json!({"a": "sky", "b": open}));
    let inner = b.s(
        "repeat@1",
        json!({"count": "lamps", "index": "l", "accumulate": {
            "v4": {"type": "vec4<f32>", "init": [1.0, 1.0, 1.0, 1.0]},
        }, "body": c.done()}),
    );
    let got = format!("{inner}.v4");
    b.named_step("vis", "mul@1", json!({"a": "vis", "b": got}));
    let rep = g.s(
        "repeat@1",
        json!({"count": "count", "index": "i", "accumulate": {
            "sky": {"type": "f32", "init": 1.0},
            "vis": {"type": "vec4<f32>", "init": [1.0, 1.0, 1.0, 1.0]},
        }, "body": b.done()}),
    );
    let w = weights(&mut g);
    let vis = format!("{rep}.vis");
    let lamps = lamp_term(&mut g, &w, &vis);
    let lit_share = g.s("sub@1", json!({"a": 1.0, "b": "ambient"}));
    let k = g.mul(&lit_share, &lamps);
    let sky = format!("{rep}.sky");
    let fill = g.mul("ambient", &sky);
    let k = g.add(&k, &fill);
    let rgb = g.split("ground", "xyz");
    let lin = decode(&mut g, &rgb);
    let shaded = g.mul(&lin, &k);
    let out = encode(&mut g, &shaded);
    let out = g.s("compose@1", json!({"x": out, "y": 1.0}));
    let mut inputs = common_inputs();
    inputs.insert(
        "ground".into(),
        param(
            "ground",
            "vec4<f32>",
            json!([1.0, 1.0, 1.0, 1.0]),
            [0.0, 1.0],
        ),
    );
    inputs.insert(
        "count".into(),
        param("count", "f32", json!(0.0), [0.0, SURFACES as f64]),
    );
    for (name, len) in [
        ("rects_a", HALF),
        ("rects_b", HALF),
        ("shapes_a", HALF),
        ("shapes_b", HALF),
    ] {
        let d = Value::Array(vec![json!([0.0, 0.0, 0.0, 0.0]); len]);
        inputs.insert(
            name.into(),
            param(name, &format!("array<vec4<f32>, {len}>"), d, [-1e6, 1e6]),
        );
    }
    pass(
        GROUND,
        "The lit ground: each lit surface's shadow from its rounded shape at its height, the look's lamps seen past its edge, with a contact term and an ambient share.",
        Value::Object(inputs),
        g,
        &out,
        json!("full"),
        6.0,
    )
}

fn keep(g: &mut G, v: &str) -> String {
    let weights = g.c(json!([0.2126, 0.7152, 0.0722]));
    let ink = g.split("ink", "xyz");
    let ia = g.split("ink", "w");
    let under = g.s("sub@1", json!({"a": 1.0, "b": ia}));
    let ink_lin = decode(g, &ink);
    let ink_lum = ab(g, "dot@1", &ink_lin, &weights);
    let dark_ink = g.s("lt@1", json!({"a": ink_lum, "b": 0.18}));
    let target = g.select("z0", "z1", &dark_ink);
    let need = g.mulk("floor", 1.04);
    let inked = g.mul(&ink, &ia);
    let ok = |g: &mut G, x: &str| -> String {
        let kept = g.mul(x, &under);
        let comp = g.add(&inked, &kept);
        let cl = decode(g, &comp);
        let cy = ab(g, "dot@1", &cl, &weights);
        let xl = decode(g, x);
        let xy = ab(g, "dot@1", &xl, &weights);
        let hi = ab(g, "max@1", &cy, &xy);
        let lo = ab(g, "min@1", &cy, &xy);
        let hi = g.s("add@1", json!({"a": hi, "b": 0.05}));
        let lo = g.s("add@1", json!({"a": lo, "b": 0.05}));
        let r = g.div(&hi, &lo);
        g.s("ge@1", json!({"a": r, "b": need}))
    };
    let toward = g.sub(&target, v);
    let fine = ok(g, v);
    let mut b = G::named("k");
    let mid = b.add("lo", "hi");
    let mid = b.mulk(&mid, 0.5);
    let step = b.mul(&toward, &mid);
    let xm = b.add(v, &step);
    let okm = ok(&mut b, &xm);
    b.named_step("hi", "select@1", json!({"f": "hi", "t": mid, "cond": okm}));
    b.named_step("lo", "select@1", json!({"f": mid, "t": "lo", "cond": okm}));
    let rep = g.s(
        "repeat@1",
        json!({"count": 8, "index": "j", "accumulate": {
            "lo": {"type": "f32", "init": 0.0},
            "hi": {"type": "f32", "init": 1.0},
        }, "body": b.done(), "stop_if": fine}),
    );
    let hi = format!("{rep}.hi");
    let step = g.mul(&toward, &hi);
    let moved = g.add(v, &step);
    g.select(&moved, v, &fine)
}

pub fn face(glass: bool) -> Value {
    let mut g = G::new();
    shared(&mut g);
    let p = window_point(&mut g);
    let r = g.split("shape", "x");
    let h = g.split("shape", "y");
    let m = g.split("shape", "z");
    let glare = g.split("shape", "w");
    let s = sdf(&mut g, &p, "rect", &r);
    let edge = g.mul(&s, "scale");
    let alpha = g.s("sub@1", json!({"a": 0.5, "b": edge}));
    let alpha = clamp(&mut g, &alpha, 0.0, 1.0);
    let (gx, gy) = gradient(&mut g, &p, "rect", &r);
    let twice = g.mulk(&h, 2.0);
    let bevel = ab(&mut g, "min@1", &r, &twice);
    let bevel = g.s("max@1", json!({"a": bevel, "b": 1.0}));
    let depth = g.s("neg@1", json!({"x": s}));
    let depth = g.div(&depth, &bevel);
    let depth = clamp(&mut g, &depth, 0.0, 1.0);
    let rim = g.s("sub@1", json!({"a": 1.0, "b": depth}));
    let tilt = g.mul(&rim, &rim);
    let tilt = g.mulk(&tilt, 1.5);
    let nx = g.mul(&gx, &tilt);
    let ny = g.mul(&gy, &tilt);
    let n = compose(&mut g, &[&nx, &ny, "z1"]);
    g.named_step("fn", "normalize@1", json!({"x": n}));
    let hot = onehot(&mut g, &m);
    let shine_c = g.c(json!(SHINE));
    g.named_step("shine", "dot@1", json!({"a": hot, "b": shine_c}));
    let kd_c = g.c(json!(KD));
    let kd = ab(&mut g, "dot@1", &hot, &kd_c);
    let ks_c = g.c(json!(KS));
    let ks = ab(&mut g, "dot@1", &hot, &ks_c);
    let metal = g.split(&hot, "x");

    let mut b = G::named("b");
    let a = b.s("index@1", json!({"a": "lamp_a", "i": "l"}));
    let lb = b.s("index@1", json!({"a": "lamp_b", "i": "l"}));
    let kind = b.split(&lb, "x");
    let inten = b.split(&lb, "y");
    let on = b.s("gt@1", json!({"a": kind, "b": 0.5}));
    let w = b.select("z0", &inten, &on);
    let axyz = b.split(&a, "xyz");
    let axyz = b.s("add@1", json!({"a": axyz, "b": [0.0, 0.0, 1e-6]}));
    let ld = f(&mut b, "normalize@1", &axyz);
    let axy = b.split(&a, "xy");
    let az = b.split(&a, "z");
    let dxy = b.sub(&axy, &p);
    let dz = b.sub(&az, &h);
    let dz = b.s("max@1", json!({"a": dz, "b": 1.0}));
    let lp = compose(&mut b, &[&dxy, &dz]);
    let lp = f(&mut b, "normalize@1", &lp);
    let pointer = b.s("gt@1", json!({"a": kind, "b": 1.5}));
    let l = b.select(&ld, &lp, &pointer);
    let dif = ab(&mut b, "dot@1", "fn", &l);
    let dif = ab(&mut b, "max@1", &dif, "z0");
    let up = b.s("add@1", json!({"a": l, "b": [0.0, 0.0, 1.0]}));
    let half = f(&mut b, "normalize@1", &up);
    let nh = ab(&mut b, "dot@1", "fn", &half);
    let nh = ab(&mut b, "max@1", &nh, "z0");
    let sp = b.s("pow@1", json!({"a": nh, "b": "shine"}));
    let wd = b.mul(&w, &dif);
    b.named_step("dsum", "add@1", json!({"a": "dsum", "b": wd}));
    b.named_step("wsum", "add@1", json!({"a": "wsum", "b": w}));
    let ws = b.mul(&w, &sp);
    b.named_step("ssum", "add@1", json!({"a": "ssum", "b": ws}));
    let rep = g.s(
        "repeat@1",
        json!({"count": "lamps", "index": "l", "accumulate": {
            "dsum": {"type": "f32", "init": 0.0},
            "wsum": {"type": "f32", "init": 0.0},
            "ssum": {"type": "f32", "init": 0.0},
        }, "body": b.done()}),
    );
    let (dsum, wsum, ssum) = (
        format!("{rep}.dsum"),
        format!("{rep}.wsum"),
        format!("{rep}.ssum"),
    );
    let safe = ab(&mut g, "max@1", &wsum, "tiny");
    let d = g.div(&dsum, &safe);
    let none = g.s("le@1", json!({"a": wsum, "b": 0.0}));
    let d = g.select(&d, "z1", &none);
    let lit_share = g.s("sub@1", json!({"a": 1.0, "b": "ambient"}));
    let d = g.mul(&lit_share, &d);
    let light = g.add("ambient", &d);
    let fill = g.split("fill", "xyz");
    let albedo = decode(&mut g, &fill);
    let base = if glass {
        let size = g.s("screen_size@1", json!({}));
        let pix = g.s("pixel@1", json!({}));
        let pixf = g.convert(&pix, "vec2<f32>");
        let centre = g.s("add@1", json!({"a": pixf, "b": [0.5, 0.5]}));
        let nxy = g.split("fn", "xy");
        let bend = g.mul(&nxy, "scale");
        let bend = g.mulk(&bend, -REFRACT_PT);
        let at = g.add(&centre, &bend);
        let uv = g.div(&at, &size);
        let seen = g.sample("src", &uv);
        let seen = g.split(&seen, "xyz");
        let seen = decode(&mut g, &seen);
        let tint = g.c(json!(0.15));
        mix(&mut g, &seen, &albedo, &tint)
    } else {
        albedo.clone()
    };
    let diffuse = g.mul(&base, &kd);
    let diffuse = g.mul(&diffuse, &light);
    let top = g.split("rect", "y");
    let tall = g.split("rect", "w");
    let py = g.split(&p, "y");
    let down = g.sub(&py, &top);
    let down = g.div(&down, &tall);
    let down = clamp(&mut g, &down, 0.0, 1.0);
    let sheen = g.s("mix@1", json!({"a": 1.1, "b": 0.75, "t": down}));
    let sheen = mix(&mut g, "z1", &sheen, &metal);
    let diffuse = g.mul(&diffuse, &sheen);
    let white = g.c(json!([1.0, 1.0, 1.0]));
    let tint = g.mulk(&metal, METAL_TINT);
    let spec_color = mix(&mut g, &white, &albedo, &tint);
    let spec = g.mul(&spec_color, &ks);
    let spec = g.mul(&spec, &ssum);
    let mut color = g.add(&diffuse, &spec);
    if glass {
        let nz = g.split("fn", "z");
        let edge_light = g.s("sub@1", json!({"a": 1.0, "b": nz}));
        let edge_light = g.mul(&edge_light, &edge_light);
        let edge_light = g.mulk(&edge_light, 0.4);
        color = g.add(&color, &edge_light);
    }
    let glaring = g.s("gt@1", json!({"a": glare, "b": 0.5}));
    let is_metal = g.s("gt@1", json!({"a": metal, "b": 0.5}));
    let glaring = g.s("and@1", json!({"a": glaring, "b": is_metal}));
    let color = g.select(&color, &white, &glaring);
    let srgb = encode(&mut g, &color);
    let kept = keep(&mut g, &srgb);
    let near = near_text(&mut g, &p);
    let kept = mix(&mut g, &srgb, &kept, &near);
    let kept = g.select(&kept, &srgb, &glaring);
    let pre = g.mul(&kept, &alpha);
    let sdr = g.s("compose@1", json!({"x": pre, "y": alpha}));
    let over = g.sub(&color, &white);
    let over = g.s("max@1", json!({"a": over, "b": [0.0, 0.0, 0.0]}));
    let over = g.mul(&over, &alpha);
    let excess = g.s("compose@1", json!({"x": over, "y": 0.0}));
    let hdr = g.s("gt@1", json!({"a": "hdr", "b": 0.5}));
    let out = g.select(&sdr, &excess, &hdr);
    let mut inputs = common_inputs();
    for (name, d) in [
        ("fill", json!([1.0, 1.0, 1.0, 1.0])),
        ("rect", json!([0.0, 0.0, 1.0, 1.0])),
        ("shape", json!([0.0, 1.0, 1.0, 0.0])),
        ("ink", json!([0.0, 0.0, 0.0, 1.0])),
    ] {
        inputs.insert(name.into(), param(name, "vec4<f32>", d, [-1e6, 1e6]));
    }
    inputs.insert(
        "floor".into(),
        param("floor", "f32", json!(4.5), [1.0, 21.0]),
    );
    inputs.insert("hdr".into(), param("hdr", "f32", json!(0.0), [0.0, 1.0]));
    inputs.insert(
        "text_count".into(),
        param("text_count", "f32", json!(0.0), [0.0, TEXTS as f64]),
    );
    inputs.insert(
        "texts".into(),
        param(
            "texts",
            &format!("array<vec4<f32>, {TEXTS}>"),
            Value::Array(vec![json!([0.0, 0.0, 0.0, 0.0]); TEXTS]),
            [-1e6, 1e6],
        ),
    );
    if glass {
        inputs.insert("src".into(), texture("core", "color", "texture"));
    }
    pass(
        if glass { GLASS } else { FACE },
        "A lit surface's face: its material under the look's lamps, a rounded edge that turns toward them, and the text ink kept at its floor.",
        Value::Object(inputs),
        g,
        &out,
        json!("full"),
        8.0,
    )
}

pub fn graph(name: &str) -> Option<Value> {
    match name {
        GROUND => Some(ground()),
        FACE => Some(face(false)),
        GLASS => Some(face(true)),
        _ => None,
    }
}

pub fn excess_on_cpu(params: &[f32], size: [u32; 2]) -> Result<Vec<[f64; 4]>, String> {
    let op = crate::graph::read(&face(false)).map_err(|e| format!("{e:?}"))?;
    let checked = crate::check::check(&op).map_err(|e| format!("{e:?}"))?;
    let named = named(FACE, &excess(params));
    let env = crate::interp::Env {
        t: 0.0,
        seed: 0,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs: crate::interp::inputs(&checked, &named, &BTreeMap::new()),
        textures: BTreeMap::new(),
        normals: [[0.0; 3]; 3],
    };
    Ok(crate::interp::pass(&checked, &env, size)?.px)
}
