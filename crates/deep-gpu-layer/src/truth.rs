use std::collections::BTreeMap;
use std::f64::consts::{PI, TAU};
use std::path::Path;

use deep_canvas::registry::Frame;
use deep_canvas_scene3d::light::{material, Material};
use deep_canvas_scene3d::look::Look3;
use deep_scene3d_render::colored::{self, shade_probe};
use deep_scene3d_render::path;
use serde_json::{json, Value};

use crate::{refused, App, Planted};

const DRAWS: u32 = 1 << 15;
const SMOOTHEST_IN_RASTER: f64 = 0.045;

fn half_vector_density(v: [f64; 3], l: [f64; 3], a: f64) -> f64 {
    let h = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
    let len = (h[0] * h[0] + h[1] * h[1] + h[2] * h[2]).sqrt();
    let across = (h[0] * h[0] + h[1] * h[1]) / (len * len);
    let nh = h[2] / len;
    let d = across + a * a * nh * nh;
    a * a * nh / (PI * d * d) / (2.0 * len)
}

struct Peak {
    alpha: f64,
    turned: bool,
}

impl Peak {
    fn faced(&self, l: [f64; 3]) -> [f64; 3] {
        let side = if self.turned { -1.0 } else { 1.0 };
        [side * l[0], side * l[1], l[2]]
    }
}

fn toward(v: [f64; 3], peaks: &[Peak]) -> (Vec<[f32; 4]>, Vec<f64>) {
    let mut to = Vec::new();
    let mut weights = Vec::new();
    for lobe in peaks.iter().map(Some).chain([None]) {
        for k in 0..DRAWS {
            let u = (f64::from(k) + 0.5) / f64::from(DRAWS);
            let (sin, cos) = (TAU * f64::from(k.reverse_bits()) / 4_294_967_296.0).sin_cos();
            let on_ring = |z: f64| [(1.0 - z * z).sqrt() * cos, (1.0 - z * z).sqrt() * sin, z];
            let l = match lobe {
                Some(peak) => {
                    let a = peak.alpha;
                    let h = on_ring(((1.0 - u) / (1.0 + (a * a - 1.0) * u)).sqrt());
                    let vh = v[0] * h[0] + v[1] * h[1] + v[2] * h[2];
                    peak.faced([0, 1, 2].map(|c| 2.0 * vh * h[c] - v[c]))
                }
                None => on_ring(u),
            };
            if l[2] <= 0.0 {
                continue;
            }
            let half = (peaks.iter()).map(|p| half_vector_density(v, p.faced(l), p.alpha));
            to.push([l[0] as f32, l[1] as f32, l[2] as f32, 0.0]);
            weights.push(1.0 / (f64::from(DRAWS) * (half.sum::<f64>() + 1.0 / TAU)));
        }
    }
    (to, weights)
}

fn read(params: &Value) -> Option<Material> {
    let described = json!({"kind": "material@1", "params": params});
    let item = json!({"material": "probe"});
    let look = Look3::from_roles(Default::default());
    material(&item, |_| Some(&described), &look, "probe").ok()?
}

pub(crate) fn albedo(app: &mut App, call: &Value) -> Value {
    let view = call["view"].as_f64().filter(|v| (0.0..90.0).contains(v));
    let (Some(m), Some(view)) = (read(&call["params"]), view) else {
        return refused(
            "bad_input",
            "material_albedo takes {params: a material@1's, view: degrees from the normal under 90}",
        );
    };
    if m.lobes.anisotropy != 0.0 {
        return refused(
            "bad_input",
            "material_albedo sums over directions about the normal, and a stretched highlight needs the part's tangent",
        );
    }
    let planted = match app.planted {
        Some(Planted::Named(n)) => Some(n),
        _ => None,
    };
    let mut rough = vec![m.roughness];
    if m.coat > 0.0 {
        rough.push(m.coat_roughness);
    }
    if m.lobes.flake_weight > 0.0 {
        rough.push(shade_probe::far_flake_roughness(&m));
    }
    if rough.iter().any(|r| *r < SMOOTHEST_IN_RASTER) {
        return refused(
            "bad_input",
            "material_albedo sums over directions, and a final draws a lobe under roughness 0.045 as a mirror or nearly one",
        );
    }
    let peak = |r: &f64, turned: bool| Peak {
        alpha: r * r,
        turned,
    };
    let mut peaks: Vec<Peak> = rough.iter().map(|r| peak(r, false)).collect();
    if m.lobes.retroreflection > 0.0 {
        peaks.push(peak(&m.roughness, true));
    }
    let eye = view.to_radians();
    let (to, weights) = toward([eye.sin(), 0.0, eye.cos()], &peaks);
    let v = path::view_of(view);
    let (raster, traced) = app.worker.run(move |state| {
        let device = state.gpu.device();
        let shaded = colored::Planted::of(planted);
        let bits = planted.map_or(0, path::planted_bits);
        (
            shade_probe::material_values(&device, &m, v, &to, shaded),
            path::material_values(&device, &m, v, &to, bits),
        )
    });
    let share = |values: &[[f32; 4]]| {
        [0, 1, 2].map(|c| {
            let lit = values.iter().zip(&weights);
            lit.map(|(f, w)| f64::from(f[c]) * w).sum::<f64>()
        })
    };
    json!({"raster": share(&raster), "traced": share(&traced)})
}

fn draw(files: &Value, ids: &[u32], picks: &BTreeMap<u32, String>) -> Option<Frame> {
    let shown = image::open(Path::new(files["frame"].as_str()?))
        .ok()?
        .into_rgba8();
    Some(Frame {
        size: [shown.width(), shown.height()],
        rgba: shown.into_raw(),
        linear: path::unpacked(&std::fs::read(files["linear"].as_str()?).ok()?),
        ids: ids.to_vec(),
        picks: picks.clone(),
        ..Default::default()
    })
}

pub(crate) fn noise(call: &Value) -> Value {
    let picks = call["picks"].as_object().into_iter().flatten();
    let picks = picks
        .filter_map(|(pick, id)| Some((pick.parse().ok()?, id.as_str()?.to_string())))
        .collect();
    let pass = call["ids"]
        .as_str()
        .and_then(|p| image::open(Path::new(p)).ok());
    let ids: Vec<u32> = pass.map_or_else(Vec::new, |p| path::unpacked(&p.into_rgba8().into_raw()));
    let [a, b] = [0, 1].map(|k| draw(&call["draws"][k], &ids, &picks));
    let (Some(a), Some(b)) = (a, b) else {
        return refused(
            "bad_input",
            "seed_noise takes {draws: two {frame: PNG, linear: f32 file}, ids: their ID pass, picks}",
        );
    };
    let read = deep_canvas_loop::noise::report(&Value::Null, call, &[a, b]);
    json!({"items": read.results})
}
