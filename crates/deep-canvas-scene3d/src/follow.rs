use deep_canvas::camera::{dot, screen_basis, Pose, Vec3};
use deep_canvas::scope::follow::Sighting;
use deep_canvas::scope::Scope;
use serde_json::{json, Value};

use crate::scene::Scene;
use crate::shore::triangles;

pub type Bounds = (String, [Vec3; 2]);

const EMPTY: [Vec3; 2] = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];

fn grow(b: &mut [Vec3; 2], p: Vec3) {
    for k in 0..3 {
        b[0][k] = b[0][k].min(p[k]);
        b[1][k] = b[1][k].max(p[k]);
    }
}

pub fn meshes(scene: &Scene) -> Vec<Bounds> {
    let mut out = Vec::new();
    for s in scene.drawn_solids() {
        let mut b = EMPTY;
        triangles(s).iter().flatten().for_each(|p| grow(&mut b, *p));
        if b[0][0].is_finite() {
            let owner = s.id.split('#').next().unwrap_or(&s.id);
            out.push((owner.to_string(), b));
        }
    }
    out
}

pub fn sighted(meshes: &[Bounds], entity: &str) -> Option<Sighting> {
    let mut own = EMPTY;
    for (_, b) in meshes.iter().filter(|(id, _)| id == entity) {
        grow(&mut own, b[0]);
        grow(&mut own, b[1]);
    }
    if !own[0][0].is_finite() {
        return None;
    }
    let half = [0, 1, 2].map(|k| (own[1][k] - own[0][k]) / 2.0);
    Some(Sighting {
        centre: [0, 1, 2].map(|k| (own[0][k] + own[1][k]) / 2.0),
        radius: deep_canvas::ops::sqrt(half.iter().map(|h| h * h).sum::<f64>()),
    })
}

pub fn box_distance(p: Vec3, b: &[Vec3; 2]) -> f64 {
    let gap = [0, 1, 2].map(|k| (b[0][k] - p[k]).max(p[k] - b[1][k]).max(0.0));
    deep_canvas::ops::sqrt(gap.iter().map(|g| g * g).sum::<f64>())
}

pub fn nearest(p: Vec3, meshes: &[Bounds]) -> Option<(f64, &str)> {
    meshes
        .iter()
        .map(|(id, b)| (box_distance(p, b), id.as_str()))
        .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(b.1)))
}

pub fn step(scope: &mut Scope, scene: &Scene, t: i64) {
    let Some((entity, _)) = scope.following() else {
        return;
    };
    let bounds = meshes(scene);
    let seen = sighted(&bounds, entity);
    let boxes: Vec<[Vec3; 2]> = bounds.iter().map(|(_, b)| *b).collect();
    scope.follow_seen(t, seen, &boxes);
}

fn turned_roll(pose: &Pose) -> f64 {
    let Some(up) = pose.up else {
        return 0.0;
    };
    let (right, level) = screen_basis(pose.basis().2);
    deep_canvas::ops::atan2(-dot(up, right), dot(up, level)).to_degrees()
}

pub fn posed(form: &mut Value, pose: &Pose) {
    let Some(cam) = form
        .get("camera")
        .and_then(Value::as_str)
        .map(str::to_string)
    else {
        return;
    };
    deep_canvas_motion::shots::release_camera(form, &cam);
    let Some(p) = form
        .pointer_mut(&format!("/items/{cam}/params"))
        .and_then(Value::as_object_mut)
    else {
        return;
    };
    p.remove("orbit");
    p.insert("position".into(), json!(pose.position));
    p.insert("target".into(), json!(pose.target));
    p.insert("roll".into(), json!(pose.roll + turned_roll(pose)));
    if pose.fov > 0.0 {
        if !deep_canvas::lens::sets_focal_length(p.get("lens")) {
            p.insert("fov".into(), json!(pose.fov));
        }
    } else {
        p.insert("view_width".into(), json!(pose.view_width));
    }
}
