use deep_canvas_geo::furniture::{
    self, bar_label, Bar, GridLabel, GridLine, Piece, Placed, Seen, Wrong,
};
use deep_canvas_geo::map::SCALE;
use deep_canvas_geo::projection::Projection;
use deep_canvas_geo::Atlas;
use serde_json::{Map, Value};

use crate::data::{role, Drawing};
use crate::path;
use crate::scene::{object_or_empty, refuse, Align, Geometry, Mark, Palette, Refused, TextSpec};

pub use deep_canvas_geo::furniture::is_furniture;

const STROKE_PX: f64 = 1.5;
const TICK_PX: f64 = 5.0;
const LABEL_PX: f64 = 12.0;
const GAP_PX: f64 = 3.0;
const ARROW_PX: f64 = 28.0;
const HEAD_PX: f64 = 7.0;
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

pub fn atlas(id: &str, items: &Map<String, Value>) -> Result<Atlas, Refused> {
    Atlas::find(items, SCALE).map_or_else(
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
    let map = atlas(id, items)?;
    let page = Page { map: &map, frame };
    let placed = furniture::placed(&page, &piece, bucket, wrong);
    Ok((piece, placed))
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

fn measured(words: String) -> (TextSpec, [f64; 2]) {
    let spec = TextSpec {
        bound: true,
        ..TextSpec::label(words, LABEL_PX)
    };
    let shaped = crate::scene::shaped_text(&spec);
    let size = shaped.map_or([0.0, LABEL_PX], |s| {
        [f64::from(s.width), f64::from(s.height)]
    });
    (spec, size)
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

fn beside(label: &GridLabel, [w, h]: [f64; 2], [width, height]: [f64; 2]) -> [f64; 2] {
    let [x, y] = label.at;
    let bottom = y >= height - 1.0;
    let [mut left, top] = match label.kind {
        furniture::Line::Parallel => [x + GAP_PX, y - h - GAP_PX],
        furniture::Line::Meridian if bottom => [x + GAP_PX, height - h - GAP_PX],
        furniture::Line::Meridian if x >= width - 1.0 => [width - w - GAP_PX, y + GAP_PX],
        furniture::Line::Meridian => [x + GAP_PX, y + GAP_PX],
    };
    if left + w > width - GAP_PX {
        left = x - GAP_PX - w;
    }
    [
        left.clamp(GAP_PX, (width - w - GAP_PX).max(GAP_PX)),
        top.clamp(GAP_PX, (height - h - GAP_PX).max(GAP_PX)),
    ]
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
    let above = [(a[0] + b[0]) / 2.0, a[1] - TICK_PX * 1.6 - LABEL_PX * 1.4];
    marks.push(text(
        format!("{id}#label"),
        bar_label(bar),
        (above, Align::Center),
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
    let mut taken: Vec<[f64; 4]> = Vec::new();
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
    for (k, l) in labels.iter().enumerate() {
        let (spec, extent) = measured(l.text.clone());
        let origin = beside(l, extent, size);
        let [x, y, w, h] = [origin[0], origin[1], extent[0], extent[1]];
        let clear = |b: &[f64; 4]| {
            x + w + GAP_PX <= b[0] || b[0] + b[2] + GAP_PX <= x || y + h <= b[1] || b[1] + b[3] <= y
        };
        if !taken.iter().all(clear) {
            continue;
        }
        taken.push([x, y, w, h]);
        marks.push(Mark::Text {
            item: format!("{id}#label{k}"),
            spec,
            origin,
            role: None,
            color,
            runs: Vec::new(),
        });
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
                ([x, y - LABEL_PX * 1.4], Align::Center),
                color,
            )]
        }
        (Piece::GroundBar { km, .. }, Placed::Ends(ends)) => {
            let mid = [
                (ends[0][0] + ends[1][0]) / 2.0,
                (ends[0][1] + ends[1][1]) / 2.0,
            ];
            vec![
                polyline(format!("{id}#bar"), &ends, STROKE_PX * 2.0, color),
                text(
                    format!("{id}#label"),
                    ground_label(*km),
                    ([mid[0], mid[1] - LABEL_PX * 2.0], Align::Center),
                    color,
                ),
            ]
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
    Ok(Drawing {
        marks: marks_of((of.0, of.1), palette, (&piece, placed, frame.size))?,
        fades: Default::default(),
    })
}
