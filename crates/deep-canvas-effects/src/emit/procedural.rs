use deep_canvas::steps::procedural as pr;
use serde_json::{json, Value};

use super::{ident, key, lit, Sc, Step, Ty, CELLS, COLOR, W};

pub const FEATURE3: &str = "fn deep_feature3(seed: u32, c: vec3<i32>) -> vec3<f32> {
    let id = deep_hash1(deep_hash1(deep_hash1(deep_hash1(seed) ^ u32(c.x)) ^ u32(c.y)) ^ u32(c.z));
    return vec3<f32>(f32(deep_hash1(id ^ 0x9e3779b9u) >> 8u), f32(deep_hash1(id ^ 0x3c6ef372u) >> 8u), f32(deep_hash1(id ^ 0xdaa66d2bu) >> 8u)) * 5.9604645e-8;
}
";

const TRIG_FEATURE3: &str = "fn deep_feature3(seed: u32, c: vec3<i32>) -> vec3<f32> {
    let q = vec3<f32>(c) + f32(seed & 255u);
    return fract(sin(vec3<f32>(dot(q, vec3<f32>(12.9898, 78.233, 37.719)), dot(q, vec3<f32>(39.346, 11.135, 83.155)), dot(q, vec3<f32>(73.156, 52.235, 9.151)))) * 43758.5453);
}
";

pub const PROCEDURAL: &str = "fn deep_grad3(hs: u32, c: vec3<i32>, d: vec3<f32>) -> f32 {
    let h = deep_hash1(deep_hash1(deep_hash1(hs ^ u32(c.x)) ^ u32(c.y)) ^ u32(c.z));
    let g = vec3<f32>(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (1.0 / 512.0) - 1.0;
    return dot(g, d);
}
fn deep_corner3(hs: u32, c: vec3<i32>, f: vec3<f32>, o: vec3<i32>) -> f32 {
    return deep_grad3(hs, c + o, f - vec3<f32>(o));
}
fn deep_noise3d(p: vec3<f32>, seed: u32) -> f32 {
    let i = floor(p);
    let f = p - i;
    let c = vec3<i32>(i);
    let hs = deep_hash1(seed);
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let x00 = mix(deep_corner3(hs, c, f, vec3<i32>(0, 0, 0)), deep_corner3(hs, c, f, vec3<i32>(1, 0, 0)), u.x);
    let x10 = mix(deep_corner3(hs, c, f, vec3<i32>(0, 1, 0)), deep_corner3(hs, c, f, vec3<i32>(1, 1, 0)), u.x);
    let x01 = mix(deep_corner3(hs, c, f, vec3<i32>(0, 0, 1)), deep_corner3(hs, c, f, vec3<i32>(1, 0, 1)), u.x);
    let x11 = mix(deep_corner3(hs, c, f, vec3<i32>(0, 1, 1)), deep_corner3(hs, c, f, vec3<i32>(1, 1, 1)), u.x);
    return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}
fn deep_ridge(n: f32) -> f32 {
    let r = 1.0 - abs(n);
    return r * r;
}
fn deep_voronoi_to(k: i32, seed: u32, c: vec3<i32>, local: vec3<f32>) -> vec3<f32> {
    let o = vec3<i32>((k % 3) - 1, ((k / 3) % 3) - 1, (k / 9) - 1);
    return vec3<f32>(o) + deep_feature3(seed, c + o) - local;
}
fn deep_voronoi3d(p: vec3<f32>, seed: u32, feature: u32) -> f32 {
    let cell = floor(p);
    let local = p - cell;
    let c = vec3<i32>(cell);
    var f1 = 8.0;
    var f2 = 8.0;
    var to1 = vec3<f32>(0.0);
    var sm = 8.0;
    for (var k = 0; k < 27; k++) {
        let v = deep_voronoi_to(k, seed, c, local);
        let d = sqrt(dot(v, v));
        let t = clamp(0.5 + (sm - d), 0.0, 1.0);
        let h = t * t * (3.0 - 2.0 * t);
        sm = mix(sm, d, h) - 0.5 * h * (1.0 - h);
        if d < f1 {
            f2 = f1;
            f1 = d;
            to1 = v;
        } else if d < f2 {
            f2 = d;
        }
    }
    if feature == 0u {
        return f1;
    }
    if feature == 1u {
        return f2;
    }
    if feature == 2u {
        return sm;
    }
    var e = 8.0;
    for (var k = 0; k < 27; k++) {
        let v = deep_voronoi_to(k, seed, c, local);
        let perp = v - to1;
        let pp = dot(perp, perp);
        if pp > 1e-4 {
            e = min(e, dot((to1 + v) * 0.5, perp) / sqrt(pp));
        }
    }
    return e;
}
fn deep_brick3d(p: vec3<f32>, seed: u32) -> f32 {
    let row = floor(p.y * 2.0);
    let layer = floor(p.z * 2.0);
    let odd = ((i32(row) + i32(layer)) & 1) == 1;
    let x = p.x + select(0.0, 0.5, odd);
    let col = floor(x);
    let u = vec3<f32>(x - col, (p.y * 2.0 - row) * 0.5, (p.z * 2.0 - layer) * 0.5);
    let e3 = min(u, vec3<f32>(1.0, 0.5, 0.5) - u);
    let t = clamp((min(e3.x, min(e3.y, e3.z)) - 0.03) / 0.04, 0.0, 1.0);
    let id = deep_hash1(deep_hash1(deep_hash1(deep_hash1(seed) ^ u32(i32(col))) ^ u32(i32(row))) ^ u32(i32(layer)));
    return t * t * (3.0 - 2.0 * t) * (0.5 + 0.5 * f32(id >> 8u) * 5.9604645e-8);
}
fn deep_wave(w: f32, profile: u32) -> f32 {
    let t = fract(w);
    if profile == 1u {
        return t;
    }
    if profile == 2u {
        return 1.0 - abs(2.0 * t - 1.0);
    }
    return 0.5 + 0.5 * cos(6.2831855 * t - 3.1415927);
}
fn deep_texel_wrap(t: texture_2d<f32>, uv: vec2<f32>) -> vec4<f32> {
    let n = vec2<i32>(textureDimensions(t));
    let x = uv * vec2<f32>(n) - 0.5;
    let b = floor(x);
    let f = x - b;
    let i0 = ((vec2<i32>(b) % n) + n) % n;
    let i1 = (i0 + vec2<i32>(1)) % n;
    let c00 = textureLoad(t, i0, 0);
    let c10 = textureLoad(t, vec2<i32>(i1.x, i0.y), 0);
    let c01 = textureLoad(t, vec2<i32>(i0.x, i1.y), 0);
    let c11 = textureLoad(t, i1, 0);
    return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}
";

impl W<'_> {
    fn helpers(&mut self) {
        if !self.globals.contains("fn deep_feature3") {
            let feature = if self.options.voronoi_trig_hash {
                TRIG_FEATURE3
            } else {
                FEATURE3
            };
            self.globals.push_str(feature);
            self.globals.push_str(PROCEDURAL);
        }
    }

    pub(super) fn procedural(&mut self, id: &str, s: &Step, name: &str) -> bool {
        let f = |x: f64| lit(&json!(x), &Ty::F32);
        let v = ident(id);
        let p = || self.arg_as(s, "p", &Ty::V(Sc::F32, 3));
        let seed = || self.arg_as(s, "seed", &Ty::U32);
        let expr = match name {
            "cells" => {
                self.cells(id, s);
                return true;
            }
            "voronoi_3d" => {
                let feature = pr::Feature::parse(s.fields.get("feature")).expect("checked");
                format!("deep_voronoi3d({}, {}, {}u)", p(), seed(), feature.code())
            }
            "fbm_3d" | "ridge_3d" => {
                let o = crate::check::seeded_fields(s).expect("checked");
                let (p, seed) = (p(), seed());
                let (mut terms, mut amp, mut scale, mut norm) = (Vec::new(), 1.0, 1.0, 0.0);
                for k in 0..o.octaves {
                    let n = format!("deep_noise3d({p} * {}, {seed} + {k}u)", f(scale));
                    let n = if name == "ridge_3d" {
                        format!("deep_ridge({n})")
                    } else {
                        n
                    };
                    terms.push(format!("{} * {n}", f(amp)));
                    norm += amp;
                    amp *= o.gain;
                    scale *= o.lacunarity;
                }
                format!("({}) / {}", terms.join(" + "), f(norm))
            }
            "brick_3d" => format!("deep_brick3d({}, {})", p(), seed()),
            "wave_3d" => {
                let w = pr::wave_of(&|k| s.fields.get(k)).expect("checked");
                let axis = ["x", "y", "z"][w.axis];
                format!(
                    "deep_wave(({}).{axis} * {} + {}, {}u)",
                    p(),
                    f(w.scale),
                    f(w.phase),
                    w.profile
                )
            }
            "color_ramp" => {
                self.ramp(id, s);
                return true;
            }
            "triplanar_sample" => {
                self.triplanar(id, s);
                return true;
            }
            _ => return false,
        };
        self.helpers();
        self.line(&format!("let {v}: f32 = {expr};"));
        true
    }

    fn ramp(&mut self, id: &str, s: &Step) {
        let r = pr::ramp_of(s.fields.get("stops"), s.fields.get("space")).expect("checked");
        let stops = r.mixed();
        let v = ident(id);
        let x = self.arg_as(s, "x", &Ty::F32);
        let c = |c: &[f64; 4]| lit(&json!(c), &Ty::V(Sc::F32, 4));
        self.line(&format!("let {v}_x: f32 = {x};"));
        self.line(&format!("var {v}_c: vec4<f32> = {};", c(&stops[0].1)));
        for w in stops.windows(2) {
            let ((a, ca), (b, cb)) = (w[0], w[1]);
            let (a32, span) = (lit(&json!(a), &Ty::F32), lit(&json!(b - a), &Ty::F32));
            self.line(&format!(
                "{v}_c = select({v}_c, mix({}, {}, clamp(({v}_x - {a32}) / {span}, 0.0, 1.0)), {v}_x > {a32});",
                c(&ca),
                c(&cb)
            ));
        }
        if r.oklab {
            if !self.globals.contains("fn deep_to_hsl") {
                self.globals.push_str(COLOR);
            }
            self.line(&format!(
                "{v}_c = vec4<f32>(deep_from_oklab({v}_c.xyz), {v}_c.w);"
            ));
        }
        self.line(&format!("let {v}: vec4<f32> = {v}_c;"));
    }

    fn triplanar(&mut self, id: &str, s: &Step) {
        self.helpers();
        let tex = self.raw(s, "tex");
        let p = self.arg_as(s, "p", &Ty::V(Sc::F32, 3));
        let n = self.arg_as(s, "n", &Ty::V(Sc::F32, 3));
        let v = ident(id);
        self.line(&format!("let {v}_p: vec3<f32> = {p};"));
        self.line(&format!("let {v}_a: vec3<f32> = abs({n});"));
        self.line(&format!(
            "let {}: vec3<f32> = {v}_a / max({v}_a.x + {v}_a.y + {v}_a.z, {});",
            ident(&key(id, Some("weights"))),
            lit(&json!(pr::TRIPLANAR_FLOOR), &Ty::F32)
        ));
        let w = ident(&key(id, Some("weights")));
        self.line(&format!(
            "let {}: vec4<f32> = {w}.x * deep_texel_wrap({tex}, {v}_p.yz) + {w}.y * deep_texel_wrap({tex}, {v}_p.xz) + {w}.z * deep_texel_wrap({tex}, {v}_p.xy);",
            ident(&key(id, Some("color")))
        ));
    }

    fn cells(&mut self, id: &str, s: &Step) {
        if !self.globals.contains("fn deep_cells") {
            self.globals.push_str(CELLS);
        }
        let f = crate::check::seeded_fields(s).expect("checked");
        let (jitter, metric) = crate::check::cell_fields(s).expect("checked");
        let (p, n) = match self.arg_ty(s, "p") {
            Ty::V(_, 3) => (self.arg_as(s, "p", &Ty::V(Sc::F32, 3)), 3),
            _ => (
                format!(
                    "vec3<f32>({}, 0.0)",
                    self.arg_as(s, "p", &Ty::V(Sc::F32, 2))
                ),
                2,
            ),
        };
        let seed = self.arg_as(s, "seed", &Ty::U32);
        let all = ident(id);
        self.line(&format!(
            "let {all}: DeepCells = deep_cells({p}, {n}u, {seed}, {}, {}u, vec3<u32>({}u, {}u, {}u));",
            lit(&Value::from(jitter), &Ty::F32),
            metric.code(),
            f.period[0],
            f.period[1],
            f.period[2]
        ));
        let center = if n == 3 { "center" } else { "center.xy" };
        for (port, ty, field) in [
            ("f1", "f32", "f1"),
            ("f2", "f32", "f2"),
            ("id", "u32", "id"),
            (
                "center",
                if n == 3 { "vec3<f32>" } else { "vec2<f32>" },
                center,
            ),
        ] {
            self.line(&format!(
                "let {}: {ty} = {all}.{field};",
                ident(&key(id, Some(port)))
            ));
        }
    }
}
