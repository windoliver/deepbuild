use std::sync::Arc;

use deep_canvas_marks::finish::{self, ToneMap};
use deep_canvas_scene3d::atmosphere::Atmosphere;
use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::lod::{self, Level, Lod};
use deep_canvas_scene3d::scene::Camera;
use deep_gpu::device::{Backend, Gpu};
use serde_json::{json, Map, Value};

use crate::hub::Call;

pub mod imported;

const AGX: ToneMap = ToneMap::Agx {
    white: 16.29,
    contrast: 1.25,
};

pub fn call(c: &Map<String, Value>) -> Option<Call> {
    if c.get("call").and_then(Value::as_str) == Some("imported") {
        return imported::call(c);
    }
    let inputs = c.get("inputs")?.as_array()?.iter();
    Some(Call::Formula(
        c.get("name")?.as_str()?.to_string(),
        inputs
            .map(|i| i.as_array()?.iter().map(Value::as_f64).collect())
            .collect::<Option<_>>()?,
    ))
}

pub fn answer(call: &Call) -> Value {
    match call {
        Call::Formula(name, inputs) => reply(name, inputs),
        Call::Imported(asked) => imported::reply(asked),
        _ => Value::Null,
    }
}

pub fn reply(name: &str, inputs: &[Vec<f64>]) -> Value {
    if name == "ltc-edge" {
        return edge_integrals(inputs);
    }
    let Some(each) = scalar(name) else {
        return json!({"ok": false, "code": "unknown_formula", "name": name});
    };
    match inputs.iter().map(|i| each(i)).collect::<Option<Vec<_>>>() {
        Some(outputs) => json!({"ok": true, "outputs": outputs}),
        None => json!({"ok": false, "code": "bad_input", "name": name}),
    }
}

type Each = fn(&[f64]) -> Option<Vec<f64>>;

fn scalar(name: &str) -> Option<Each> {
    Some(match name {
        "exposure" => |i| Some(vec![finish::exposure_scale(*i.first()?)]),
        "agx" => |i| match *i {
            [x, white, contrast] => Some(vec![finish::agx_curve(x, white, contrast)]),
            _ => None,
        },
        "neutral" => |i| Some(finish::neutral(rgb(i)?).to_vec()),
        "tone" => |i| Some(finish::tone(AGX, rgb(i)?).to_vec()),
        "cascade" => |i| match *i {
            [near, far, count, lambda] if count >= 1.0 => Some(
                deep_scene3d_render::shadow::splits(near, far, count as u32, lambda),
            ),
            _ => None,
        },
        "lod-error" => lod_level,
        "atmosphere" => |i| match *i {
            [altitude, mu] => Some(
                Atmosphere::default()
                    .transmittance_to_top(altitude, mu)
                    .to_vec(),
            ),
            _ => None,
        },
        _ => return None,
    })
}

fn rgb(i: &[f64]) -> Option<[f64; 3]> {
    i.try_into().ok()
}

fn lod_level(i: &[f64]) -> Option<Vec<f64>> {
    let [depth, focal, scale, extent, lod_px, ref errors @ ..] = *i else {
        return None;
    };
    let camera = Camera {
        size: [1000.0, 1000.0],
        eye: [0.0; 3],
        target: [0.0, 0.0, -1.0],
        right: [1.0, 0.0, 0.0],
        up: [0.0, 1.0, 0.0],
        forward: [0.0, 0.0, -1.0],
        perspective: true,
        scale: focal,
        centre: [500.0, 500.0],
        roll: [0.0, 0.0],
        near: 0.01,
        far: f64::INFINITY,
        mapping: Default::default(),
        leaves_out: None,
    };
    let model = [
        [scale, 0.0, 0.0, 0.0],
        [0.0, scale, 0.0, 0.0],
        [0.0, 0.0, scale, -depth],
    ];
    let lod = Lod {
        bands: Vec::new(),
        margin: 0.0,
        bounds: [[-0.5; 3], [0.5; 3]],
        levels: errors
            .iter()
            .map(|&error| Level {
                mesh: Arc::new(Mesh::default()),
                hash: 0,
                error,
            })
            .collect(),
        extent,
        lod_px,
        proxy: None,
        proxy_source: None,
        proxy_mesh: None,
        tile: None,
    };
    let errors = lod::errors_px(&camera, &model, &lod);
    Some(vec![lod::level_at(&errors, lod_px) as f64])
}

fn edge_integrals(inputs: &[Vec<f64>]) -> Value {
    let cases: Option<Vec<[f32; 15]>> = inputs
        .iter()
        .map(|i| {
            let v: [f64; 15] = i.as_slice().try_into().ok()?;
            Some(v.map(|x| x as f32))
        })
        .collect();
    let Some(cases) = cases else {
        return json!({"ok": false, "code": "bad_input", "name": "ltc-edge"});
    };
    let gpu = match Gpu::open(Backend::Gpu) {
        Ok(gpu) => gpu,
        Err(reason) => {
            return json!({"ok": false, "code": "no_gpu_adapter", "name": "ltc-edge", "reason": reason})
        }
    };
    let device = gpu.device();
    match deep_scene3d_render::area::edge_integrals(&device, &cases) {
        Some(out) => {
            json!({"ok": true, "adapter": device.name, "outputs": out.iter().map(|v| [f64::from(*v)]).collect::<Vec<_>>()})
        }
        None => {
            json!({"ok": false, "code": "no_readback", "name": "ltc-edge", "adapter": device.name})
        }
    }
}
