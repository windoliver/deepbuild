use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::color::srgb_decode;
use deep_canvas::heights::Heights;
use deep_canvas::ops;
use deep_canvas_geo::layer::inside;
use deep_canvas_geo::line::lon_lat;
use deep_canvas_geo::map::KIND;
use deep_canvas_geo::projection::{Projection, RADIUS_KM};
use deep_canvas_geo::{bucket, px_in_u, Atlas, Placement};
use deep_canvas_marks::data::{self, geo};
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::places::{Facing, View};
use deep_canvas_marks::scene::{Fill, Mark};
use serde_json::{json, Map, Value};

use super::rest::{label, origin};
use super::scattered::items_at;
use super::*;
use crate::geom::{triangulate, Mesh, V2};
use crate::inset::Picture;
use crate::pointer::Ray;

mod furnished;
mod heated;
mod surveyed;
#[cfg(test)]
mod tests;

pub use furnished::furnished;
pub use heated::grouped;
pub use surveyed::{surveyed, surveys, Surveyed};

const SAG_PX: f64 = 0.25;
const PROUD_PX: f64 = 0.5;
const HALVINGS: u32 = 40;
const COARSEST: f64 = 0.35;
const FINEST: f64 = std::f64::consts::PI / 1024.0;
const MESHES: usize = 12;
const KEY_TEXT: f64 = 12.0;
const LABEL_INK: &str = "ink";

type Run = (Vec<V2>, bool);
type Given<'f, 'a> = &'f dyn Fn(&str) -> Option<&'a Value>;

// cache: entries 12 tessellated fills, bytes 60 a vertex and 12 a triangle of each
static TESSELLATED: Mutex<Vec<(u64, Arc<Mesh>)>> = Mutex::new(Vec::new());
// cache: entries 2 plates, bytes 8 a height sample of each
static PLATES: Mutex<Vec<(String, Arc<Heights>)>> = Mutex::new(Vec::new());

enum Lift {
    Plane,
    Sphere(f64),
    Plate(Arc<Heights>, f64),
}

struct Ground {
    model: Affine3,
    lift: Lift,
    flat: Atlas,
    bucket: i32,
    view: View,
    step: f64,
    camera: Option<Camera>,
}

pub(super) fn draws(item: &Value, doc: &Map<String, Value>) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    items.is_some_and(|items| geo::map_of(item, items).is_some()) && geo::in_space(doc)
}

pub(super) fn spread(doc: &Value) -> bool {
    let map = doc.as_object().filter(|map| geo::in_space(map));
    let items = map
        .and_then(|map| map.get("items"))
        .and_then(Value::as_object);
    items.is_some_and(|items| {
        items
            .values()
            .any(|item| geo::map_of(item, items).is_some())
    })
}

fn seen(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    size: [u32; 2],
) -> Result<Option<Camera>, Refused> {
    let id = doc
        .get("camera")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let params = items.get(id).and_then(|c| c.get("params"));
    let Some(params) = params.and_then(Value::as_object) else {
        return Ok(None);
    };
    camera(
        params,
        size.map(f64::from),
        (&[], &[], &[]),
        &format!("items/{id}/params"),
    )
    .map(Some)
}

fn held(
    items: &Items<'_>,
    plate: &str,
    params: &Value,
    path: &str,
) -> Result<Arc<Heights>, Refused> {
    let get = |id: &str| items.get(id);
    let key = crate::road::meets::keyed(&get, plate, params);
    let mut kept = PLATES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, heights)) = kept.iter().find(|(k, _)| *k == key) {
        return Ok(heights.clone());
    }
    let built = crate::terrain::of_item(&get, plate, params, None).map_err(|_| Refused {
        code: "ref_unresolved",
        path: format!("{path}/placement/plate/plate"),
    })?;
    let heights = Arc::new(built.heights([0.0; 3]));
    kept.insert(0, (key, heights.clone()));
    kept.truncate(2);
    Ok(heights)
}

impl Ground {
    fn read(
        doc: &Map<String, Value>,
        items: &Items<'_>,
        (set, map): (&str, &str),
        size: [u32; 2],
    ) -> Result<Ground, Refused> {
        let path = format!("items/{map}/params");
        let item = items.get(map).unwrap_or(&Value::Null);
        let read = Atlas::read(map, item).map_err(|(field, _)| Refused {
            code: "out_of_range",
            path: format!("{path}/{field}"),
        })?;
        let mut model = world(items, map);
        if let Some((pos, ..)) = items.at_of(set) {
            for (row, by) in model.iter_mut().zip(pos) {
                row[3] += by;
            }
        }
        let p = &read.projection;
        let (lift, projection) = match &read.placement {
            Placement::Plane => (Lift::Plane, Some(Ok(p.clone()))),
            Placement::Sphere { radius } => {
                let whole = [0.0; 2];
                let flat = Projection::named("equirectangular", whole, whole, radius / RADIUS_KM);
                (Lift::Sphere(*radius), flat)
            }
            Placement::Plate {
                plate,
                scale,
                exaggerate,
            } => {
                let params = items.get(plate).and_then(|p| p.get("params"));
                let heights = held(items, plate, params.unwrap_or(&Value::Null), &path)?;
                model = world(items, plate);
                let flat = Projection::named(&p.name, p.center, p.parallels, *scale);
                (Lift::Plate(heights, *exaggerate), flat)
            }
        };
        let Some(Ok(projection)) = projection else {
            return refused("out_of_range", format!("{path}/kind"));
        };
        let wide = [0, 1, 2].map(|r| model[r][0] * model[r][0]);
        let scale = ops::sqrt(wide.iter().sum()).max(f64::MIN_POSITIVE);
        let camera = seen(doc, items, size)?;
        let density = (camera.as_ref()).map_or(1.0, |c| density(c, &model, &lift, scale));
        let bucket = bucket(density * scale);
        let facing = match (&lift, &camera) {
            (Lift::Sphere(radius), Some(camera)) => Some(facing(camera, &model, *radius)),
            (Lift::Sphere(radius), None) => Some(Facing {
                radius: *radius,
                toward: [0.0; 3],
                least: f64::NEG_INFINITY,
            }),
            _ => None,
        };
        let view = View {
            facing,
            ..View::seen(density * scale)
        };
        let step = match &lift {
            Lift::Plane => f64::INFINITY,
            Lift::Sphere(radius) => {
                let wide = ops::sqrt(6.0 * SAG_PX * px_in_u(bucket) / radius);
                radius * wide.clamp(FINEST, COARSEST)
            }
            Lift::Plate(h, _) => {
                (h.size[0] / (h.cols - 1) as f64).min(h.size[1] / (h.rows - 1) as f64)
            }
        };
        Ok(Ground {
            model,
            lift,
            flat: Atlas {
                projection,
                at: [0.0; 3],
                placement: Placement::Plane,
                item: map.to_string(),
            },
            bucket,
            view,
            step,
            camera,
        })
    }

    fn how(&self) -> geo::How<'_> {
        geo::How {
            bucket: self.bucket,
            wrong: None,
            sheet: Some(&self.flat),
            view: self.view,
        }
    }

    fn up(&self, p: V2) -> Vec3 {
        match self.lift {
            Lift::Sphere(radius) => {
                let (lon, lat) = (p[0] / radius, -p[1] / radius);
                let round = ops::cos(lat);
                [round * ops::sin(lon), ops::sin(lat), round * ops::cos(lon)]
            }
            _ => [0.0, 1.0, 0.0],
        }
    }

    fn at(&self, p: V2, proud: f64) -> Option<Vec3> {
        match &self.lift {
            Lift::Plane => Some([p[0], proud, p[1]]),
            Lift::Sphere(radius) => Some(self.up(p).map(|v| v * (radius + proud))),
            Lift::Plate(heights, by) => {
                let height = heights.height(p[0], p[1])?;
                Some([p[0], height * by + proud, p[1]])
            }
        }
    }

    fn world(&self, p: V2) -> Option<Vec3> {
        self.at(p, 0.0).map(|p| apply(&self.model, p))
    }

    fn clear(&self, place: Vec3, r: f64) -> Vec3 {
        let (Lift::Sphere(radius), Some(camera)) = (&self.lift, &self.camera) else {
            return place;
        };
        let Some([x, y, depth]) = camera.project(place) else {
            return place;
        };
        let wide = [0, 1, 2].map(|i| self.model[i][0]);
        let radius = radius * ops::sqrt(dot(wide, wide));
        let centre = origin(&self.model);
        let middle = camera.to_view(centre)[2];
        let meets = |at: f64| {
            let level = [0, 1, 2].map(|i| centre[i] + camera.forward[i] * (at - middle));
            camera.project(level).is_some_and(|[cx, cy, _]| {
                let off = middle - at;
                let round = ops::sqrt((radius * radius - off * off).max(0.0));
                ops::hypot(x - cx, y - cy) <= r + round * camera.px_per_m(at)
            })
        };
        let (mut free, mut held) = ((middle - radius).max(camera.near), depth);
        if !meets(free) {
            for _ in 0..HALVINGS {
                let half = (free + held) / 2.0;
                if meets(half) {
                    held = half;
                } else {
                    free = half;
                }
            }
        }
        let proud = 2.0 * PROUD_PX / camera.px_per_m(free);
        camera.unproject(x, y, (free - proud).max(camera.near))
    }

    fn met(&self, ray: &Ray) -> Option<V2> {
        let back = crate::cut::inverse(&self.model);
        let origin = apply(&back, ray.origin);
        let toward = apply(&back, [0, 1, 2].map(|i| ray.origin[i] + ray.dir[i]));
        let dir = [0, 1, 2].map(|i| toward[i] - origin[i]);
        let dot = |a: Vec3, b: Vec3| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        let along = |k: f64| [0, 1, 2].map(|i| origin[i] + dir[i] * k);
        match &self.lift {
            Lift::Plane => {
                let k = -origin[1] / dir[1];
                let [x, _, z] = along(k);
                (k.is_finite() && k > 0.0).then_some([x, z])
            }
            Lift::Sphere(radius) => {
                let (a, b) = (dot(dir, dir), dot(origin, dir));
                let held = b * b - a * (dot(origin, origin) - radius * radius);
                let k = (-b - ops::sqrt(held.max(0.0))) / a;
                let [lon, lat] = lon_lat(along(k));
                let flat = [ops::rad(lon) * radius, -ops::rad(lat) * radius];
                (held >= 0.0 && k > 0.0).then_some(flat)
            }
            Lift::Plate(heights, by) => {
                let flat = |v: Vec3| [v[0], v[1] / by, v[2]];
                let (from, dir) = (flat(origin), flat(dir));
                let long = ops::sqrt(dot(dir, dir));
                let (k, _) = heights.ray(from, dir.map(|v| v / long))?;
                let [x, z] = [0, 2].map(|i| from[i] + dir[i] / long * k);
                Some([x, z])
            }
        }
    }

    fn segments(&self, runs: &[Run], width: f64) -> Vec<Segment> {
        let proud = PROUD_PX * px_in_u(self.bucket);
        let mut out = Vec::new();
        for (points, closed) in runs {
            let ends = points.windows(2).map(|w| [w[0], w[1]]);
            let last = closed.then(|| Some([*points.last()?, *points.first()?]));
            for [a, b] in ends.chain(last.flatten()) {
                let steps = (apart(a, b) / self.step).ceil().clamp(1.0, 4096.0) as u32;
                let on = |k: u32| {
                    let t = f64::from(k) / f64::from(steps);
                    let p = [0, 1].map(|i| a[i] + (b[i] - a[i]) * t);
                    self.at(p, proud).map(|p| apply(&self.model, p))
                };
                out.extend((0..steps).filter_map(|k| {
                    Some(Segment {
                        a: on(k)?,
                        b: on(k + 1)?,
                        wa: width,
                        wb: width,
                        hidden: false,
                    })
                }));
            }
        }
        out
    }

    fn key(&self, contours: &[Run]) -> u64 {
        let mut h = deep_canvas::schedule::Hasher::new("scene3d.map");
        let radius = match self.lift {
            Lift::Sphere(radius) => radius,
            _ => 0.0,
        };
        let count = contours.iter().map(|(c, _)| 2 * c.len() + 1).sum::<usize>();
        let mut bytes = Vec::with_capacity(8 * (count + 2));
        for v in [radius, self.step] {
            bytes.extend(v.to_le_bytes());
        }
        for (contour, _) in contours {
            bytes.extend((contour.len() as u64).to_le_bytes());
            bytes.extend(contour.iter().flatten().flat_map(|v| v.to_le_bytes()));
        }
        h.bytes(&bytes);
        let mut key = [0; 8];
        key.copy_from_slice(&h.finish().0[..8]);
        u64::from_le_bytes(key)
    }

    fn mesh(&self, contours: &[Run]) -> (u64, Arc<Mesh>) {
        let key = self.key(contours);
        (key, tessellated(key, || self.tessellate(contours)))
    }

    fn tessellate(&self, contours: &[Run]) -> Mesh {
        let mut mesh = Mesh::default();
        let fine = 1.0 / px_in_u(self.bucket);
        for (outer, holes) in polygons(contours) {
            let scaled = |c: &Vec<V2>| c.iter().map(|p| p.map(|v| v * fine)).collect::<Vec<V2>>();
            let cut = triangulate(
                &scaled(&outer),
                &holes.iter().map(scaled).collect::<Vec<_>>(),
            );
            let mut points: Vec<V2> = outer
                .into_iter()
                .chain(holes.into_iter().flatten())
                .collect();
            let from = mesh.positions.len() as u32;
            let cut = refined(&mut points, cut, self.step);
            for p in &points {
                mesh.vertex(self.at(*p, 0.0).unwrap_or_default(), self.up(*p));
            }
            for [a, b, c] in cut {
                let [p, q, r] = [a, b, c].map(|i| points[i as usize]);
                let turn = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
                let [b, c] = if turn > 0.0 { [c, b] } else { [b, c] };
                mesh.tri(from + a, from + b, from + c, 0);
            }
        }
        mesh
    }
}

fn tessellated(key: u64, make: impl FnOnce() -> Mesh) -> Arc<Mesh> {
    let held = || TESSELLATED.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, mesh)) = held().iter().find(|(k, _)| *k == key) {
        return mesh.clone();
    }
    let mesh = Arc::new(make());
    let mut kept = held();
    kept.insert(0, (key, mesh.clone()));
    kept.truncate(MESHES);
    mesh
}

fn density(camera: &Camera, model: &Affine3, lift: &Lift, scale: f64) -> f64 {
    if !camera.perspective {
        return camera.scale;
    }
    let centre = origin(model);
    let near = match lift {
        Lift::Sphere(radius) => {
            let radius = radius * scale;
            (camera.to_view(centre)[2] - radius).max(radius / 256.0)
        }
        _ => {
            let up = [0, 1, 2].map(|r| model[r][1] / scale);
            let off: f64 = (0..3).map(|i| (camera.eye[i] - centre[i]) * up[i]).sum();
            off.abs().max(camera.reach() / 64.0)
        }
    };
    camera.px_per_m(near)
}

fn facing(camera: &Camera, model: &Affine3, radius: f64) -> Facing {
    let back = crate::cut::inverse(model);
    let eye = apply(&back, camera.eye);
    let (toward, least) = if camera.perspective {
        let far = ops::sqrt(dot(eye, eye));
        (eye.map(|v| v / far), radius / far)
    } else {
        let ahead = [0, 1, 2].map(|i| camera.eye[i] + camera.forward[i]);
        let ahead = apply(&back, ahead);
        let toward = [0, 1, 2].map(|i| eye[i] - ahead[i]);
        let long = ops::sqrt(dot(toward, toward));
        (toward.map(|v| v / long), 0.0)
    };
    Facing {
        radius,
        toward,
        least,
    }
}

fn apart(a: V2, b: V2) -> f64 {
    ops::hypot(b[0] - a[0], b[1] - a[1])
}

fn refined(points: &mut Vec<V2>, cut: Vec<[u32; 3]>, step: f64) -> Vec<[u32; 3]> {
    let mut halves: BTreeMap<[u32; 2], u32> = BTreeMap::new();
    let (mut todo, mut out) = (cut, Vec::new());
    while let Some(t) = todo.pop() {
        let wide = [0, 1, 2].map(|i| apart(points[t[i] as usize], points[t[(i + 1) % 3] as usize]));
        let i = (0..3)
            .max_by(|a, b| wide[*a].total_cmp(&wide[*b]))
            .unwrap_or(0);
        if wide[i] <= step {
            out.push(t);
            continue;
        }
        let [a, b, c] = [t[i], t[(i + 1) % 3], t[(i + 2) % 3]];
        let half = *halves.entry([a.min(b), a.max(b)]).or_insert_with(|| {
            let (p, q) = (points[a as usize], points[b as usize]);
            points.push([(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0]);
            (points.len() - 1) as u32
        });
        todo.extend([[a, half, c], [half, b, c]]);
    }
    out
}

fn turned(contour: &[V2]) -> f64 {
    let o = contour.first().copied().unwrap_or_default();
    (0..contour.len())
        .map(|i| {
            let (a, b) = (contour[i], contour[(i + 1) % contour.len()]);
            (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1])
        })
        .sum()
}

fn polygons(contours: &[Run]) -> Vec<(Vec<V2>, Vec<Vec<V2>>)> {
    let mut out: Vec<(Vec<V2>, Vec<Vec<V2>>)> = Vec::new();
    let mut from = 0;
    let mut holed = false;
    for (contour, _) in contours {
        if turned(contour) >= 0.0 {
            from = if holed { out.len() } else { from };
            holed = false;
            out.push((contour.clone(), Vec::new()));
            continue;
        }
        holed = true;
        let around = |outer: &Vec<V2>| {
            let held = |p: &&V2| inside(std::slice::from_ref(outer), **p);
            2 * contour.iter().filter(held).count() > contour.len()
        };
        let of = (from..out.len()).find(|i| around(&out[*i].0));
        if let Some(polygon) = of.or(out.len().checked_sub(1)).and_then(|i| out.get_mut(i)) {
            polygon.1.push(contour.clone());
        }
    }
    out
}

fn runs(verbs: &[Verb]) -> Vec<Run> {
    let mut out: Vec<Run> = Vec::new();
    for verb in verbs {
        match (verb, out.last_mut()) {
            (Verb::Move(p), _) => out.push((vec![*p], false)),
            (Verb::Line(p), Some((run, _))) => run.push(*p),
            (Verb::Close, Some((_, closed))) => *closed = true,
            _ => {}
        }
    }
    out.retain(|(run, _)| run.len() > 1);
    out
}

pub(super) fn draw(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    (id, item): (&str, &Value),
    size: [u32; 2],
    look: &Look3,
    labels: &mut Labels,
    (bounds, layer, pictures): (&mut Vec<Vec3>, &mut Layer3, &mut Vec<Picture>),
) -> Result<(), Refused> {
    let path = format!("items/{id}/params");
    let empty = Map::new();
    let own = doc
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let Some(map) = geo::map_of(item, own) else {
        return Ok(());
    };
    let ground = Ground::read(doc, items, (id, map), size)?;
    if deep_canvas_geo::furniture::is_furniture(item) {
        let into = (bounds, layer);
        return furnished::draw(doc, items, (id, item), &ground, size, look, labels, into);
    }
    if geo::is_regions(item) && matches!(ground.lift, Lift::Plate(..)) {
        return refused("out_of_range", format!("{path}/shapes"));
    }
    if geo::grid::is_grid(item) {
        return refused("out_of_range", format!("{path}/mark"));
    }
    if geo::spikes::is_spikes(item) {
        let spiked = geo::spikes::spiked((id, item, own), &ground.flat, &look.roles);
        let spiked = spiked.map_err(|r| Refused {
            code: r.code,
            path: r.path,
        })?;
        return spikes(
            &ground,
            item,
            &spiked,
            (&path, look, labels),
            (bounds, layer),
        );
    }
    let gathered = data::grouped::is_grouped(item);
    let bound = data::BoundRows::new();
    let drawing = data::mapped_set((id, item, own), &look.roles, [0.0; 2], &bound, ground.how());
    let drawing = drawing.map_err(|r| Refused {
        code: r.code,
        path: r.path,
    })?;
    let line = |name: String, segments: Vec<Segment>, color: [u8; 3]| Line {
        id: name,
        segments,
        world: false,
        color,
        edges: None,
        over: false,
        joined: true,
        dash: [0.0; 2],
        dash_world: false,
        cap: crate::points::Cap::default(),
        trail: None,
        points: Vec::new(),
        fog: super::rest::fog(&item["params"], true),
    };
    let before = layer.lines.len();
    for mark in drawing.marks {
        match mark {
            Mark::Circle {
                item: name,
                center,
                r,
                color,
                ..
            } => {
                let Some(pos) = ground.world(center) else {
                    continue;
                };
                bounds.push(pos);
                let pos = match gathered {
                    true => ground.clear(pos, r + 1.0),
                    false => pos,
                };
                bounds.push(pos);
                layer.points.push(Point {
                    id: name,
                    pos,
                    size: 2.0 * r,
                    world: false,
                    shape: PointShape::Dot,
                    color,
                    cloud: None,
                    fog: super::rest::fog(&item["params"], true),
                });
            }
            Mark::Text {
                item: name,
                spec,
                origin,
                color,
                ..
            } => {
                let Some(pos) = ground.world(origin) else {
                    continue;
                };
                let written = json!({
                    "text": spec.text,
                    "size": spec.size,
                    "paint": {"fill": {"role": LABEL_INK}},
                });
                let mut at = ground.model;
                for (row, v) in at.iter_mut().zip(pos) {
                    row[3] = v;
                }
                bounds.push(pos);
                let made = label(&name, &written, &path, &at, look, labels)?;
                layer.labels.push(Label { color, ..made });
            }
            Mark::Path {
                item: name,
                geometry,
                color,
                ..
            } => {
                let width = geometry.stroke.unwrap_or(1.0);
                let segments = ground.segments(&runs(&geometry.verbs), width);
                layer.lines.push(line(name, segments, color));
            }
            Mark::Shape {
                item: name,
                verbs,
                fill,
                stroke,
            } => {
                let runs = runs(&verbs);
                if let Some(pen) = stroke {
                    let Fill::Solid(color) = pen.paint else {
                        continue;
                    };
                    let segments = ground.segments(&runs, pen.width);
                    layer.lines.push(line(name, segments, color));
                } else if let Some((Fill::Solid(color), alpha)) = fill {
                    let (key, mesh) = ground.mesh(&runs);
                    if mesh.indices.is_empty() {
                        continue;
                    }
                    let solid = filled(&ground, &name, item, (key, mesh), (color, alpha));
                    bounds.extend(corners_of(&solid));
                    layer.solids.push(match gathered {
                        true => legible(solid),
                        false => solid,
                    });
                }
            }
            Mark::Image { grid, .. } => {
                let heat = grid.as_ref().and_then(|g| g.heat.as_deref());
                let shell = match (heat, &ground.lift) {
                    (Some((heat, _)), Lift::Sphere(radius)) => {
                        heated::shell(&ground, (id, item, own), (heat, *radius), look)?
                    }
                    _ => return refused("out_of_range", format!("{path}/mark")),
                };
                bounds.extend(corners_of(&shell.0));
                layer.solids.push(shell.0);
                pictures.push(shell.1);
            }
            _ => return refused("out_of_range", format!("{path}/mark")),
        }
    }
    let ends = layer.lines[before..].iter().flat_map(|l| &l.segments);
    bounds.extend(ends.flat_map(|s| [s.a, s.b]));
    layer.fades.extend(drawing.fades);
    Ok(())
}

fn spikes(
    ground: &Ground,
    item: &Value,
    spiked: &geo::spikes::Spiked,
    (path, look, labels): (&str, &Look3, &mut Labels),
    (bounds, layer): (&mut Vec<Vec3>, &mut Layer3),
) -> Result<(), Refused> {
    let w = spiked.width;
    let keyed = spiked.key.iter().map(|(s, v)| (s, Some(*v)));
    for (spike, value) in spiked.spikes.iter().map(|s| (s, None)).chain(keyed) {
        let Some(base) = ground.at(spike.at, 0.0) else {
            continue;
        };
        let up = ground.up(spike.at);
        let side = cross([0.0, 0.0, 1.0], up);
        let along = match ops::sqrt(dot(side, side)) {
            n if n > 1e-9 => side.map(|v| v / n),
            _ => [1.0, 0.0, 0.0],
        };
        let across = cross(along, up);
        let h = spike.height;
        let center = [0, 1, 2].map(|k| base[k] + up[k] * h / 2.0);
        let local = [0, 1, 2].map(|r| [along[r] * w, up[r] * h, across[r] * w, center[r]]);
        let model = matmul(&ground.model, &local);
        bounds.extend(corners(&model));
        let mut solid = filled(
            ground,
            &spike.row,
            item,
            (0, Arc::new(Mesh::default())),
            (spiked.color, 1.0),
        );
        (solid.shape, solid.model, solid.mesh) = (Shape::Box, model, None);
        layer.solids.push(solid);
        let Some(value) = value else { continue };
        let top = apply(&ground.model, [0, 1, 2].map(|k| base[k] + up[k] * (h + w)));
        let mut at = ground.model;
        for (row, v) in at.iter_mut().zip(top) {
            row[3] = v;
        }
        let written = json!({
            "text": format!("{value}"),
            "size": KEY_TEXT,
            "paint": {"fill": {"role": LABEL_INK}},
        });
        layer
            .labels
            .push(label(&spike.row, &written, path, &at, look, labels)?);
    }
    Ok(())
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn legible(solid: Solid) -> Solid {
    Solid {
        color: [0; 3],
        emission: solid.color.map(|c| srgb_decode(f64::from(c) / 255.0)),
        ..solid
    }
}

fn filled(
    ground: &Ground,
    name: &str,
    item: &Value,
    (key, mesh): (u64, Arc<Mesh>),
    (color, alpha): ([u8; 3], f64),
) -> Solid {
    Solid {
        maps: None,
        id: name.to_string(),
        shape: Shape::Built(key),
        model: ground.model,
        color,
        stroke: None,
        lod: None,
        mesh: Some(mesh),
        mask: None,
        cast_only: false,
        receiver_sets: 0,
        caster_sets: 0,
        inset: Default::default(),
        cast_shadow: casts(item, &None),
        receive_shadow: shadows(item, "receive_shadow"),
        material: None,
        sort_bias: 0.0,
        alpha,
        emission: [0.0; 3],
        op: None,
        cut: false,
        per_pixel: false,
        adjust: None,
        batch: 0,
        row: 0,
        sway: None,
        skin: None,
        strands: None,
        dent: None,
    }
}

pub(crate) fn inset_content<'a>(
    doc: &Map<String, Value>,
    (get, world): (Given<'_, 'a>, &dyn Fn(&str) -> Affine3),
    content: &Map<String, Value>,
    (item, size, ppu): (&Value, [f64; 2], f64),
) -> Option<Map<String, Value>> {
    let items = doc.get("items").and_then(Value::as_object)?;
    let map = content.values().find_map(|e| geo::map_of(e, items))?;
    if content.contains_key(map) {
        return None;
    }
    let placed = get(map)?;
    let Placement::Plate { plate, scale, .. } =
        deep_canvas_geo::map::placement(placed.pointer("/params/placement"))?
    else {
        return None;
    };
    let (stands, at) = (origin(&world(&plate)), item.pointer("/at/pos"));
    let at = [0, 2].map(|i| {
        at.and_then(|p| p.get(i))
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
    });
    let x = (stands[0] - at[0] + size[0] / 2.0) * ppu;
    let z = (stands[2] - at[1] + size[1] / 2.0) * ppu;
    let mut params = placed.get("params")?.clone();
    params["scale"] = json!(scale * ppu);
    params["placement"] = json!("plane");
    let mut out = content.clone();
    out.insert(
        map.to_string(),
        json!({"kind": KIND, "order": "a0", "params": params, "at": {"pos": [x, z, 0.0]}}),
    );
    let channels = content
        .values()
        .filter_map(|item| item.pointer("/params/encode")?.as_object());
    let gridded = content.values().filter(|item| geo::grid::is_grid(item));
    let unseen = gridded.map(|item| (&item["params"], false));
    for (scale, seen) in channels
        .flat_map(Map::values)
        .map(|e| (e, true))
        .chain(unseen)
    {
        let named = scale.get("scale").and_then(Value::as_str);
        if let Some((id, item)) = named.and_then(|id| Some((id, get(id)?))) {
            let mut copied = item.clone();
            if !seen {
                copied["visible"] = json!(false);
            }
            out.entry(id).or_insert(copied);
        }
    }
    Some(out)
}

fn grounded<R>(
    doc: &Value,
    map: &str,
    t: i64,
    read: impl FnOnce(&Ground, &Items<'_>) -> Option<R>,
) -> Option<R> {
    let size = [0, 1].map(|i| doc["size"][i].as_u64().unwrap_or(1) as u32);
    let found = items_at(doc, t, |map_doc, items| {
        let ground = Ground::read(map_doc, items, ("", map), size).ok()?;
        read(&ground, items)
    });
    found.ok().flatten()
}

pub fn lon_lat_under(doc: &Value, map: &str, t: i64, ray: &Ray) -> Option<[f64; 2]> {
    grounded(doc, map, t, |ground, _| {
        ground.flat.projection.inverse(ground.met(ray)?)
    })
}

pub fn place_of(doc: &Value, map: &str, t: i64, at: [f64; 2]) -> Option<Vec3> {
    grounded(doc, map, t, |ground, _| {
        ground.world(ground.flat.projection.forward(at[0], at[1])?)
    })
}

pub fn vertices(solid: &Solid) -> Vec<Vec3> {
    let held = solid.mesh.iter().flat_map(|mesh| &mesh.positions);
    held.map(|p| apply(&solid.model, *p)).collect()
}

pub fn region_under(doc: &Value, set: &str, t: i64, ray: &Ray) -> Option<String> {
    let own = doc.get("items").and_then(Value::as_object)?;
    let map = geo::map_of(own.get(set)?, own)?;
    grounded(doc, map, t, |ground, items| {
        let how = ground.how();
        geo::picked((set, items.get(set)?, own), ground.met(ray)?, how).ok()?
    })
}
