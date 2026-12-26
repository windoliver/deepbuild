use deep_canvas::lens::Mapping;
use deep_canvas_scene3d::hit::{hits, Hit};
use deep_canvas_scene3d::scene::{Camera, Overlay, Scene};
use deep_scene3d_render::lens_resample::Planted as LensPlanted;

use deep_effects_render::samples::{Part, Sum};

use crate::plants::lens_planted;
use crate::session3::Drawn;
use crate::{App, Planted};

pub(super) type Click = ([f64; 2], Option<String>, Vec<Hit>);

fn place_by_flat_view(camera: &Camera, overlays: &mut [Overlay]) {
    let half = camera.size[0].max(camera.size[1]) / 2.0;
    let fov = deep_canvas::ops::deg(2.0 * camera.mapping.angle(half / camera.scale));
    let focal = Mapping::Rectilinear.focal_px(fov, camera.size);
    for at in overlays.iter_mut().filter_map(|o| o.origin.as_mut()) {
        let bent = [0, 1].map(|k| at[k] - camera.centre[k]);
        let straight = camera.mapping.flat(bent, camera.scale);
        *at = [0, 1].map(|k| camera.centre[k] + straight[k] * focal / camera.scale);
    }
}

pub(super) fn anchored(planted: Option<Planted>, scene: &Scene) -> Vec<Overlay> {
    let mut overlays = scene.overlays.clone();
    if lens_planted(planted) == LensPlanted::OverlayByFlatView {
        place_by_flat_view(&scene.camera, &mut overlays);
    }
    overlays
}

pub(super) fn clicked(
    app: &App,
    scene: &Scene,
    drawn: &Drawn,
    clicks: &[[f64; 2]],
    size: [u32; 2],
    margin: i64,
) -> Vec<Click> {
    let ids = drawn.targets.as_ref().map(|(_, ids)| ids.as_slice());
    let depth = drawn.depth.as_ref();
    clicks
        .iter()
        .map(|at| {
            let p = ids.and_then(|ids| pick(scene, ids, depth, &drawn.picks, size, *at, margin));
            let mut hit = p
                .as_deref()
                .map_or_else(Vec::new, |p| hits(scene, *at, &[p]));
            if app.planted == Some(Planted::HitFromDepth) {
                depth_hits(
                    &mut hit,
                    &scene.camera,
                    drawn.view_depth.as_deref(),
                    size,
                    *at,
                );
            }
            (*at, p, hit)
        })
        .collect()
}

fn pick(
    scene: &deep_canvas_scene3d::scene::Scene,
    ids: &[u8],
    depth: Option<&(Vec<u8>, bool)>,
    picks: &[(String, u32)],
    size: [u32; 2],
    at: [f64; 2],
    margin: i64,
) -> Option<String> {
    use deep_canvas_scene3d::scene::Shape2;
    for o in scene.overlays.iter().rev() {
        let Some([ox, oy]) = o.origin else { continue };
        let [x, y] = [at[0] - ox, at[1] - oy];
        let hit = o.shapes.iter().any(|s| match s {
            Shape2::Circle { center, r, .. } => (x - center[0]).hypot(y - center[1]) <= *r,
            Shape2::Rect { rect, .. } => {
                (rect[0]..=rect[0] + rect[2]).contains(&x)
                    && (rect[1]..=rect[1] + rect[3]).contains(&y)
            }
        });
        if hit {
            return Some(o.id.clone());
        }
    }
    let [x, y] = [at[0].floor(), at[1].floor()];
    if x < 0.0 || y < 0.0 || x >= f64::from(size[0]) || y >= f64::from(size[1]) {
        return None;
    }
    let read = |b: &[u8], i: usize| b.get(i * 4..i * 4 + 4).map(|v| [v[0], v[1], v[2], v[3]]);
    let mut best: Option<((f64, f64), u32)> = None;
    let (cx, cy) = (x as i64, y as i64);
    for py in cy - margin..=cy + margin {
        for px in cx - margin..=cx + margin {
            if px < 0 || py < 0 || px >= i64::from(size[0]) || py >= i64::from(size[1]) {
                continue;
            }
            let i = py as usize * size[0] as usize + px as usize;
            let Some(p) = read(ids, i).map(u32::from_le_bytes).filter(|p| *p != 0) else {
                continue;
            };
            let d2 = (px as f64 + 0.5 - at[0]).powi(2) + (py as f64 + 0.5 - at[1]).powi(2);
            let near = depth.and_then(|(d, grows)| {
                let z = f64::from(f32::from_le_bytes(read(d, i)?));
                Some(if *grows { z } else { -z })
            });
            let key = (d2, -near.unwrap_or(0.0));
            if best.is_none_or(|(k, _)| key.0 < k.0 || (key.0 == k.0 && key.1 < k.1)) {
                best = Some((key, p));
            }
        }
    }
    let (_, p) = best?;
    picks
        .iter()
        .find(|(_, v)| *v == p)
        .map(|(id, _)| id.clone())
}

fn depth_hits(
    hits: &mut [deep_canvas_scene3d::hit::Hit],
    cam: &deep_canvas_scene3d::scene::Camera,
    depth: Option<&[u8]>,
    size: [u32; 2],
    at: [f64; 2],
) {
    let i = at[1].floor() as usize * size[0] as usize + at[0].floor() as usize;
    let Some(z) = depth.and_then(|d| d.get(i * 4..i * 4 + 4)) else {
        return;
    };
    let p = cam.unproject(
        at[0],
        at[1],
        f64::from(f32::from_le_bytes([z[0], z[1], z[2], z[3]])),
    );
    let o = if cam.perspective {
        cam.eye
    } else {
        cam.unproject(at[0], at[1], 0.0)
    };
    for h in hits {
        h.point = p;
        h.distance = (0..3).map(|k| (p[k] - o[k]).powi(2)).sum::<f64>().sqrt();
    }
}

pub(super) fn part_of(d: &Drawn) -> Part {
    Part {
        bytes: d.bytes.clone(),
        linear: d.targets.as_ref().map(|(l, _)| l.clone()),
        ao: d.ao.clone(),
    }
}

pub(super) fn mean_of(parts: &[Part]) -> Part {
    if let [only] = parts {
        return only.clone();
    }
    let mut sum = Sum::default();
    for part in parts {
        sum.add(part);
    }
    sum.mean()
}

pub(super) fn put(mean: Part, drawn: &mut Drawn) {
    drawn.bytes = mean.bytes.filter(|_| drawn.bytes.is_some());
    drawn.ao = mean.ao.filter(|_| drawn.ao.is_some());
    if let (Some((linear, _)), Some(mean)) = (drawn.targets.as_mut(), mean.linear) {
        *linear = mean;
    }
}

pub(super) fn dirt_target(dirt: &deep_canvas_effects::interp::Image, size: [u32; 2]) -> Vec<u8> {
    let mut out = Vec::with_capacity((size[0] * size[1] * 16) as usize);
    for y in 0..size[1] {
        for x in 0..size[0] {
            let uv = [
                (f64::from(x) + 0.5) / f64::from(size[0]),
                (f64::from(y) + 0.5) / f64::from(size[1]),
            ];
            let d = dirt.sample(uv)[0] as f32;
            for v in [d, d, d, 1.0] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
    }
    out
}

pub(super) fn leaders_over(
    overlays: &[deep_canvas_scene3d::scene::Overlay],
    bgra: &mut [u8],
    size: [u32; 2],
) {
    for l in overlays.iter().filter_map(|o| o.leader.as_ref()) {
        let Some(p) = deep_canvas_scene3d::overlay::leader_picture(l) else {
            continue;
        };
        let w = i64::from(p.size[0]);
        for (k, s) in p.rgba.as_chunks::<4>().0.iter().enumerate() {
            let (dx, dy) = (p.at[0] + k as i64 % w, p.at[1] + k as i64 / w);
            let a = u32::from(s[3]);
            if a == 0 || dx < 0 || dy < 0 || dx >= i64::from(size[0]) || dy >= i64::from(size[1]) {
                continue;
            }
            let o = ((dy * i64::from(size[0]) + dx) * 4) as usize;
            let d = &mut bgra[o..o + 4];
            let over = |src: u8, dst: u8| {
                ((u32::from(src) * a + u32::from(dst) * (255 - a) + 127) / 255) as u8
            };
            d[0] = over(s[2], d[0]);
            d[1] = over(s[1], d[1]);
            d[2] = over(s[0], d[2]);
            d[3] = over(255, d[3]);
        }
    }
}

pub(super) const CROP_MARGIN: u32 = 48;

pub(super) fn crop_share(b: [u32; 4], size: [u32; 2]) -> [f64; 4] {
    let lo = |v: u32| f64::from(v.saturating_sub(CROP_MARGIN));
    let hi = |v: u32| f64::from(v + 1 + CROP_MARGIN);
    let (w, h) = (f64::from(size[0]), f64::from(size[1]));
    [
        (lo(b[0]) / w).min(1.0),
        (lo(b[1]) / h).min(1.0),
        (hi(b[2]) / w).min(1.0),
        (hi(b[3]) / h).min(1.0),
    ]
}
