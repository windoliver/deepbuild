use deep_canvas::ops::atan;
use deep_canvas_scene3d::scene::Camera;
use serde_json::{json, Value};

use super::{shown, Rows};

pub(super) fn camera_json(cam: &Camera, id: &str, warnings: &mut Vec<Value>) -> (Value, Rows) {
    let [w, h] = cam.size;
    let [c, s] = cam.roll;
    let along = |a: [f64; 3], k: f64, b: [f64; 3], l: f64| -> [f64; 3] {
        [
            a[0] * k + b[0] * l,
            a[1] * k + b[1] * l,
            a[2] * k + b[2] * l,
        ]
    };
    let right = along(cam.right, c, cam.up, s);
    let up = along(cam.right, -s, cam.up, c);
    let back = cam.forward.map(|x| -x);
    let world = [
        [right[0], up[0], back[0], cam.eye[0]],
        [right[1], up[1], back[1], cam.eye[1]],
        [right[2], up[2], back[2], cam.eye[2]],
    ];
    if cam.mapping.bends() {
        warnings.push(json!({"item": id, "what": format!(
            "{} lens dropped: a glTF camera's projection is rectilinear", cam.mapping.name())}));
    }
    let gltf = if cam.perspective {
        json!({"name": id, "type": "perspective", "perspective": {
            "yfov": 2.0 * atan((h / 2.0) / cam.scale), "aspectRatio": w / h, "znear": cam.near, "zfar": cam.far}})
    } else {
        if cam.near < 0.0 {
            warnings.push(json!({"item": id, "what": format!(
                "near plane {} m behind the eye dropped: glTF's orthographic znear is 0 or more", shown(-cam.near))}));
        }
        json!({"name": id, "type": "orthographic", "orthographic": {
            "xmag": (w / 2.0) / cam.scale, "ymag": (h / 2.0) / cam.scale, "znear": cam.near.max(0.0), "zfar": cam.far}})
    };
    (gltf, world)
}

pub(super) fn frame_shift(cam: &Camera) -> [f64; 2] {
    let [w, h] = cam.size;
    [
        shown((cam.centre[0] - w / 2.0) / w),
        shown((cam.centre[1] - h / 2.0) / h),
    ]
}
