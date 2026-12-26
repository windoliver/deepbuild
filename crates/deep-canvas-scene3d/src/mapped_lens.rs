use deep_canvas::camera::{length, Spec, Vec3};
use deep_canvas::kinds::with_defaults;
use deep_canvas::lens::{Mapping, WIDEST_CORNER};
use deep_canvas::ops::sqrt;
use deep_canvas::registry::Raised;
use serde_json::{Map, Value};

use crate::geom::sub;
use crate::lens::Optics;
use crate::scene::{has, holds_nothing_3d, num, Camera, Refused};

const FRAME: [f64; 2] = [1920.0, 1080.0];

pub(crate) struct Unfit {
    pub field: &'static str,
    actual: Option<Value>,
    what: String,
}

fn corner_past(mapping: Mapping, fov: f64, size: [f64; 2]) -> Option<Unfit> {
    let corner = mapping.corner(fov, size);
    (corner.is_nan() || corner > WIDEST_CORNER).then(|| Unfit {
        field: "fov",
        actual: Some(fov.into()),
        what: format!(
            "fov {fov:.1}° through a {} lens puts the frame's corner {corner:.1}° off axis, past the {WIDEST_CORNER}° a mapped lens takes",
            mapping.name()
        ),
    })
}

pub(crate) fn unfit(
    params: &Map<String, Value>,
    optics: &Optics,
    fov: f64,
    size: [f64; 2],
) -> Option<Unfit> {
    let mapping = optics.mapping;
    if !mapping.bends() {
        return None;
    }
    let name = mapping.name();
    let projection = params.get("projection").and_then(Value::as_str);
    if let Some(projection) = projection.filter(|p| *p != "perspective") {
        return Some(Unfit {
            field: "lens/mapping",
            actual: Some(name.into()),
            what: format!(
                "a {name} lens.mapping needs a perspective projection, and this camera's projection is {projection}"
            ),
        });
    }
    if has(params, "fit") {
        return Some(Unfit {
            field: "fit",
            actual: None,
            what: format!(
                "fit solves a flat projection, and lens.mapping is {name}: give the camera its position or orbit"
            ),
        });
    }
    let shifted = (params.get("shift").and_then(Value::as_array))
        .is_some_and(|s| s.iter().any(|v| v.as_f64() != Some(0.0)));
    if shifted || optics.shift != [0.0, 0.0] {
        return Some(Unfit {
            field: if shifted { "shift" } else { "lens/shift" },
            actual: None,
            what: format!("shift moves a flat projection, and lens.mapping is {name}"),
        });
    }
    corner_past(mapping, fov, size)
}

pub(crate) fn lensed(
    params: &Map<String, Value>,
    size: [f64; 2],
    path: &str,
) -> Result<Spec, Refused> {
    let optics = crate::lens::read(params, path, has(params, "fov"))?;
    let mut filled = with_defaults("camera@1", params);
    if let Some(fov) = optics.fov(size) {
        filled.insert("fov".into(), fov.into());
    }
    if optics.shift != [0.0, 0.0] {
        let lens = optics.frame_shift(size);
        let own = filled
            .get("shift")
            .and_then(Value::as_array)
            .map(|a| [num(a.first()).unwrap_or(0.0), num(a.get(1)).unwrap_or(0.0)])
            .unwrap_or([0.0; 2]);
        filled.insert(
            "shift".into(),
            serde_json::json!([own[0] + lens[0], own[1] + lens[1]]),
        );
    }
    let spec = Spec::read(&filled, path).map_err(|r| Refused {
        code: r.code,
        path: r.path,
    })?;
    match unfit(params, &optics, spec.fov, size) {
        Some(unfit) => Err(Refused {
            code: "out_of_range",
            path: format!("{path}/{}", unfit.field),
        }),
        None => Ok(spec),
    }
}

impl Camera {
    pub fn flat(&self) -> Camera {
        let size = self.mapping.flat_size(self.size, self.scale);
        Camera {
            size,
            centre: [0, 1].map(|k| self.centre[k] + (size[k] - self.size[k]) / 2.0),
            mapping: Mapping::Rectilinear,
            ..self.clone()
        }
    }

    pub fn flat_px(&self) -> f64 {
        let flat = self.mapping.flat_size(self.size, self.scale);
        flat[0] * flat[1] / (self.size[0] * self.size[1])
    }

    pub fn focus_distance(&self, p: Vec3) -> f64 {
        if self.mapping.bends() {
            length(sub(p, self.eye))
        } else {
            self.to_view(p)[2]
        }
    }

    pub fn shown_px_per_m(&self, seen: [f64; 3]) -> f64 {
        let bent = [0, 1].map(|k| seen[k] - self.centre[k]);
        let straight = self.mapping.flat(bent, self.scale);
        let reach = |p: [f64; 2]| p[0] * p[0] + p[1] * p[1];
        let shrinks = if self.mapping.bends() && reach(bent) > 1e-9 {
            sqrt(reach(bent) / reach(straight))
        } else {
            1.0
        };
        self.px_per_m(seen[2]) * shrinks
    }
}

fn keyed(doc: &Value, target: &str) -> Vec<f64> {
    let channels = doc.get("channels").and_then(Value::as_object);
    let on = |c: &&Value| c.get("target").and_then(Value::as_str) == Some(target);
    let keys = |c: &Value| -> Vec<f64> {
        let keys = c.get("keys").and_then(Value::as_object);
        (keys.into_iter().flat_map(Map::values))
            .filter_map(|k| k.get("value")?.as_f64())
            .collect()
    };
    (channels.into_iter().flat_map(Map::values))
        .filter(on)
        .flat_map(keys)
        .collect()
}

pub(crate) fn refusals(doc: &Value, id: &str, camera: &Value) -> Vec<Raised> {
    let Some(params) = camera.get("params").and_then(Value::as_object) else {
        return Vec::new();
    };
    let path = format!("items/{id}/params");
    let raised = |u: Unfit| Raised {
        actual: u.actual,
        code: "out_of_range",
        severity: "error",
        path: format!("{path}/{}", u.field),
        what: u.what,
        fix_ops: None,
    };
    let mapping = params.get("lens").and_then(|lens| lens.get("mapping"));
    let Some(mapping) = mapping.filter(|m| !m.is_null()) else {
        return Vec::new();
    };
    if mapping.as_str().and_then(Mapping::named).is_none() {
        return vec![raised(Unfit {
            field: "lens/mapping",
            actual: Some(mapping.clone()),
            what: format!("lens.mapping is one of {}", Mapping::NAMES.join(", ")),
        })];
    }
    let Ok(optics) = crate::lens::read(params, &path, false) else {
        return Vec::new();
    };
    if optics.mapping.bends() && holds_nothing_3d(doc) {
        return vec![raised(Unfit {
            field: "lens/mapping",
            actual: Some(mapping.clone()),
            what: "lens.mapping is a 3D camera's, and this document is 2D".to_string(),
        })];
    }
    if let Some(held) = crate::held::held_by(doc, id).filter(|_| optics.mapping.bends()) {
        return vec![raised(Unfit {
            field: "lens/mapping",
            actual: Some(mapping.clone()),
            what: format!("the camera holds {held}, which draws through a flat lens of its own, and lens.mapping is {}", optics.mapping.name()),
        })];
    }
    let size = (doc.get("size").and_then(Value::as_array))
        .and_then(|s| Some([s.first()?.as_f64()?, s.get(1)?.as_f64()?]))
        .unwrap_or(FRAME);
    let filled = with_defaults("camera@1", params);
    let own = filled.get("fov").and_then(Value::as_f64);
    let fov = optics.fov(size).or(own).unwrap_or(0.0);
    if let Some(found) = unfit(params, &optics, fov, size) {
        return vec![raised(found)];
    }
    let lengths = keyed(doc, &format!("{path}/lens/focal_length"));
    let through = lengths.into_iter().filter_map(|mm| {
        let focal_length = Some(mm).filter(|mm| *mm > 0.0);
        Optics {
            focal_length,
            ..optics.clone()
        }
        .fov(size)
    });
    keyed(doc, &format!("{path}/fov"))
        .into_iter()
        .chain(through)
        .filter(|_| optics.mapping.bends())
        .find_map(|fov| corner_past(optics.mapping, fov, size))
        .map(raised)
        .into_iter()
        .collect()
}

pub fn bends(doc: &Value) -> bool {
    frame_flat_px(doc) > 1.0
}

pub fn history(doc: &Value, frames: u32) -> u32 {
    if bends(doc) {
        0
    } else {
        frames
    }
}

pub(crate) fn frame_flat_px(doc: &Value) -> f64 {
    let read = || {
        let id = doc.get("camera")?.as_str()?;
        let size = doc.get("size")?.as_array()?;
        let size = [size.first()?.as_f64()?, size.get(1)?.as_f64()?];
        Some(flat_view_px(doc, id, size))
    };
    read().unwrap_or(1.0)
}

pub(crate) fn flat_view_px(doc: &Value, id: &str, size: [f64; 2]) -> f64 {
    let read = || {
        let params = doc.get("items")?.get(id)?.get("params")?.as_object()?;
        params.get("lens")?.get("mapping")?;
        let optics = crate::lens::read(params, "", false).ok()?;
        let fov = with_defaults("camera@1", params).get("fov")?.as_f64()?;
        let fov = optics.fov(size).unwrap_or(fov);
        let focal = optics.mapping.focal_px(fov, size);
        let flat = optics.mapping.flat_size(size, focal);
        Some(flat[0] * flat[1] / (size[0] * size[1]))
    };
    read().filter(|times| times.is_finite()).unwrap_or(1.0)
}
