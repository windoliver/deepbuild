use deep_canvas_geo::furniture::{self, Footprint, Piece, Placed, Seen, Wrong};
use deep_canvas_marks::data::geo::furniture as drawn;
use deep_canvas_marks::scene::{Align, Mark};

use super::*;
use crate::pointer;

const FOOTPRINT_PX: f64 = 2.0;

struct Viewed<'a> {
    ground: &'a Ground,
    camera: &'a Camera,
    size: [f64; 2],
    scale: [f64; 2],
}

impl Viewed<'_> {
    fn drawn_at(&self, at: [f64; 2]) -> [f64; 2] {
        [at[0] * self.scale[0], at[1] * self.scale[1]]
    }
}

impl Seen for Viewed<'_> {
    fn size(&self) -> [f64; 2] {
        self.size
    }

    fn projection(&self) -> &Projection {
        &self.ground.flat.projection
    }

    fn plane_under(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        self.ground
            .met(&pointer::ray(self.camera, self.drawn_at(at)))
    }

    fn frame_of(&self, plane: [f64; 2]) -> Option<[f64; 2]> {
        let [x, y, _] = self.camera.project(self.ground.world(plane)?)?;
        Some([x / self.scale[0], y / self.scale[1]])
    }
}

#[derive(Clone, Copy)]
enum Anchor {
    Screen(f64),
    Ground,
}

fn turned(refused: deep_canvas_marks::scene::Refused) -> Refused {
    Refused {
        code: refused.code,
        path: refused.path,
    }
}

fn frame_size(doc: &Map<String, Value>) -> [f64; 2] {
    [0, 1].map(|i| {
        doc.get("size")
            .and_then(|s| s.get(i))
            .and_then(Value::as_f64)
            .unwrap_or(1.0)
    })
}

fn piece_of(doc: &Map<String, Value>, id: &str, item: &Value) -> Result<Piece, Refused> {
    let mut piece = drawn::piece(id, item).map_err(turned)?;
    let declared = doc
        .get("declared_size")
        .map(|own| [0, 1].map(|i| own.get(i).and_then(Value::as_f64).unwrap_or(0.0)));
    if let (Piece::ScaleBar { at, .. }, Some(own)) = (&mut piece, declared) {
        let page = frame_size(doc);
        *at = [0, 1].map(|i| {
            if own[i] > 0.0 {
                at[i] * page[i] / own[i]
            } else {
                at[i]
            }
        });
    }
    Ok(piece)
}

fn located(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    viewed: &Viewed<'_>,
    (id, main, max_km): (&str, &str, f64),
    wrong: Option<Wrong>,
) -> Result<Placed, Refused> {
    let path = format!("items/{id}/params/main");
    let is_camera = |item: &&Value| item.get("kind").and_then(Value::as_str) == Some("camera@1");
    let params = items
        .get(main)
        .filter(is_camera)
        .and_then(|i| i.get("params"));
    let Some(params) = params.and_then(Value::as_object) else {
        return refused("ref_unresolved", path);
    };
    if !matches!(viewed.ground.lift, Lift::Plane) {
        return Ok(Placed::Unseen);
    }
    let size = frame_size(doc);
    let main = camera(
        params,
        size,
        (&[], &[], &[]),
        &format!("items/{main}/params"),
    )?;
    let Some(origin) = viewed.ground.world([0.0; 2]) else {
        return Ok(Placed::Unseen);
    };
    let ray = |at: [f64; 2]| {
        let r = pointer::ray(&main, at);
        Some((r.origin, r.dir))
    };
    Ok(furniture::footprint(size, &ray, (origin, max_km), wrong)
        .map_or(Placed::Unseen, Placed::Footprint))
}

fn placed_in(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    viewed: &Viewed<'_>,
    (id, piece): (&str, &Piece),
    wrong: Option<Wrong>,
) -> Result<Placed, Refused> {
    match piece {
        Piece::Locator { main, max_km } => located(doc, items, viewed, (id, main, *max_km), wrong),
        _ => Ok(furniture::placed(
            viewed,
            piece,
            viewed.ground.bucket,
            wrong,
        )),
    }
}

pub fn furnished(
    doc: &Value,
    ids: &[String],
    t: i64,
    wrong: Option<Wrong>,
) -> Option<Result<Value, Refused>> {
    let own = doc.get("items").and_then(Value::as_object)?;
    let all = ids
        .iter()
        .all(|id| own.get(id).is_some_and(furniture::is_furniture));
    if ids.is_empty() || !all || !geo::in_space(doc.as_object()?) {
        return None;
    }
    let map = geo::map_of(own.get(&ids[0])?, own)?;
    let size = [0, 1].map(|i| doc["size"][i].as_u64().unwrap_or(1) as u32);
    let found = items_at(doc, t, |map_doc, items| -> Result<Value, Refused> {
        let ground = Ground::read(map_doc, items, ("", map), size)?;
        let Some(camera) = seen(map_doc, items, size)? else {
            return refused("ref_unresolved", "camera");
        };
        let viewed = Viewed {
            ground: &ground,
            camera: &camera,
            size: size.map(f64::from),
            scale: [1.0; 2],
        };
        let mut rows = Vec::new();
        for id in ids {
            let item = items.get(id).unwrap_or(&Value::Null);
            let piece = piece_of(map_doc, id, item)?;
            let placed = placed_in(map_doc, items, &viewed, (id.as_str(), &piece), wrong)?;
            let mut row = json!({"id": id, "kind": "marks@1"});
            if let (Some(row), Value::Object(answer)) =
                (row.as_object_mut(), furniture::answer(id, &placed))
            {
                row.extend(answer);
            }
            rows.push(row);
        }
        Ok(json!({"items": rows}))
    });
    Some(found.and_then(|rows| rows))
}

fn affine(pos: Vec3) -> Affine3 {
    [
        [1.0, 0.0, 0.0, pos[0]],
        [0.0, 1.0, 0.0, pos[1]],
        [0.0, 0.0, 1.0, pos[2]],
    ]
}

fn line(id: String, segments: Vec<Segment>, color: [u8; 3]) -> Line {
    Line {
        id,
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
        fog: false,
    }
}

fn joined(points: &[Option<Vec3>], width: f64) -> Vec<Segment> {
    let ends = points.windows(2).filter_map(|w| Some((w[0]?, w[1]?)));
    ends.map(|(a, b)| Segment {
        a,
        b,
        wa: width,
        wb: width,
        hidden: false,
    })
    .collect()
}

struct Lifting<'a, 'l> {
    viewed: &'a Viewed<'a>,
    look: &'a Look3,
    labels: &'l mut Labels,
    path: String,
    role: &'a str,
    px: f64,
}

impl Lifting<'_, '_> {
    fn spot(&self, anchor: Anchor, p: [f64; 2]) -> Option<Vec3> {
        match anchor {
            Anchor::Screen(depth) => {
                let [x, y] = self.viewed.drawn_at(p);
                Some(self.viewed.camera.unproject(x, y, depth))
            }
            Anchor::Ground => {
                let ground = self.viewed.ground;
                let proud = PROUD_PX * px_in_u(ground.bucket);
                let at = ground.at(self.viewed.plane_under(p)?, proud)?;
                Some(apply(&ground.model, at))
            }
        }
    }

    fn lift(&mut self, mark: Mark, anchor: Anchor, layer: &mut Layer3) -> Result<(), Refused> {
        match mark {
            Mark::Path {
                item,
                geometry,
                color,
                ..
            } => {
                let width = geometry.stroke.unwrap_or(1.0) * self.px;
                let mut segments = Vec::new();
                for (points, _) in runs(&geometry.verbs) {
                    let lifted: Vec<Option<Vec3>> =
                        points.iter().map(|p| self.spot(anchor, *p)).collect();
                    segments.extend(joined(&lifted, width));
                }
                layer.lines.push(line(item, segments, color));
            }
            Mark::Text {
                item,
                spec,
                origin,
                color,
                ..
            } => {
                let written = json!({
                    "text": spec.text,
                    "size": spec.size * self.px,
                    "paint": {"fill": {"role": self.role}},
                });
                let made = label(
                    &item,
                    &written,
                    &self.path,
                    &affine([0.0; 3]),
                    self.look,
                    self.labels,
                )?;
                let quad = made.quad.map(|q| q / self.px);
                let box_width = spec.width.unwrap_or(quad[0]);
                let x = match spec.align {
                    Align::Start => origin[0] + quad[0] / 2.0,
                    Align::End => origin[0] + box_width - quad[0] / 2.0,
                    _ => origin[0] + box_width / 2.0,
                };
                let Some(pos) = self.spot(anchor, [x, origin[1] + quad[1] / 2.0]) else {
                    return Ok(());
                };
                layer.labels.push(Label { color, pos, ..made });
            }
            _ => return refused("out_of_range", format!("{}/mark", self.path)),
        }
        Ok(())
    }
}

fn settled(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    (viewed, look): (&Viewed<'_>, &Look3),
    (id, item, piece): (&str, &Value, &Piece),
    mine: Vec<Mark>,
) -> Vec<Mark> {
    if matches!(piece, Piece::Graticule { .. } | Piece::Locator { .. }) {
        return mine;
    }
    let empty = Map::new();
    let own = doc
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let map = geo::map_of(item, own);
    let mut view = Vec::new();
    let mut at = None;
    let mut mine = Some(mine);
    for (other, value) in items.iter() {
        if !furniture::is_furniture(value) || geo::map_of(value, own) != map {
            continue;
        }
        if other.as_str() == id {
            at = Some(view.len());
            view.push((false, mine.take().unwrap_or_default()));
            continue;
        }
        let Ok(piece) = piece_of(doc, other, value) else {
            continue;
        };
        if matches!(piece, Piece::Locator { .. }) {
            continue;
        }
        let Ok(placed) = placed_in(doc, items, viewed, (other, &piece), None) else {
            continue;
        };
        let shape = (&piece, placed, viewed.size);
        let Ok(marks) = drawn::marks_of((other, value), &look.roles, shape) else {
            continue;
        };
        view.push((matches!(piece, Piece::Graticule { .. }), marks));
    }
    drawn::settle(&mut view, viewed.size);
    match at {
        Some(k) => std::mem::take(&mut view[k].1),
        None => mine.unwrap_or_default(),
    }
}

fn outlined(item: &Value, look: &Look3) -> [u8; 3] {
    let named = item
        .pointer("/params/paint/stroke/role")
        .and_then(Value::as_str);
    if let Some(color) = named.and_then(|role| look.role(role)) {
        return color;
    }
    let ground = look.role("ground").unwrap_or([0, 0, 0]);
    let apart = |c: &[u8; 3]| -> i32 {
        (0..3)
            .map(|i| (i32::from(c[i]) - i32::from(ground[i])).abs())
            .sum()
    };
    let roles = ["accent", "ink", "paper", "stone"];
    let drawn = roles.iter().filter_map(|role| look.role(role));
    drawn.max_by_key(apart).unwrap_or([255; 3])
}

fn footprint_line(
    id: &str,
    ground: &Ground,
    foot: &Footprint,
    (width, color): (f64, [u8; 3]),
) -> Option<Line> {
    let origin = ground.world([0.0; 2])?;
    let proud = PROUD_PX * px_in_u(ground.bucket);
    let at =
        |[east, north]: [f64; 2]| Some([origin[0] + east, origin[1] + proud, origin[2] - north]);
    let mut points: Vec<Option<Vec3>> = foot.ground.iter().map(|p| at(*p)).collect();
    points.push(points.first().copied().flatten());
    Some(line(
        format!("{id}#footprint"),
        joined(&points, width),
        color,
    ))
}

#[allow(clippy::too_many_arguments)]
pub(super) fn draw(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    (id, item): (&str, &Value),
    ground: &Ground,
    size: [u32; 2],
    look: &Look3,
    labels: &mut Labels,
    (bounds, layer): (&mut Vec<Vec3>, &mut Layer3),
) -> Result<(), Refused> {
    let piece = piece_of(doc, id, item)?;
    let own = doc.get("camera").and_then(Value::as_str);
    if matches!(&piece, Piece::Locator { main, .. } if Some(main.as_str()) == own) {
        return Ok(());
    }
    let Some(camera) = seen(doc, items, size)? else {
        return Ok(());
    };
    let page = frame_size(doc);
    let shown = size.map(f64::from);
    let scale = [shown[0] / page[0], shown[1] / page[1]];
    let viewed = Viewed {
        ground,
        camera: &camera,
        size: page,
        scale,
    };
    let placed = placed_in(doc, items, &viewed, (id, &piece), None)?;
    let before = layer.lines.len();
    if let Placed::Footprint(foot) = &placed {
        let color = outlined(item, look);
        let width = FOOTPRINT_PX * ops::sqrt(scale[0] * scale[1]);
        layer
            .lines
            .extend(footprint_line(id, ground, foot, (width, color)));
    } else {
        let depth = if camera.perspective {
            2.0 * camera.near
        } else {
            camera.near + 0.01
        };
        let anchor = match piece {
            Piece::Graticule { .. } | Piece::GroundBar { .. } => Anchor::Ground,
            _ => Anchor::Screen(depth),
        };
        let shape = (&piece, placed, page);
        let marks = drawn::marks_of((id, item), &look.roles, shape).map_err(turned)?;
        let marks = settled(doc, items, (&viewed, look), (id, item, &piece), marks);
        let mut lifting = Lifting {
            viewed: &viewed,
            look,
            labels,
            path: format!("items/{id}/params"),
            role: item
                .pointer("/params/paint/stroke/role")
                .and_then(Value::as_str)
                .unwrap_or("ink"),
            px: ops::sqrt(scale[0] * scale[1]),
        };
        for mark in marks {
            lifting.lift(mark, anchor, layer)?;
        }
        if matches!(anchor, Anchor::Screen(_)) {
            return Ok(());
        }
    }
    let ends = layer.lines[before..].iter().flat_map(|l| &l.segments);
    bounds.extend(ends.flat_map(|s| [s.a, s.b]));
    Ok(())
}
