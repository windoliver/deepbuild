use deep_canvas_geo::furniture::{
    self, bar_label, Bar, GridLabel, GridLine, Piece, Placed, Seen, Wrong,
};
use deep_canvas_geo::projection::Projection;
use deep_canvas_geo::Atlas;
use deep_canvas_labels::{
    self as labels, along::Plant, Anchor, Avoid, Fold, Label, Placement, Spot,
};
use serde_json::{Map, Value};

use crate::data::{role, Drawing};
use crate::path;
use crate::scene::{object_or_empty, refuse, Align, Geometry, Mark, Palette, Refused, TextSpec};

pub use deep_canvas_geo::furniture::is_furniture;

const STROKE_PX: f64 = 1.5;
const TICK_PX: f64 = 5.0;
const LABEL_PX: f64 = 12.0;
const GAP_PX: f64 = 3.0;
const LABEL_PADDING_PX: f64 = 2.0;
const LABEL_CELL_PX: f64 = 2.0;
const ARROW_PX: f64 = 28.0;
const HEAD_PX: f64 = 7.0;
const OUTLINE_EDGE: usize = 16;
const NOTE: &str = "Scale varies across this view";

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    pub size: [f64; 2],
    pub k: f64,
    pub offset: [f64; 2],
}

pub struct Page<'a> {
    pub map: &'a Atlas,
    pub frame: Frame,
}

impl Seen for Page<'_> {
    fn size(&self) -> [f64; 2] {
        self.frame.size
    }

    fn projection(&self) -> &Projection {
        &self.map.projection
    }

    fn plane_under(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        let Frame { k, offset, .. } = self.frame;
        Some([0, 1].map(|i| (at[i] - offset[i]) / k - self.map.at[i]))
    }

    fn frame_of(&self, plane: [f64; 2]) -> Option<[f64; 2]> {
        let Frame { k, offset, .. } = self.frame;
        Some([0, 1].map(|i| (plane[i] + self.map.at[i]) * k + offset[i]))
    }
}

pub fn frame(item: &Value, size: [f64; 2]) -> Frame {
    let place = crate::place::Place::of(item);
    Frame {
        size,
        k: place.scale[0],
        offset: place.offset,
    }
}

pub fn piece(id: &str, item: &Value) -> Result<Piece, Refused> {
    Piece::read(object_or_empty(item.get("params")))
        .or_else(|field| refuse("out_of_range", format!("items/{id}/params/{field}")))
}

pub fn atlas(id: &str, item: &Value, items: &Map<String, Value>) -> Result<Atlas, Refused> {
    let map = Atlas::beside(items, item);
    map.and_then(|map| Atlas::read(map, &items[map]).ok())
        .map_or_else(
            || {
                refuse(
                    deep_canvas_geo::module::NO_PROJECTION,
                    format!("items/{id}"),
                )
            },
            Ok,
        )
}

pub fn placed(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    frame: Frame,
    (bucket, wrong): (i32, Option<Wrong>),
) -> Result<(Piece, Placed), Refused> {
    let piece = piece(id, item)?;
    let map = atlas(id, item, items)?;
    let page = Page { map: &map, frame };
    let placed = match &piece {
        Piece::Locator { main, .. } => {
            outline_of(&page, main, items).map_or(Placed::Unseen, Placed::Outline)
        }
        _ => furniture::placed(&page, &piece, bucket, wrong),
    };
    Ok((piece, placed))
}

pub fn framed_map(items: &Map<String, Value>, frame: &str) -> Option<([f64; 4], Atlas)> {
    let item = items.get(frame).filter(|i| i["kind"] == "frame@1")?;
    let b: [f64; 4] = serde_json::from_value(item.pointer("/params/box")?.clone()).ok()?;
    let (id, map) = items
        .iter()
        .find(|(_, i)| deep_canvas_geo::map::is_map(i) && i["parent"] == frame)?;
    Some((
        crate::place::Place::of(item).rect(b),
        Atlas::read(id, map).ok()?,
    ))
}

fn outline_of(page: &Page, main: &str, items: &Map<String, Value>) -> Option<Vec<[f64; 2]>> {
    let ([x, y, w, h], map) = framed_map(items, main)?;
    let corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    let mut out = Vec::with_capacity(4 * OUTLINE_EDGE + 1);
    for side in 0..4 {
        let (a, b) = (corners[side], corners[(side + 1) % 4]);
        for k in 0..OUTLINE_EDGE {
            let s = k as f64 / OUTLINE_EDGE as f64;
            let ground = map.back([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s])?;
            out.push(furniture::drawn(page, ground)?);
        }
    }
    out.push(out[0]);
    Some(out)
}

fn polyline(item: String, points: &[[f64; 2]], width: f64, color: [u8; 3]) -> Mark {
    let mut d = String::new();
    for (k, p) in points.iter().enumerate() {
        let verb = if k == 0 { "M" } else { "L" };
        d.push_str(&format!("{verb} {} {} ", p[0], p[1]));
    }
    let d = d.trim_end().to_string();
    Mark::Path {
        item,
        geometry: Geometry {
            verbs: path::parse(&d).unwrap_or_default(),
            stroke: Some(width),
            fill: false,
        },
        d,
        offset: [0.0, 0.0],
        color,
    }
}

fn extent_of(spec: &TextSpec) -> [f64; 2] {
    crate::scene::shaped_text(spec).map_or([0.0, LABEL_PX], |s| {
        [f64::from(s.width), f64::from(s.height)]
    })
}

fn measured(words: String) -> (TextSpec, [f64; 2]) {
    let spec = TextSpec {
        bound: true,
        ..TextSpec::label(words, LABEL_PX)
    };
    let size = extent_of(&spec);
    (spec, size)
}

fn text_box(mark: &Mark) -> Option<[f64; 4]> {
    let Mark::Text { spec, origin, .. } = mark else {
        return None;
    };
    let [w, h] = extent_of(spec);
    Some([origin[0], origin[1], w, h])
}

fn stroke_boxes(mark: &Mark) -> Vec<[f64; 4]> {
    let Mark::Path { geometry, .. } = mark else {
        return Vec::new();
    };
    let side = geometry.stroke.unwrap_or(1.0).max(1.0);
    let mut boxes = Vec::new();
    let mut last: Option<[f64; 2]> = None;
    for verb in &geometry.verbs {
        let (path::Verb::Move(p) | path::Verb::Line(p)) = verb else {
            continue;
        };
        if let (path::Verb::Line(_), Some(a)) = (verb, last) {
            let steps = (deep_canvas::ops::hypot(p[0] - a[0], p[1] - a[1]) / side)
                .ceil()
                .max(1.0);
            for k in 0..=steps as usize {
                let f = k as f64 / steps;
                let [x, y] = [a[0] + (p[0] - a[0]) * f, a[1] + (p[1] - a[1]) * f];
                boxes.push([x - side / 2.0, y - side / 2.0, side, side]);
            }
        }
        last = Some(*p);
    }
    boxes
}

pub fn settle(drawn: &mut [(bool, Vec<Mark>)], [width, height]: [f64; 2]) {
    let strokes: Vec<Vec<[f64; 4]>> = drawn
        .iter()
        .map(|(grid, marks)| {
            if *grid {
                Vec::new()
            } else {
                marks.iter().flat_map(stroke_boxes).collect()
            }
        })
        .collect();
    let mut taken: Vec<[f64; 4]> = drawn
        .iter()
        .filter(|(grid, _)| *grid)
        .flat_map(|(_, marks)| marks.iter().filter_map(text_box))
        .collect();
    let placement = Placement {
        cell: LABEL_CELL_PX,
        base: 1.0,
        frame: [0.0, 0.0, width, height],
        plant: Plant::None,
    };
    for (k, (grid, marks)) in drawn.iter_mut().enumerate() {
        if *grid {
            continue;
        }
        let others = strokes.iter().enumerate().filter(|(o, _)| *o != k);
        let boxes = others.flat_map(|(_, b)| b.iter().copied());
        let avoid = Avoid {
            boxes: boxes.chain(taken.iter().copied()).collect(),
            status: Vec::new(),
        };
        let wanted: Vec<Label> = marks
            .iter()
            .enumerate()
            .filter_map(|(j, mark)| text_box(mark).map(|b| settled_label(j, b)))
            .collect();
        let spots = labels::place(&wanted, &avoid, &placement, 0);
        let mut j = 0;
        marks.retain_mut(|mark| {
            let id = label_id(j);
            j += 1;
            let Some([_, _, w, h]) = text_box(mark) else {
                return true;
            };
            let (Mark::Text { origin, .. }, Some(Spot::At { x, y, .. })) = (mark, spots.get(&id))
            else {
                return false;
            };
            *origin = [*x, *y];
            taken.push([*x, *y, w, h]);
            true
        });
    }
}

fn label_id(j: usize) -> String {
    format!("{j:04}")
}

fn settled_label(j: usize, target: [f64; 4]) -> Label {
    Label {
        id: label_id(j),
        target,
        w: target[2],
        h: target[3],
        priority: 0,
        needs_you: false,
        anchors: vec![
            Anchor::Middle,
            Anchor::N,
            Anchor::S,
            Anchor::E,
            Anchor::W,
            Anchor::NE,
            Anchor::NW,
            Anchor::SE,
            Anchor::SW,
        ],
        offset: GAP_PX,
        padding: LABEL_PADDING_PX,
        fold: Fold::Hide,
        zoom: [0.0, f64::INFINITY],
        along: None,
    }
}

fn text(item: String, words: String, (at, align): ([f64; 2], Align), color: [u8; 3]) -> Mark {
    let (spec, [wide, _]) = measured(words);
    let left = match align {
        Align::Start => at[0],
        Align::End => at[0] - wide,
        _ => at[0] - wide / 2.0,
    };
    Mark::Text {
        item,
        spec,
        origin: [left, at[1]],
        role: None,
        color,
        runs: Vec::new(),
    }
}

fn beside_bar([a, b]: [[f64; 2]; 2], [w, h]: [f64; 2]) -> [f64; 2] {
    let mid = [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0];
    let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
    let length = deep_canvas::ops::hypot(dx, dy).max(f64::EPSILON);
    let normal = [dy / length, -dx / length];
    let upward = normal[1] < -1e-9 || (normal[1] < 1e-9 && normal[0] < 0.0);
    let [nx, ny] = if upward {
        normal
    } else {
        [-normal[0], -normal[1]]
    };
    let reach = STROKE_PX + GAP_PX + nx.abs() * w / 2.0 + ny.abs() * h / 2.0;
    [mid[0] + nx * reach, mid[1] + ny * reach - h / 2.0]
}

fn bar_marks(id: &str, bar: &Bar, color: [u8; 3]) -> Vec<Mark> {
    let [a, b] = bar.ends;
    let mut marks = vec![polyline(format!("{id}#bar"), &[a, b], STROKE_PX, color)];
    for (k, x) in bar.ticks.iter().enumerate() {
        let tall = if k == 0 || k + 1 == bar.ticks.len() {
            TICK_PX * 1.6
        } else {
            TICK_PX
        };
        let foot = [[*x, a[1]], [*x, a[1] - tall]];
        marks.push(polyline(format!("{id}#tick{k}"), &foot, STROKE_PX, color));
    }
    let below = [(a[0] + b[0]) / 2.0, a[1] + STROKE_PX / 2.0 + GAP_PX];
    marks.push(text(
        format!("{id}#label"),
        bar_label(bar),
        (below, Align::Center),
        color,
    ));
    marks
}

fn ground_label(km: f64) -> String {
    if km < 1.0 {
        format!("{} m", (km * 1000.0).round())
    } else {
        format!("{} km", km)
    }
}

fn arrow_marks(id: &str, angle: f64, at: [f64; 2], color: [u8; 3]) -> Vec<Mark> {
    let (s, c) = (
        deep_canvas::ops::sin(deep_canvas::ops::rad(angle)),
        deep_canvas::ops::cos(deep_canvas::ops::rad(angle)),
    );
    let along = |d: f64, side: f64| [at[0] + s * d + c * side, at[1] - c * d + s * side];
    let tip = along(ARROW_PX, 0.0);
    let head = [
        along(ARROW_PX - HEAD_PX, -HEAD_PX * 0.6),
        tip,
        along(ARROW_PX - HEAD_PX, HEAD_PX * 0.6),
    ];
    let n = along(ARROW_PX + LABEL_PX * 0.9, 0.0);
    vec![
        polyline(format!("{id}#shaft"), &[at, tip], STROKE_PX, color),
        polyline(format!("{id}#head"), &head, STROKE_PX, color),
        text(
            format!("{id}#label"),
            "N".into(),
            ([n[0], n[1] - LABEL_PX * 0.6], Align::Center),
            color,
        ),
    ]
}

fn grid_marks(
    id: &str,
    (lines, labels): (&[GridLine], &[GridLabel]),
    (width, color): (f64, [u8; 3]),
    size: [f64; 2],
) -> Vec<Mark> {
    let mut marks: Vec<Mark> = lines
        .iter()
        .enumerate()
        .map(|(k, l)| {
            polyline(
                format!("{id}#{}{k}", l.kind.name()),
                &l.points,
                width,
                color,
            )
        })
        .collect();
    let texts: Vec<_> = labels.iter().map(|l| measured(l.text.clone())).collect();
    let wanted: Vec<Label> = labels
        .iter()
        .zip(&texts)
        .enumerate()
        .map(|(k, (l, (_, [w, h])))| Label {
            id: format!("{id}#label{k}"),
            target: [l.at[0], l.at[1], 0.0, 0.0],
            w: *w,
            h: *h,
            priority: 0,
            needs_you: false,
            anchors: vec![Anchor::NE, Anchor::SE, Anchor::NW, Anchor::SW],
            offset: GAP_PX,
            padding: LABEL_PADDING_PX,
            fold: Fold::Hide,
            zoom: [0.0, f64::INFINITY],
            along: None,
        })
        .collect();
    let placement = Placement {
        cell: LABEL_CELL_PX,
        base: 1.0,
        frame: [0.0, 0.0, size[0], size[1]],
        plant: Plant::None,
    };
    let spots = labels::place(&wanted, &Avoid::default(), &placement, 0);
    for (label, (spec, _)) in wanted.iter().zip(texts) {
        if let Some(Spot::At { x, y, .. }) = spots.get(&label.id) {
            marks.push(Mark::Text {
                item: label.id.clone(),
                spec,
                origin: [*x, *y],
                role: None,
                color,
                runs: Vec::new(),
            });
        }
    }
    marks
}

pub fn marks_of(
    (id, item): (&str, &Value),
    palette: &Palette,
    (piece, placed, size): (&Piece, Placed, [f64; 2]),
) -> Result<Vec<Mark>, Refused> {
    let path = format!("items/{id}/params");
    let stroke = item.pointer("/params/paint/stroke");
    let named = stroke.and_then(|s| s.get("role")).and_then(Value::as_str);
    let color = role(palette, named.unwrap_or("ink"), &format!("{path}/paint"))?;
    let width = stroke
        .and_then(|s| s.get("width"))
        .and_then(Value::as_f64)
        .unwrap_or(1.0);
    Ok(match (piece, placed) {
        (_, Placed::Bar(bar)) => bar_marks(id, &bar, color),
        (Piece::ScaleBar { at, max, .. }, Placed::Varies(_)) => {
            let [x, y] = furniture::kept_in(size, *at, *max);
            vec![text(
                format!("{id}#note"),
                NOTE.into(),
                ([x, y + STROKE_PX / 2.0 + GAP_PX], Align::Center),
                color,
            )]
        }
        (Piece::GroundBar { km, .. }, Placed::Ends(ends)) => {
            let words = ground_label(*km);
            let (_, extent) = measured(words.clone());
            vec![
                polyline(format!("{id}#bar"), &ends, STROKE_PX * 2.0, color),
                text(
                    format!("{id}#label"),
                    words,
                    (beside_bar(ends, extent), Align::Center),
                    color,
                ),
            ]
        }
        (_, Placed::Outline(points)) => {
            vec![polyline(format!("{id}#outline"), &points, width, color)]
        }
        (_, Placed::Arrow { angle, at }) => arrow_marks(id, angle, at, color),
        (_, Placed::Grid(lines, labels)) => grid_marks(id, (&lines, &labels), (width, color), size),
        _ => Vec::new(),
    })
}

pub fn drawing(
    of: (&str, &Value, &Map<String, Value>),
    palette: &Palette,
    frame: Frame,
    how: (i32, Option<Wrong>),
) -> Result<Drawing, Refused> {
    let (piece, placed) = placed(of, frame, how)?;
    let marks = marks_of((of.0, of.1), palette, (&piece, placed, frame.size))?;
    Ok(Drawing {
        marks: settled(of, palette, (frame, how.0), &piece, marks),
        fades: Default::default(),
    })
}

fn settled(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    palette: &Palette,
    (frame, bucket): (Frame, i32),
    piece: &Piece,
    mine: Vec<Mark>,
) -> Vec<Mark> {
    if matches!(piece, Piece::Graticule { .. } | Piece::Locator { .. }) {
        return mine;
    }
    let map = super::map_of(item, items);
    let mut view = Vec::new();
    let mut at = None;
    let mut mine = Some(mine);
    for (other, value) in items {
        if !furniture::is_furniture(value) || super::map_of(value, items) != map {
            continue;
        }
        if other == id {
            at = Some(view.len());
            view.push((false, mine.take().unwrap_or_default()));
            continue;
        }
        let Ok((piece, placed)) = placed((other, value, items), frame, (bucket, None)) else {
            continue;
        };
        if matches!(piece, Piece::Locator { .. }) {
            continue;
        }
        let Ok(marks) = marks_of((other, value), palette, (&piece, placed, frame.size)) else {
            continue;
        };
        view.push((matches!(piece, Piece::Graticule { .. }), marks));
    }
    settle(&mut view, frame.size);
    match at {
        Some(k) => std::mem::take(&mut view[k].1),
        None => mine.unwrap_or_default(),
    }
}
