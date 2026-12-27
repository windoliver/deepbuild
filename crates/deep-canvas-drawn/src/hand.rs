use std::collections::BTreeMap;

use serde_json::{Map, Value};

use crate::geometry::{fine, seeded, Outline, Point};
use crate::spec::{bad, between, choice, object, role, text, unit, Refused};

const FAR: f64 = f64::MAX;
const FADES_UNDER: f64 = 4.0;
const GONE_AT: f64 = 2.0;
const POINTS_PER_SEGMENT: f64 = 4.0;
const SEGMENT: f64 = 12.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Hand {
    pub width: Option<f64>,
    pub opacity: f64,
    pub wobble: f64,
    pub segment: f64,
    pub passes: u32,
}

pub const EXACT: Hand = Hand {
    width: None,
    opacity: 1.0,
    wobble: 0.0,
    segment: SEGMENT,
    passes: 1,
};

pub fn hands(look: &Map<String, Value>) -> Result<BTreeMap<String, Hand>, Refused> {
    let mut out = BTreeMap::new();
    for (name, line) in object(look.get("lines"), "lines")?.into_iter().flatten() {
        let path = format!("lines/{name}");
        let Some(l) = object(Some(line), &path)? else {
            continue;
        };
        let hand = Hand {
            width: l.get("width").and_then(Value::as_f64),
            opacity: unit(l, "opacity", 1.0, &path)?,
            wobble: between(l, "wobble_px", 0.0, (0.0, 64.0), &path)?,
            segment: between(l, "segment_px", SEGMENT, (1.0, FAR), &path)?,
            passes: whole(l, "passes", (1.0, 8.0), &path)?,
        };
        if text(l, "kind", &path)?.is_some_and(|kind| kind != "exact") {
            out.insert(name.clone(), hand);
        }
    }
    Ok(out)
}

fn whole(
    m: &Map<String, Value>,
    name: &str,
    (least, most): (f64, f64),
    path: &str,
) -> Result<u32, Refused> {
    match between(m, name, least, (least, most), path)? {
        n if n.fract() == 0.0 => Ok(n as u32),
        _ => bad(format!("{path}/{name}")),
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ink {
    pub width: f64,
    pub role: String,
    pub opacity: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Spine {
    pub x: f64,
    pub pitch: f64,
    pub hole: f64,
    pub wire: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ruled {
    pub rules: Option<(f64, f64, Ink)>,
    pub margin: Option<(f64, Ink)>,
    pub grid: Option<(f64, Ink)>,
    pub spine: Option<Spine>,
    pub on_frame: bool,
}

fn needed(m: &Map<String, Value>, name: &str, least: f64, path: &str) -> Result<f64, Refused> {
    match m.get(name) {
        None | Some(Value::Null) => bad(format!("{path}/{name}")),
        Some(_) => between(m, name, least, (least, FAR), path),
    }
}

fn ink(m: &Map<String, Value>, or: &str, path: &str) -> Result<Ink, Refused> {
    Ok(Ink {
        width: between(m, "width", 1.0, (0.0, FAR), path)?,
        role: role(m, "role", path)?.unwrap_or_else(|| or.to_string()),
        opacity: unit(m, "opacity", 1.0, path)?,
    })
}

fn hairline(m: &Map<String, Value>, or: &str, path: &str) -> Result<Ink, Refused> {
    Ok(Ink {
        width: 1.0,
        role: role(m, "role", path)?.unwrap_or_else(|| or.to_string()),
        opacity: 1.0,
    })
}

pub fn ruled(look: &Map<String, Value>) -> Result<Option<Ruled>, Refused> {
    let Some(ground) = object(look.get("ground"), "ground")? else {
        return Ok(None);
    };
    let path = "ground/params";
    let Some(p) = object(ground.get("params"), path)? else {
        return Ok(None);
    };
    let kind = text(ground, "kind", "ground")?;
    if kind == Some("grid") {
        return Ok(Some(Ruled {
            rules: None,
            margin: None,
            grid: Some((needed(p, "pitch", 1.0, path)?, hairline(p, "grid", path)?)),
            spine: None,
            on_frame: false,
        }));
    }
    if kind != Some("paper") {
        return Ok(None);
    }
    let rules = match object(p.get("rules"), "ground/params/rules")? {
        None => None,
        Some(r) => {
            let at = "ground/params/rules";
            let pitch = needed(r, "pitch", 1.0, at)?;
            let first = between(r, "first", 0.0, (0.0, FAR), at)?;
            Some((first, pitch, ink(r, "rule", at)?))
        }
    };
    let margin = match object(p.get("margin"), "ground/params/margin")? {
        None => None,
        Some(m) => {
            let at = "ground/params/margin";
            Some((needed(m, "x", 0.0, at)?, ink(m, "margin", at)?))
        }
    };
    let grid = match (p.get("grid").filter(|g| !g.is_null()), &rules) {
        (None, _) => None,
        (Some(_), Some((.., ink))) => Some((needed(p, "grid", 1.0, path)?, ink.clone())),
        (Some(_), None) => {
            let ink = hairline(&Map::new(), "rule", path)?;
            Some((needed(p, "grid", 1.0, path)?, ink))
        }
    };
    let spine = match object(p.get("spine"), "ground/params/spine")? {
        None => None,
        Some(s) => {
            let at = "ground/params/spine";
            match choice(s, "kind", false, &[("none", false), ("spiral", true)], at)? {
                false => None,
                true => Some(Spine {
                    x: needed(s, "x", 0.0, at)?,
                    pitch: needed(s, "pitch", 1.0, at)?,
                    hole: needed(s, "hole", 0.0, at)?,
                    wire: needed(s, "wire", 0.0, at)?,
                }),
            }
        }
    };
    let drawn = rules.is_some() || margin.is_some() || grid.is_some() || spine.is_some();
    Ok(drawn.then_some(Ruled {
        rules,
        margin,
        grid,
        spine,
        on_frame: text(p, "anchor", path)? == Some("frame"),
    }))
}

#[derive(Clone, Debug, PartialEq)]
pub enum Ruling {
    Lines {
        part: &'static str,
        runs: Vec<[Point; 2]>,
        ink: Ink,
    },
    Holes {
        centers: Vec<Point>,
        radius: f64,
        role: &'static str,
        opacity: f64,
    },
}

struct Seen {
    scale: f64,
    offset: Point,
    page: Point,
    frame: Point,
}

impl Seen {
    fn at(&self, axis: usize, page: i64, on_page: f64) -> f64 {
        (page as f64 * self.page[axis] + on_page) * self.scale + self.offset[axis]
    }

    fn along(&self, axis: usize, (first, pitch): (f64, f64), mid: f64, reach: f64) -> Vec<f64> {
        let side = self.page[axis];
        let from = -self.offset[axis] / self.scale / side;
        let to = from + self.frame[axis] / self.scale / side;
        let steps = ((side - first) / pitch).ceil().max(0.0) as u32;
        let reach = reach * self.scale;
        let shown = |at: &f64| (-reach..=self.frame[axis] + reach).contains(at);
        (from.floor() as i64..=to.floor() as i64)
            .flat_map(|page| (0..steps).map(move |n| (page, first + f64::from(n) * pitch)))
            .map(|(page, top)| self.at(axis, page, top + mid))
            .filter(shown)
            .collect()
    }

    fn fade(&self, axis: usize, pitch: f64) -> f64 {
        let apart = pitch.min(self.page[axis]) * self.scale;
        ((apart - GONE_AT) / (FADES_UNDER - GONE_AT)).clamp(0.0, 1.0)
    }

    fn across(&self, axis: usize, (first, pitch): (f64, f64), ink: &Ink) -> (f64, Vec<[Point; 2]>) {
        let fade = self.fade(axis, pitch);
        if fade == 0.0 || ink.width == 0.0 {
            return (0.0, Vec::new());
        }
        let end = self.frame[1 - axis];
        let runs = self
            .along(axis, (first, pitch), ink.width / 2.0, ink.width)
            .into_iter();
        let run = |at| match axis {
            0 => [[at, 0.0], [at, end]],
            _ => [[0.0, at], [end, at]],
        };
        (fade, runs.map(run).collect())
    }
}

pub fn ruling(
    ruled: &Ruled,
    page: Point,
    frame: Point,
    (scale, offset): (f64, Point),
) -> Vec<Ruling> {
    let (scale, offset) = match ruled.on_frame {
        true => (1.0, [0.0, 0.0]),
        false => (scale, offset),
    };
    let seen = Seen {
        scale,
        offset,
        page,
        frame,
    };
    let mut out = Vec::new();
    let mut lines = |part, (fade, runs): (f64, Vec<[Point; 2]>), ink: &Ink| {
        if !runs.is_empty() {
            out.push(Ruling::Lines {
                part,
                runs,
                ink: Ink {
                    width: ink.width * scale,
                    opacity: ink.opacity * fade,
                    role: ink.role.clone(),
                },
            });
        }
    };
    if let Some((pitch, ink)) = &ruled.grid {
        for (axis, part) in [(0, "columns"), (1, "rows")] {
            lines(part, seen.across(axis, (*pitch, *pitch), ink), ink);
        }
    }
    if let Some((first, pitch, ink)) = &ruled.rules {
        lines("rules", seen.across(1, (*first, *pitch), ink), ink);
    }
    if let Some((x, ink)) = &ruled.margin {
        lines("margin", seen.across(0, (*x, page[0]), ink), ink);
    }
    if let Some(s) = &ruled.spine {
        let fade = seen.fade(1, s.pitch).min(seen.fade(0, page[0]));
        if fade > 0.0 {
            let rows = seen.along(1, (s.pitch / 2.0, s.pitch), 0.0, s.hole);
            let columns = seen.along(0, (s.x, page[0]), 0.0, s.hole.max(s.x));
            let centers: Vec<Point> = (rows.iter())
                .flat_map(|y| columns.iter().map(|x| [*x, *y]))
                .collect();
            let wire = |c: &Point| [*c, [c[0] - s.x * scale, c[1]]];
            let ink = Ink {
                width: s.wire,
                role: "ink".into(),
                opacity: 1.0,
            };
            if s.wire > 0.0 {
                lines("wire", (fade, centers.iter().map(wire).collect()), &ink);
            }
            if s.hole > 0.0 && !centers.is_empty() {
                out.push(Ruling::Holes {
                    centers,
                    radius: s.hole / 2.0 * scale,
                    role: "ink",
                    opacity: fade,
                });
            }
        }
    }
    out
}

pub struct Drift {
    pub seed: u64,
    pub key: String,
    pub reach: f64,
}

pub fn drifted(outline: &Outline, segment: f64, drifts: &[Drift]) -> Outline {
    if outline.points.len() < 2 || drifts.iter().all(|d| d.reach == 0.0) {
        return outline.clone();
    }
    let mut points = fine(outline, segment / POINTS_PER_SEGMENT);
    if outline.closed {
        points.pop();
    }
    let mut moved = Outline {
        points,
        closed: outline.closed,
    };
    let (arc, total) = moved.arc();
    let cells = (total / segment).ceil().max(1.0) as u32;
    let offsets: Vec<Point> = (0..=cells)
        .map(|i| {
            let i = if outline.closed { i % cells } else { i };
            [0, 1].map(|axis| {
                (drifts.iter())
                    .map(|d| d.reach * (2.0 * seeded(d.seed, &d.key, (i << 1) | axis) - 1.0))
                    .sum()
            })
        })
        .collect();
    for (p, at) in moved.points.iter_mut().zip(arc) {
        let cell = ((at / segment) as u32).min(cells - 1);
        let from = f64::from(cell) * segment;
        let span = match outline.closed && cell + 1 == cells {
            true => total - from,
            false => segment,
        };
        let f = ((at - from) / span).clamp(0.0, 1.0);
        let f = f * f * (3.0 - 2.0 * f);
        let (a, b) = (offsets[cell as usize], offsets[cell as usize + 1]);
        for axis in 0..2 {
            p[axis] += a[axis] + (b[axis] - a[axis]) * f;
        }
    }
    moved
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const PAGE: Point = [1280.0, 720.0];

    fn notebook(params: Value) -> Result<Option<Ruled>, Refused> {
        let look = json!({"ground": {"kind": "paper", "params": params}});
        ruled(look.as_object().expect("an object"))
    }

    fn rows(ruled: &Ruled, seen: (f64, Point)) -> Vec<f64> {
        let drawn = ruling(ruled, PAGE, PAGE, seen);
        let of = |r: Ruling| match r {
            Ruling::Lines {
                part: "rules",
                runs,
                ..
            } => runs,
            _ => Vec::new(),
        };
        (drawn.into_iter().flat_map(of))
            .map(|[a, _]| a[1])
            .collect()
    }

    fn wave(points: usize) -> Outline {
        Outline {
            points: (0..points)
                .map(|i| [i as f64 * 7.0, f64::from(i as u32 % 5) * 9.0])
                .collect(),
            closed: false,
        }
    }

    fn drifts(key: &str) -> [Drift; 1] {
        [Drift {
            seed: 7,
            key: key.into(),
            reach: 2.0,
        }]
    }

    #[test]
    fn rules_start_at_first_and_repeat_on_the_page_below() {
        let rules = json!({"rules": {"pitch": 24, "first": 48}});
        let ruled = notebook(rules).expect("reads").expect("ruled");
        let on_page: Vec<f64> = (0..28).map(|n| 48.5 + 24.0 * f64::from(n)).collect();
        assert_eq!(rows(&ruled, (1.0, [0.0, 0.0])), on_page);
        let below = rows(&ruled, (1.0, [0.0, -720.0]));
        assert_eq!(below, on_page);
        let half: Vec<f64> = rows(&ruled, (0.5, [0.0, 0.0]));
        assert_eq!(half.len(), 56);
        assert_eq!(half[28], (720.0 + 48.5) / 2.0);
    }

    #[test]
    fn rules_too_close_to_tell_apart_draw_nothing() {
        let ruled = notebook(json!({"rules": {"pitch": 24}})).expect("reads");
        let ruled = ruled.expect("ruled");
        let ink = |scale: f64| match ruling(&ruled, PAGE, PAGE, (scale, [0.0, 0.0])).pop() {
            Some(Ruling::Lines { ink, .. }) => ink.opacity,
            _ => 0.0,
        };
        assert_eq!(ink(1.0 / 6.0), 1.0);
        assert_eq!(ink(1.0 / 8.0), 0.5);
        assert_eq!(ink(1.0 / 12.0), 0.0);
        assert_eq!(ink(1e-9), 0.0);
    }

    #[test]
    fn a_frame_anchor_holds_the_ruling_still() {
        let params = json!({"margin": {"x": 56}, "anchor": "frame"});
        let ruled = notebook(params).expect("reads").expect("ruled");
        let still = ruling(&ruled, PAGE, PAGE, (1.0, [0.0, 0.0]));
        assert_eq!(ruling(&ruled, PAGE, PAGE, (3.0, [-90.0, 40.0])), still);
        assert!(!still.is_empty());
    }

    #[test]
    fn a_value_out_of_range_names_its_field() {
        let refused = |r: Refused| (r.code, r.path);
        let zero = notebook(json!({"rules": {"pitch": 0}})).unwrap_err();
        let at = "ground/params/rules/pitch".to_string();
        assert_eq!(refused(zero), ("out_of_range", at));
        let grid = notebook(json!({"grid": 0.5})).unwrap_err();
        assert_eq!(refused(grid).1, "ground/params/grid");
        let line = |field: &str, value: f64| {
            let look = json!({"lines": {"line": {"kind": "pencil", field: value}}});
            refused(hands(look.as_object().expect("an object")).unwrap_err())
        };
        for (field, value) in [("wobble_px", 65.0), ("segment_px", 0.0), ("passes", 9.0)] {
            assert_eq!(
                line(field, value),
                ("out_of_range", format!("lines/line/{field}"))
            );
        }
    }

    #[test]
    fn a_stroke_trimmed_on_keeps_the_part_already_drawn() {
        let whole = drifted(&wave(40), 12.0, &drifts("a"));
        let part = drifted(&wave(20), 12.0, &drifts("a"));
        assert_eq!(part.points[..], whole.points[..part.points.len()]);
        assert_ne!(drifted(&wave(20), 12.0, &drifts("b")), part);
    }

    #[test]
    fn a_drift_stays_in_reach_and_closes_a_closed_outline() {
        let square = Outline {
            points: vec![[0.0, 0.0], [100.0, 0.0], [100.0, 100.0], [0.0, 100.0]],
            closed: true,
        };
        let moved = drifted(&square, 12.0, &drifts("a"));
        let exact = drifted(&square, 12.0, &[]);
        assert_eq!(exact, square);
        let edge = |[x, y]: Point| {
            let sides = [x, y, x - 100.0, y - 100.0].map(f64::abs);
            sides.into_iter().fold(f64::MAX, f64::min)
        };
        assert!(moved.points.iter().all(|p| edge(*p) <= 2.0));
        assert!(moved.points.iter().any(|p| edge(*p) > 0.5));
        let (first, last) = (moved.points[0], moved.points[moved.points.len() - 1]);
        assert!(deep_canvas::ops::hypot(first[0] - last[0], first[1] - last[1]) <= 4.5);
    }
}
