use deep_canvas::{ops, sphere};
use serde_json::{json, Map, Value};

use crate::line::{traced, Follows};
use crate::projection::{wrapped, Domain, Projection};

const RADIUS_KM: f64 = sphere::RADIUS_KM;

pub const MARKS: [&str; 5] = ["scale_bar", "ground_bar", "north", "graticule", "locator"];
pub const SCALE_VARIES: &str = "geo.scale_varies";
pub const VARY: f64 = 1.10;
pub const NORTH_STEP_DEG: f64 = 0.01;
pub const MAX_PX: f64 = 180.0;
pub const DIVISIONS: u64 = 4;
pub const MAX_KM: f64 = 100.0;

const KM_A_MILE: f64 = 1.609_344;
const ACROSS: usize = 9;
const ALONG_EDGE: usize = 64;
const FOOTPRINT_EDGE: usize = 16;
const HALVINGS: usize = 80;
const AUTO_EVERY: [f64; 16] = [
    0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0, 2.0, 5.0, 10.0, 15.0, 30.0, 45.0,
];
const MOST_PLACES: usize = 6;
const FEWEST_LINES: usize = 4;
const MOST_LINES: usize = 8;
const WIDEST_PIECE_DEG: f64 = 60.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wrong {
    BarFromBounds,
    NorthTypedAngle,
    StraightParallel,
    LocatorAxisBox,
}

impl Wrong {
    pub fn named(name: &str) -> Option<Wrong> {
        Some(match name {
            "bar_from_bounds" => Wrong::BarFromBounds,
            "north_typed_angle" => Wrong::NorthTypedAngle,
            "straight_parallel" => Wrong::StraightParallel,
            "locator_axis_box" => Wrong::LocatorAxisBox,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Unit {
    Km,
    Mi,
}

impl Unit {
    pub fn km(self) -> f64 {
        match self {
            Unit::Km => 1.0,
            Unit::Mi => KM_A_MILE,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Unit::Km => "km",
            Unit::Mi => "mi",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Every {
    Deg(f64),
    Auto,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Piece {
    ScaleBar {
        at: [f64; 2],
        max: f64,
        unit: Unit,
        divisions: u64,
        vary: f64,
    },
    GroundBar {
        at: [f64; 2],
        km: f64,
        bearing: f64,
    },
    North {
        at: [f64; 2],
        grid: bool,
    },
    Graticule {
        every: Every,
        labels: bool,
    },
    Locator {
        main: String,
        max_km: f64,
    },
}

pub fn is_furniture(item: &Value) -> bool {
    item["kind"] == "marks@1"
        && item["params"]["mark"]
            .as_str()
            .is_some_and(|m| MARKS.contains(&m))
}

fn pair(v: Option<&Value>) -> Option<[f64; 2]> {
    let list = v?.as_array().filter(|l| l.len() == 2)?;
    let x = list[0].as_f64().filter(|x| x.is_finite())?;
    let y = list[1].as_f64().filter(|y| y.is_finite())?;
    Some([x, y])
}

fn above_zero(p: &Map<String, Value>, field: &str, default: Option<f64>) -> Option<f64> {
    match p.get(field) {
        None => default,
        Some(v) => v.as_f64().filter(|x| x.is_finite() && *x > 0.0),
    }
}

fn place(p: &Map<String, Value>) -> Result<[f64; 2], &'static str> {
    pair(p.get("at"))
        .filter(|[lon, lat]| lon.abs() <= 360.0 && lat.abs() <= 90.0)
        .ok_or("at")
}

impl Piece {
    pub fn read(params: &Map<String, Value>) -> Result<Piece, &'static str> {
        let p = params;
        Ok(
            match p.get("mark").and_then(Value::as_str).unwrap_or_default() {
                "scale_bar" => Piece::ScaleBar {
                    at: pair(p.get("at")).ok_or("at")?,
                    max: above_zero(p, "max", Some(MAX_PX)).ok_or("max")?,
                    unit: match p.get("unit").and_then(Value::as_str) {
                        None if p.get("unit").is_none() => Unit::Km,
                        Some("km") => Unit::Km,
                        Some("mi") => Unit::Mi,
                        _ => return Err("unit"),
                    },
                    divisions: match p.get("divisions") {
                        None => DIVISIONS,
                        Some(v) => v
                            .as_u64()
                            .filter(|d| (1..=255).contains(d))
                            .ok_or("divisions")?,
                    },
                    vary: above_zero(p, "vary", Some(VARY))
                        .filter(|v| *v >= 1.0)
                        .ok_or("vary")?,
                },
                "ground_bar" => Piece::GroundBar {
                    at: place(p)?,
                    km: above_zero(p, "km", None).ok_or("km")?,
                    bearing: match p.get("bearing") {
                        None => 0.0,
                        Some(v) => v.as_f64().filter(|b| b.is_finite()).ok_or("bearing")?,
                    },
                },
                "north" => Piece::North {
                    at: place(p)?,
                    grid: match p.get("kind").and_then(Value::as_str) {
                        None if p.get("kind").is_none() => false,
                        Some("true") => false,
                        Some("grid") => true,
                        _ => return Err("kind"),
                    },
                },
                "graticule" => Piece::Graticule {
                    every: match p.get("every") {
                        None => Every::Auto,
                        Some(Value::String(s)) if s == "auto" => Every::Auto,
                        Some(v) => Every::Deg(
                            v.as_f64()
                                .filter(|d| d.is_finite() && *d > 0.0 && *d <= 90.0)
                                .ok_or("every")?,
                        ),
                    },
                    labels: match p.get("labels").and_then(Value::as_str) {
                        None if p.get("labels").is_none() => true,
                        Some("edge") => true,
                        Some("none") => false,
                        _ => return Err("labels"),
                    },
                },
                "locator" => Piece::Locator {
                    main: p
                        .get("main")
                        .and_then(Value::as_str)
                        .filter(|m| !m.is_empty())
                        .ok_or("main")?
                        .to_string(),
                    max_km: above_zero(p, "max_km", Some(MAX_KM)).ok_or("max_km")?,
                },
                _ => return Err("mark"),
            },
        )
    }
}

pub trait Seen {
    fn size(&self) -> [f64; 2];
    fn projection(&self) -> &Projection;
    fn plane_under(&self, frame: [f64; 2]) -> Option<[f64; 2]>;
    fn frame_of(&self, plane: [f64; 2]) -> Option<[f64; 2]>;
}

pub fn under(seen: &dyn Seen, frame: [f64; 2]) -> Option<[f64; 2]> {
    seen.projection().inverse(seen.plane_under(frame)?)
}

pub fn drawn(seen: &dyn Seen, [lon, lat]: [f64; 2]) -> Option<[f64; 2]> {
    seen.frame_of(seen.projection().forward(lon, lat)?)
}

fn ground_per_unit(seen: &dyn Seen, [x, y]: [f64; 2]) -> Option<f64> {
    let km = sphere::km(under(seen, [x - 0.5, y])?, under(seen, [x + 0.5, y])?);
    (km.is_finite() && km > 0.0).then_some(km)
}

pub fn variation(seen: &dyn Seen) -> Option<f64> {
    let [w, h] = seen.size();
    let (mut least, mut most) = (f64::INFINITY, 0.0_f64);
    for i in 0..ACROSS {
        for j in 0..ACROSS {
            let at = [
                w * i as f64 / (ACROSS - 1) as f64,
                h * j as f64 / (ACROSS - 1) as f64,
            ];
            let km = ground_per_unit(seen, at)?;
            least = least.min(km);
            most = most.max(km);
        }
    }
    Some(most / least)
}

pub fn nice_at_most(x: f64) -> f64 {
    if !(x.is_finite() && x > 0.0) {
        return 0.0;
    }
    let base = ops::powi(10.0, ops::log10(x).floor() as i32);
    let m = x / base;
    let step = [5.0, 2.0, 1.0]
        .into_iter()
        .find(|s| *s <= m * (1.0 + 1e-12))
        .unwrap_or(0.5);
    step * base
}

fn reached(across: &dyn Fn(f64) -> Option<f64>, want: f64, most: f64) -> Option<f64> {
    let (mut lo, mut hi) = (0.0, most);
    for _ in 0..HALVINGS {
        let mid = (lo + hi) / 2.0;
        if across(mid)? < want {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Some((lo + hi) / 2.0)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Bar {
    pub length: f64,
    pub unit: Unit,
    pub km: f64,
    pub px: f64,
    pub ends: [[f64; 2]; 2],
    pub ticks: Vec<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Placed {
    Bar(Bar),
    Varies(Option<f64>),
    Ends([[f64; 2]; 2]),
    Arrow { angle: f64, at: [f64; 2] },
    Grid(Vec<GridLine>, Vec<GridLabel>),
    Footprint(Footprint),
    Outline(Vec<[f64; 2]>),
    Unseen,
}

const ABOVE_BAR_PX: f64 = 10.0;
const BELOW_BAR_PX: f64 = 22.0;
const EDGE_PX: f64 = 4.0;

pub fn kept_in([w, h]: [f64; 2], [x, y]: [f64; 2], max: f64) -> [f64; 2] {
    let side = max / 2.0 + EDGE_PX;
    let top = ABOVE_BAR_PX + EDGE_PX;
    let bottom = h - BELOW_BAR_PX - EDGE_PX;
    [
        x.clamp(side.min(w / 2.0), (w - side).max(w / 2.0)),
        y.clamp(top.min(h / 2.0), bottom.max(h / 2.0)),
    ]
}

pub fn scale_bar(seen: &dyn Seen, at: [f64; 2], piece: &Piece, wrong: Option<Wrong>) -> Placed {
    let Piece::ScaleBar {
        max,
        unit,
        divisions,
        vary,
        ..
    } = *piece
    else {
        return Placed::Unseen;
    };
    let ratio = variation(seen);
    if ratio.is_none_or(|r| r > vary) {
        return Placed::Varies(ratio);
    }
    let [x, y] = kept_in(seen.size(), at, max);
    let projection = seen.projection();
    let km_a_plane_unit = RADIUS_KM / projection.unit;
    let across = |px: f64| -> Option<f64> {
        let (a, b) = ([x - px / 2.0, y], [x + px / 2.0, y]);
        if wrong == Some(Wrong::BarFromBounds) {
            let (p, q) = (seen.plane_under(a)?, seen.plane_under(b)?);
            return Some(ops::hypot(q[0] - p[0], q[1] - p[1]) * km_a_plane_unit);
        }
        Some(sphere::km(under(seen, a)?, under(seen, b)?))
    };
    let Some(reach) = across(max) else {
        return Placed::Unseen;
    };
    let length = nice_at_most(reach / unit.km());
    let km = length * unit.km();
    let Some(px) = reached(&across, km, max) else {
        return Placed::Unseen;
    };
    let left = [x - px / 2.0, y];
    let from_left = |s: f64| -> Option<f64> {
        if wrong == Some(Wrong::BarFromBounds) {
            return Some(km * s / px);
        }
        Some(sphere::km(
            under(seen, left)?,
            under(seen, [left[0] + s, y])?,
        ))
    };
    let mut ticks = Vec::with_capacity(divisions as usize + 1);
    for i in 0..=divisions {
        let want = km * i as f64 / divisions as f64;
        let s = match i {
            0 => 0.0,
            i if i == divisions => px,
            _ => match reached(&from_left, want, px) {
                Some(s) => s,
                None => return Placed::Unseen,
            },
        };
        ticks.push(left[0] + s);
    }
    Placed::Bar(Bar {
        length,
        unit,
        km,
        px,
        ends: [left, [x + px / 2.0, y]],
        ticks,
    })
}

pub fn destination([lon, lat]: [f64; 2], bearing: f64, km: f64) -> [f64; 2] {
    let d = km / RADIUS_KM;
    let (theta, phi, lambda) = (ops::rad(bearing), ops::rad(lat), ops::rad(lon));
    let sin_phi = ops::sin(phi) * ops::cos(d) + ops::cos(phi) * ops::sin(d) * ops::cos(theta);
    let to_phi = ops::asin(sin_phi.clamp(-1.0, 1.0));
    let to_lambda = lambda
        + ops::atan2(
            ops::sin(theta) * ops::sin(d) * ops::cos(phi),
            ops::cos(d) - ops::sin(phi) * sin_phi,
        );
    [wrapped(ops::deg(to_lambda)), ops::deg(to_phi)]
}

pub fn ground_bar(seen: &dyn Seen, piece: &Piece) -> Placed {
    let Piece::GroundBar { at, km, bearing } = *piece else {
        return Placed::Unseen;
    };
    let back = destination(at, bearing + 180.0, km / 2.0);
    let ahead = destination(at, bearing, km / 2.0);
    match (drawn(seen, back), drawn(seen, ahead)) {
        (Some(a), Some(b)) => Placed::Ends([a, b]),
        _ => Placed::Unseen,
    }
}

fn clockwise_from_up(from: [f64; 2], to: [f64; 2]) -> f64 {
    let angle = ops::deg(ops::atan2(to[0] - from[0], from[1] - to[1]));
    if angle <= -180.0 {
        angle + 360.0
    } else {
        angle
    }
}

pub fn north(seen: &dyn Seen, piece: &Piece, wrong: Option<Wrong>) -> Placed {
    let Piece::North { at, grid } = *piece else {
        return Placed::Unseen;
    };
    let Some(p) = drawn(seen, at) else {
        return Placed::Unseen;
    };
    if wrong == Some(Wrong::NorthTypedAngle) {
        return Placed::Arrow { angle: 0.0, at: p };
    }
    let projection = seen.projection();
    let toward = if grid {
        let step = projection.unit * ops::rad(NORTH_STEP_DEG);
        projection
            .forward(at[0], at[1])
            .and_then(|q| seen.frame_of([q[0], q[1] - step]))
            .map(|q| (p, q))
    } else if at[1] + NORTH_STEP_DEG <= 90.0 {
        drawn(seen, [at[0], at[1] + NORTH_STEP_DEG]).map(|q| (p, q))
    } else {
        drawn(seen, [at[0], at[1] - NORTH_STEP_DEG]).map(|q| (q, p))
    };
    match toward {
        Some((from, to)) => Placed::Arrow {
            angle: clockwise_from_up(from, to),
            at: p,
        },
        None => Placed::Unseen,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Line {
    Meridian,
    Parallel,
}

impl Line {
    pub fn name(self) -> &'static str {
        match self {
            Line::Meridian => "meridian",
            Line::Parallel => "parallel",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct GridLine {
    pub kind: Line,
    pub deg: f64,
    pub points: Vec<[f64; 2]>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct GridLabel {
    pub kind: Line,
    pub deg: f64,
    pub text: String,
    pub at: [f64; 2],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Extent {
    pub dlon: [f64; 2],
    pub lat: [f64; 2],
}

impl Extent {
    pub fn with(self, other: Extent) -> Extent {
        Extent {
            dlon: [
                self.dlon[0].min(other.dlon[0]),
                self.dlon[1].max(other.dlon[1]),
            ],
            lat: [self.lat[0].min(other.lat[0]), self.lat[1].max(other.lat[1])],
        }
    }
}

fn whole(projection: &Projection) -> Extent {
    let lat = match projection.domain {
        Domain::Lat(lat) => lat,
        Domain::Cap(_) => [-90.0, 90.0],
    };
    Extent {
        dlon: [-180.0, 180.0],
        lat,
    }
}

fn inside(size: [f64; 2], p: [f64; 2]) -> bool {
    (0.0..=size[0]).contains(&p[0]) && (0.0..=size[1]).contains(&p[1])
}

pub fn extent(seen: &dyn Seen) -> Extent {
    let [w, h] = seen.size();
    let projection = seen.projection();
    let mut dlon = [f64::INFINITY, f64::NEG_INFINITY];
    let mut lat = [f64::INFINITY, f64::NEG_INFINITY];
    for k in 0..ALONG_EDGE {
        let s = k as f64 / ALONG_EDGE as f64;
        for at in [
            [w * s, 0.0],
            [w, h * s],
            [w * (1.0 - s), h],
            [0.0, h * (1.0 - s)],
        ] {
            let Some([lon, la]) = under(seen, at) else {
                return whole(projection);
            };
            let d = projection.dlon(lon);
            dlon = [dlon[0].min(d), dlon[1].max(d)];
            lat = [lat[0].min(la), lat[1].max(la)];
        }
    }
    for pole in [90.0, -90.0] {
        if drawn(seen, [projection.center[0], pole]).is_some_and(|p| inside(seen.size(), p)) {
            return Extent {
                dlon: [-180.0, 180.0],
                lat: [lat[0].min(pole), lat[1].max(pole)],
            };
        }
    }
    Extent { dlon, lat }
}

fn multiples(range: [f64; 2], step: f64) -> Vec<f64> {
    let (first, last) = (
        (range[0] / step - 1e-9).ceil() as i64,
        (range[1] / step + 1e-9).floor() as i64,
    );
    (first..=last).map(|k| k as f64 * step).collect()
}

fn counted(extent: &Extent, center: f64, step: f64) -> usize {
    let meridians = multiples([center + extent.dlon[0], center + extent.dlon[1]], step).len();
    let parallels = multiples(extent.lat, step).len();
    meridians.max(parallels)
}

fn every_of(extent: &Extent, center: f64, every: Every) -> f64 {
    let Every::Deg(step) = every else {
        let fits = |s: &&f64| (FEWEST_LINES..=MOST_LINES).contains(&counted(extent, center, **s));
        let few = |s: &&f64| counted(extent, center, **s) <= MOST_LINES;
        return *AUTO_EVERY
            .iter()
            .find(fits)
            .or_else(|| AUTO_EVERY.iter().find(few))
            .unwrap_or(&AUTO_EVERY[AUTO_EVERY.len() - 1]);
    };
    step
}

fn clipped(size: [f64; 2], line: &[[f64; 2]]) -> Vec<Vec<[f64; 2]>> {
    let mut pieces: Vec<Vec<[f64; 2]>> = Vec::new();
    let mut open = false;
    for w in line.windows(2) {
        let (a, b) = (w[0], w[1]);
        let d = [b[0] - a[0], b[1] - a[1]];
        let (mut t0, mut t1) = (0.0_f64, 1.0_f64);
        let mut kept = true;
        for (p, q) in [
            (-d[0], a[0]),
            (d[0], size[0] - a[0]),
            (-d[1], a[1]),
            (d[1], size[1] - a[1]),
        ] {
            if p == 0.0 {
                kept &= q >= 0.0;
                continue;
            }
            let r = q / p;
            if p < 0.0 {
                t0 = t0.max(r);
            } else {
                t1 = t1.min(r);
            }
        }
        if !kept || t0 > t1 {
            open = false;
            continue;
        }
        let at = |t: f64| [a[0] + d[0] * t, a[1] + d[1] * t];
        if !open || t0 > 0.0 {
            pieces.push(vec![at(t0)]);
        }
        let piece = pieces.last_mut().expect("a piece");
        piece.push(at(t1));
        open = t1 >= 1.0;
    }
    pieces.retain(|p| p.len() > 1);
    pieces
}

fn named(kind: Line, deg: f64, step: f64) -> String {
    let whole = |p: usize| {
        let scaled = step * ops::powi(10.0, p as i32);
        (scaled - scaled.round()).abs() < 1e-9 * scaled.max(1.0)
    };
    let places = (0..MOST_PLACES).find(|p| whole(*p)).unwrap_or(MOST_PLACES);
    let size = format!("{:.places$}°", deg.abs());
    let side = match kind {
        Line::Meridian if deg > 0.0 && deg < 180.0 => "E",
        Line::Meridian if deg < 0.0 => "W",
        Line::Parallel if deg > 0.0 => "N",
        Line::Parallel if deg < 0.0 => "S",
        _ => "",
    };
    format!("{size}{side}")
}

fn spread(from: f64, to: f64, at: impl Fn(f64) -> [f64; 2]) -> Vec<[f64; 2]> {
    let pieces = ((to - from) / WIDEST_PIECE_DEG).ceil().max(1.0) as usize;
    (0..=pieces)
        .map(|k| at(from + (to - from) * k as f64 / pieces as f64))
        .collect()
}

pub type PlaneLine = (Line, f64, Vec<Vec<[f64; 2]>>);

pub fn plane_lines(
    projection: &Projection,
    span: &Extent,
    step: f64,
    bucket: i32,
) -> Vec<PlaneLine> {
    let center = projection.center[0];
    let lat = span.lat;
    let mut out = Vec::new();
    for lon in multiples([center + span.dlon[0], center + span.dlon[1]], step) {
        let deg = wrapped(lon);
        let points = spread(lat[0], lat[1], |la| [deg, la]);
        let plane = traced(projection, &points, Follows::GreatCircle, bucket);
        out.push((Line::Meridian, deg, plane));
    }
    for la in multiples(lat, step) {
        if la.abs() >= 90.0 {
            continue;
        }
        let points = spread(span.dlon[0], span.dlon[1], |d| [center + d, la]);
        out.push((
            Line::Parallel,
            la,
            traced(projection, &points, Follows::Rhumb, bucket),
        ));
    }
    out
}

pub fn step_of(projection: &Projection, span: &Extent, every: Every) -> f64 {
    every_of(span, projection.center[0], every)
}

pub fn graticule(seen: &dyn Seen, piece: &Piece, bucket: i32, wrong: Option<Wrong>) -> Placed {
    let Piece::Graticule { every, labels } = *piece else {
        return Placed::Unseen;
    };
    let projection = seen.projection();
    let size = seen.size();
    let span = extent(seen);
    let step = step_of(projection, &span, every);
    let mut lines = Vec::new();
    for (kind, deg, plane) in plane_lines(projection, &span, step, bucket) {
        let seen_runs = plane.iter().flat_map(|piece| {
            let frame: Vec<Option<[f64; 2]>> = piece.iter().map(|p| seen.frame_of(*p)).collect();
            let split = frame
                .split(Option::is_none)
                .map(|run| run.iter().flatten().copied().collect::<Vec<_>>());
            split.collect::<Vec<_>>()
        });
        for run in seen_runs {
            for mut points in clipped(size, &run) {
                if kind == Line::Parallel && wrong == Some(Wrong::StraightParallel) {
                    points = vec![points[0], points[points.len() - 1]];
                }
                lines.push(GridLine { kind, deg, points });
            }
        }
    }
    let mut marked = Vec::new();
    if labels {
        let edge = |p: [f64; 2]| {
            p[0] <= 1e-6 || p[1] <= 1e-6 || p[0] >= size[0] - 1e-6 || p[1] >= size[1] - 1e-6
        };
        for line in &lines {
            let ends = [line.points[0], line.points[line.points.len() - 1]];
            let at = match line.kind {
                Line::Meridian => ends.into_iter().max_by(|a, b| a[1].total_cmp(&b[1])),
                Line::Parallel => ends.into_iter().min_by(|a, b| a[0].total_cmp(&b[0])),
            };
            if let Some(at) = at.filter(|p| edge(*p)) {
                marked.push(GridLabel {
                    kind: line.kind,
                    deg: line.deg,
                    text: named(line.kind, line.deg, step),
                    at,
                });
            }
        }
    }
    Placed::Grid(lines, marked)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Footprint {
    pub ground: Vec<[f64; 2]>,
    pub clipped: bool,
}

pub type Ray = ([f64; 3], [f64; 3]);

pub fn footprint(
    size: [f64; 2],
    ray: &dyn Fn([f64; 2]) -> Option<Ray>,
    (origin, max_km): ([f64; 3], f64),
    wrong: Option<Wrong>,
) -> Option<Footprint> {
    let reach = max_km * 1000.0;
    let land = |at: [f64; 2]| -> Option<([f64; 2], bool)> {
        let (from, dir) = ray(at)?;
        let level = ops::hypot(dir[0], dir[2]);
        let k = (origin[1] - from[1]) / dir[1];
        let hit = (dir[1] != 0.0 && k > 0.0).then(|| [from[0] + dir[0] * k, from[2] + dir[2] * k]);
        let far = hit.is_none_or(|h| ops::hypot(h[0] - from[0], h[1] - from[2]) > reach);
        let [x, z] = match hit {
            Some(h) if !far => h,
            _ if level == 0.0 => return None,
            _ => [
                from[0] + dir[0] / level * reach,
                from[2] + dir[2] / level * reach,
            ],
        };
        Some(([x - origin[0], origin[2] - z], far))
    };
    let [w, h] = size;
    let corners = [[0.0, 0.0], [w, 0.0], [w, h], [0.0, h]];
    let landed: Vec<([f64; 2], bool)> = corners.iter().map(|c| land(*c)).collect::<Option<_>>()?;
    let clipped = landed.iter().any(|(_, far)| *far);
    let mut ground: Vec<[f64; 2]> = landed.into_iter().map(|(p, _)| p).collect();
    if clipped {
        ground.clear();
        for side in 0..4 {
            let (a, b) = (corners[side], corners[(side + 1) % 4]);
            for k in 0..FOOTPRINT_EDGE {
                let s = k as f64 / FOOTPRINT_EDGE as f64;
                ground.push(land([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s])?.0);
            }
        }
    }
    if wrong == Some(Wrong::LocatorAxisBox) {
        let (mut lo, mut hi) = ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]);
        for p in &ground {
            lo = [lo[0].min(p[0]), lo[1].min(p[1])];
            hi = [hi[0].max(p[0]), hi[1].max(p[1])];
        }
        ground = vec![
            [lo[0], lo[1]],
            [hi[0], lo[1]],
            [hi[0], hi[1]],
            [lo[0], hi[1]],
        ];
    }
    Some(Footprint { ground, clipped })
}

pub fn placed(seen: &dyn Seen, piece: &Piece, bucket: i32, wrong: Option<Wrong>) -> Placed {
    match piece {
        Piece::ScaleBar { at, .. } => scale_bar(seen, *at, piece, wrong),
        Piece::GroundBar { .. } => ground_bar(seen, piece),
        Piece::North { .. } => north(seen, piece, wrong),
        Piece::Graticule { .. } => graticule(seen, piece, bucket, wrong),
        Piece::Locator { .. } => Placed::Unseen,
    }
}

pub fn answer(id: &str, placed: &Placed) -> Value {
    let points = |list: &[[f64; 2]]| json!(list.iter().map(|p| json!(p)).collect::<Vec<_>>());
    match placed {
        Placed::Bar(bar) => json!({
            "bar": {"km": bar.km, "px": bar.px, "length": bar.length, "unit": bar.unit.name(),
                    "ends": points(&bar.ends), "ticks": bar.ticks},
            "refused": null,
        }),
        Placed::Varies(ratio) => json!({
            "bar": null,
            "refused": {"code": SCALE_VARIES, "item": id, "ratio": ratio},
        }),
        Placed::Ends(ends) => json!({"ends": points(ends)}),
        Placed::Arrow { angle, at } => json!({"angle": angle, "at": at}),
        Placed::Grid(lines, labels) => json!({
            "lines": lines.iter().map(|l| json!({"kind": l.kind.name(), "deg": l.deg, "points": points(&l.points)})).collect::<Vec<_>>(),
            "labels": labels.iter().map(|l| json!({"kind": l.kind.name(), "deg": l.deg, "text": l.text, "at": l.at})).collect::<Vec<_>>(),
        }),
        Placed::Footprint(f) => json!({"footprint": points(&f.ground), "clipped": f.clipped}),
        Placed::Outline(line) => json!({"outline": points(line)}),
        Placed::Unseen => json!({"unseen": true}),
    }
}

pub fn bar_label(bar: &Bar) -> String {
    let places = if bar.length >= 1.0 {
        0
    } else {
        (-ops::log10(bar.length)).ceil() as usize
    };
    format!("{:.places$} {}", bar.length, bar.unit.name())
}
