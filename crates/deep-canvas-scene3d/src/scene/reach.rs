use std::sync::Arc;

use deep_canvas::camera::{Offsets, Vec3};
use serde_json::{Map, Value};

use super::{apply, near_far, num, posed, Camera, Refused};
use crate::mapped_lens::lensed;
use crate::volume::Volume;

pub(crate) type Placed = ([[f64; 4]; 3], Arc<crate::geom::Mesh>);
pub(crate) type Reach<'a> = (&'a [Vec3], &'a [Placed], &'a [Volume]);

pub(crate) fn camera(
    params: &Map<String, Value>,
    size: [f64; 2],
    bounds: Reach<'_>,
    path: &str,
) -> Result<Camera, Refused> {
    let spec = lensed(params, size, path)?;
    let rig = spec.rig(path).map_err(|r| Refused {
        code: r.code,
        path: r.path,
    })?;
    let mut cam = posed(&spec, &rig, &Offsets::default(), size);
    let near = num(params.get("near"));
    near_far(
        &mut cam,
        near,
        num(params.get("far")),
        bounds.0.iter().copied().chain(
            bounds
                .1
                .iter()
                .flat_map(|(model, mesh)| mesh.positions.iter().map(move |p| apply(model, *p))),
        ),
    );
    before(&mut cam, near, bounds.2);
    Ok(cam)
}

pub(crate) fn before(cam: &mut Camera, near: Option<f64>, volumes: &[Volume]) {
    if !cam.perspective && near.is_none_or(|n| n <= 0.0) {
        let nearest = volumes.iter().filter_map(|v| v.depths(cam)).map(|d| d[0]);
        cam.near = nearest.fold(cam.near, f64::min);
    }
}
