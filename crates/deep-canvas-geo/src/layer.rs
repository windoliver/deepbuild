use std::sync::{Arc, Mutex};

use deep_canvas::ops;

use crate::line::{lon_lat, strays, unit_vector};
use crate::projection::{wrapped, Domain, Projection};
use crate::shapes::Shapes;

pub const SIMPLIFIED_PX: f64 = 0.5;

const HELD_PX: f64 = 0.45;
const EDGE_STEP_DEG: f64 = 2.0;
const SHEETS: usize = 12;

pub type Line = Vec<[f64; 2]>;

#[derive(Clone, Debug, Default)]
pub struct Area {
    pub contours: Vec<Line>,
    pub bounds: [f64; 4],
    pub size: f64,
}

#[derive(Debug)]
pub struct Sheet {
    pub bucket: i32,
    pub arcs: Vec<Vec<Line>>,
    pub regions: Vec<Area>,
}

struct Layer {
    shapes: Arc<Shapes>,
    projection: Projection,
    placed: Vec<[f64; 2]>,
    cut: Vec<bool>,
}

type Vertex = [f64; 3];

struct Window {
    planes: Vec<([f64; 3], f64)>,
    ball: bool,
}

impl Window {
    fn of(projection: &Projection) -> Window {
        match projection.domain {
            Domain::Lat([lo, hi]) => Window {
                planes: vec![
                    ([1.0, 0.0, 0.0], 180.0),
                    ([-1.0, 0.0, 0.0], 180.0),
                    ([0.0, 1.0, 0.0], -lo),
                    ([0.0, -1.0, 0.0], hi),
                ],
                ball: false,
            },
            Domain::Cap(deg) => Window {
                planes: vec![(
                    unit_vector(projection.center),
                    if deg == 90.0 {
                        0.0
                    } else {
                        -ops::cos(ops::rad(deg))
                    },
                )],
                ball: true,
            },
        }
    }

    fn holds(plane: &([f64; 3], f64), v: Vertex) -> f64 {
        plane.0[0] * v[0] + plane.0[1] * v[1] + plane.0[2] * v[2] + plane.1
    }

    fn meet(plane: &([f64; 3], f64), a: Vertex, b: Vertex) -> Vertex {
        let (p, q) = (Self::holds(plane, a), Self::holds(plane, b));
        let t = p / (p - q);
        [0, 1, 2].map(|i| a[i] + (b[i] - a[i]) * t)
    }

    fn clipped(&self, ring: Vec<Vertex>) -> Vec<Vertex> {
        self.planes.iter().fold(ring, |ring, plane| {
            let mut out = Vec::with_capacity(ring.len() + 4);
            for (i, b) in ring.iter().enumerate() {
                let a = ring[(i + ring.len() - 1) % ring.len()];
                let (from, to) = (Self::holds(plane, a) >= 0.0, Self::holds(plane, *b) >= 0.0);
                if from != to {
                    out.push(Self::meet(plane, a, *b));
                }
                if to {
                    out.push(*b);
                }
            }
            out
        })
    }

    fn span(&self, mut a: Vertex, mut b: Vertex) -> Option<[Vertex; 2]> {
        for plane in &self.planes {
            match (Self::holds(plane, a) >= 0.0, Self::holds(plane, b) >= 0.0) {
                (true, true) => {}
                (true, false) => b = Self::meet(plane, a, b),
                (false, true) => a = Self::meet(plane, a, b),
                (false, false) => return None,
            }
        }
        Some([a, b])
    }

    fn along_an_edge(&self, a: Vertex, b: Vertex) -> bool {
        let on = |p: &([f64; 3], f64), v| Self::holds(p, v).abs() < 1e-9;
        self.planes.iter().any(|p| on(p, a) && on(p, b))
    }
}

fn ball_place(projection: &Projection, v: Vertex) -> [f64; 2] {
    let [lon, lat] = lon_lat(v);
    projection.plane(projection.dlon(lon), lat)
}

fn vertices(projection: &Projection, points: &[[f64; 2]], window: &Window) -> Vec<Vertex> {
    if window.ball {
        return points.iter().map(|p| unit_vector(*p)).collect();
    }
    let mut out: Vec<Vertex> = Vec::with_capacity(points.len());
    for (i, p) in points.iter().enumerate() {
        let d = match out.last() {
            Some(before) => before[0] + wrapped(p[0] - points[i - 1][0]),
            None => projection.dlon(p[0]),
        };
        out.push([d, p[1], 0.0]);
    }
    out
}

fn turns(v: &[Vertex]) -> Vec<f64> {
    let (lo, hi) = v
        .iter()
        .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), p| {
            (lo.min(p[0]), hi.max(p[0]))
        });
    let from = ((-180.0 - hi) / 360.0).ceil() as i32;
    let to = ((180.0 - lo) / 360.0).floor() as i32;
    (from..=to).map(|k| 360.0 * f64::from(k)).collect()
}

fn place(projection: &Projection, v: Vertex, window: &Window) -> [f64; 2] {
    if window.ball {
        ball_place(projection, v)
    } else {
        projection.plane(v[0], v[1])
    }
}

fn cut_ring(projection: &Projection, points: &[[f64; 2]], window: &Window) -> Vec<Line> {
    let mut v = vertices(projection, points, window);
    if !window.ball && v.len() > 1 {
        let around =
            v[v.len() - 1][0] + wrapped(points[0][0] - points[points.len() - 1][0]) - v[0][0];
        if around.abs() > 180.0 {
            let north: f64 = v.iter().map(|p| p[1]).sum();
            let pole = if north > 0.0 { 90.0 } else { -90.0 };
            let (start, end) = (v[0], v[0][0] + around);
            v.push([end, start[1], 0.0]);
            v.push([end, pole, 0.0]);
            v.push([start[0], pole, 0.0]);
        }
    }
    let turns = if window.ball { vec![0.0] } else { turns(&v) };
    let mut out = Vec::new();
    for turn in turns {
        let moved = v.iter().map(|p| [p[0] + turn, p[1], p[2]]).collect();
        let ring = window.clipped(moved);
        let mut line = Vec::with_capacity(ring.len());
        for (i, b) in ring.iter().enumerate() {
            let a = ring[(i + ring.len() - 1) % ring.len()];
            if window.along_an_edge(a, *b) {
                let wide = if window.ball {
                    ops::deg(2.0 * ops::asin((0.5 * apart(a, *b)).min(1.0)))
                } else {
                    apart(a, *b)
                };
                let steps = (wide / EDGE_STEP_DEG).ceil().clamp(1.0, 720.0) as u32;
                line.extend((1..steps).map(|k| {
                    let t = f64::from(k) / f64::from(steps);
                    place(
                        projection,
                        [0, 1, 2].map(|i| a[i] + (b[i] - a[i]) * t),
                        window,
                    )
                }));
            }
            line.push(place(projection, *b, window));
        }
        if line.len() > 2 {
            out.push(line);
        }
    }
    out
}

pub fn ring(projection: &Projection, points: &[[f64; 2]]) -> Vec<Line> {
    cut_ring(projection, points, &Window::of(projection))
}

impl Layer {
    fn new(shapes: Arc<Shapes>, projection: Projection) -> Layer {
        let dlon: Vec<f64> = shapes
            .points
            .iter()
            .map(|p| projection.dlon(p[0]))
            .collect();
        let lat: Vec<f64> = shapes.points.iter().map(|p| p[1]).collect();
        let placed = projection.plane_batch(&dlon, &lat);
        let cut = shapes
            .arcs
            .iter()
            .map(|a| {
                a.clone().any(|i| !projection.holds(dlon[i], lat[i]))
                    || dlon[a.clone()]
                        .windows(2)
                        .any(|w| (w[1] - w[0]).abs() > 180.0)
            })
            .collect();
        Layer {
            shapes,
            projection,
            placed,
            cut,
        }
    }

    fn kept(&self, arc: usize, within: f64, stack: &mut Vec<[usize; 2]>, keep: &mut [bool]) {
        let run = self.shapes.arcs[arc].clone();
        let (first, last) = (run.start, run.end - 1);
        keep[first] = true;
        keep[last] = true;
        let mut from = first;
        if self.cut[arc] {
            for i in first..last {
                let [a, b] = [i, i + 1].map(|k| self.shapes.points[k]);
                let [p, q] = [a, b].map(|p| self.projection.dlon(p[0]));
                let apart = (p - q).abs() > 180.0;
                let out = !self.projection.holds(p, a[1]) || !self.projection.holds(q, b[1]);
                if apart || out {
                    keep[i] = true;
                    keep[i + 1] = true;
                    stack.push([from, i]);
                    from = i + 1;
                }
            }
        }
        stack.push([from, last]);
        while let Some([a, b]) = stack.pop() {
            if b <= a + 1 {
                continue;
            }
            let (pa, pb) = (self.placed[a], self.placed[b]);
            let (mut worst, mut at) = (within, a);
            for (k, p) in self.placed[a + 1..b].iter().enumerate() {
                let off = strays(*p, pa, pb);
                if off > worst {
                    (worst, at) = (off, a + 1 + k);
                }
            }
            if at > a {
                keep[at] = true;
                stack.push([a, at]);
                stack.push([at, b]);
            }
        }
    }

    fn cut_line(&self, points: &[[f64; 2]], window: &Window) -> Vec<Line> {
        let v = vertices(&self.projection, points, window);
        let turns = if window.ball { vec![0.0] } else { turns(&v) };
        let mut out = Vec::new();
        for turn in turns {
            let at = |p: Vertex| [p[0] + turn, p[1], p[2]];
            let mut piece: Vec<Vertex> = Vec::new();
            for w in v.windows(2) {
                let held = window.span(at(w[0]), at(w[1]));
                if piece.last().is_some() && held.map(|h| h[0]) != piece.last().copied() {
                    out.push(std::mem::take(&mut piece));
                }
                if let Some([a, b]) = held.filter(|h| h[0] != h[1]) {
                    if piece.is_empty() {
                        piece.push(a);
                    }
                    piece.push(b);
                }
            }
            out.push(piece);
        }
        out.retain(|p| p.len() > 1);
        (out.iter())
            .map(|p| {
                let at = p.iter().map(|v| place(&self.projection, *v, window));
                at.collect()
            })
            .collect()
    }

    fn sheet(&self, bucket: i32) -> Sheet {
        let within = HELD_PX * crate::px_in_u(bucket);
        let mut keep = vec![false; self.placed.len()];
        let mut stack = Vec::new();
        for arc in 0..self.shapes.arcs.len() {
            self.kept(arc, within, &mut stack, &mut keep);
        }
        let held: Vec<Vec<usize>> = (self.shapes.arcs.iter())
            .map(|run| run.clone().filter(|i| keep[*i]).collect())
            .collect();
        let window = Window::of(&self.projection);
        let arcs = held
            .iter()
            .zip(&self.cut)
            .map(|(held, cut)| {
                if *cut {
                    let points: Line = held.iter().map(|i| self.shapes.points[*i]).collect();
                    self.cut_line(&points, &window)
                } else {
                    vec![held.iter().map(|i| self.placed[*i]).collect()]
                }
            })
            .collect();
        let regions = (self.shapes.regions.iter())
            .map(|r| self.area(&r.polygons, &held, &window))
            .collect();
        Sheet {
            bucket,
            arcs,
            regions,
        }
    }

    fn area(
        &self,
        polygons: &[Vec<Vec<(u32, bool)>>],
        held: &[Vec<usize>],
        window: &Window,
    ) -> Area {
        let mut out = Area::default();
        for polygon in polygons {
            for (nth, ring) in polygon.iter().enumerate() {
                let mut at: Vec<usize> = Vec::new();
                for (arc, forward) in ring {
                    let run = &held[*arc as usize];
                    let open = run.len() - 1;
                    if *forward {
                        at.extend(&run[..open]);
                    } else {
                        at.extend(run[1..].iter().rev());
                    }
                }
                let cut = ring.iter().any(|(arc, _)| self.cut[*arc as usize]);
                let lines = if cut || self.seamed(&at) {
                    let points: Line = at.iter().map(|i| self.shapes.points[*i]).collect();
                    cut_ring(&self.projection, &points, window)
                } else {
                    vec![at.iter().map(|i| self.placed[*i]).collect()]
                };
                for mut line in lines {
                    let size = signed(&line);
                    if (size < 0.0) != (nth > 0) {
                        line.reverse();
                    }
                    out.size += if nth > 0 { -size.abs() } else { size.abs() };
                    out.contours.push(line);
                }
            }
        }
        out.bounds = bounds(out.contours.iter().flatten());
        out
    }

    fn seamed(&self, at: &[usize]) -> bool {
        let lon = |i: usize| self.projection.dlon(self.shapes.points[at[i]][0]);
        !matches!(self.projection.domain, Domain::Cap(_))
            && (0..at.len()).any(|i| (lon(i) - lon((i + 1) % at.len())).abs() > 180.0)
    }
}

fn apart(a: Vertex, b: Vertex) -> f64 {
    ops::sqrt((0..3).map(|i| (b[i] - a[i]) * (b[i] - a[i])).sum())
}

fn signed(line: &[[f64; 2]]) -> f64 {
    let o = line.first().copied().unwrap_or_default();
    let twice: f64 = (0..line.len())
        .map(|i| {
            let (a, b) = (line[i], line[(i + 1) % line.len()]);
            (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1])
        })
        .sum();
    twice / 2.0
}

pub fn bounds<'a>(points: impl Iterator<Item = &'a [f64; 2]>) -> [f64; 4] {
    let [x0, y0, x1, y1] = points.fold(
        [
            f64::INFINITY,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
        ],
        |b, p| {
            [
                b[0].min(p[0]),
                b[1].min(p[1]),
                b[2].max(p[0]),
                b[3].max(p[1]),
            ]
        },
    );
    if x0 > x1 {
        return [0.0; 4];
    }
    [x0, y0, x1 - x0, y1 - y0]
}

pub fn inside(contours: &[Line], p: [f64; 2]) -> bool {
    let crosses = |a: [f64; 2], b: [f64; 2]| {
        (a[1] > p[1]) != (b[1] > p[1])
            && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]
    };
    let count = |c: &Line| {
        (0..c.len())
            .filter(|i| crosses(c[*i], c[(i + 1) % c.len()]))
            .count()
    };
    contours.iter().map(count).sum::<usize>() % 2 == 1
}

impl Sheet {
    pub fn innermost(&self, p: [f64; 2], drawn: impl Fn(usize) -> bool) -> Option<usize> {
        let near = |b: &[f64; 4]| {
            b[0] <= p[0] && p[0] <= b[0] + b[2] && b[1] <= p[1] && p[1] <= b[1] + b[3]
        };
        (self.regions.iter().enumerate())
            .filter(|(i, r)| drawn(*i) && near(&r.bounds) && inside(&r.contours, p))
            .min_by(|a, b| a.1.size.total_cmp(&b.1.size))
            .map(|(i, _)| i)
    }
}

type Id = (String, String);

// cache: entries 2 projected shape assets, bytes 16 a vertex of each
static LAYERS: Mutex<Vec<(Id, Arc<Layer>)>> = Mutex::new(Vec::new());
// cache: entries 12 simplified buckets, bytes at most 48 a vertex of its shapes
static DRAWN: Mutex<Vec<(Id, Arc<Sheet>)>> = Mutex::new(Vec::new());

fn held<T, U>(
    list: &Mutex<Vec<(Id, Arc<T>)>>,
    then: impl Fn(&(Id, Arc<T>)) -> Option<U>,
) -> Option<U> {
    let mut list = list.lock().unwrap_or_else(|e| e.into_inner());
    let (i, found) = (list.iter().enumerate()).find_map(|(i, e)| Some((i, then(e)?)))?;
    list[..=i].rotate_right(1);
    Some(found)
}

fn hold<T>(list: &Mutex<Vec<(Id, Arc<T>)>>, most: usize, id: Id, made: Arc<T>) {
    let mut list = list.lock().unwrap_or_else(|e| e.into_inner());
    list.insert(0, (id, made));
    list.truncate(most);
}

pub fn drawn(sha: &str, projection: &Projection, bucket: i32) -> Option<Arc<Sheet>> {
    let id = (sha.to_string(), projection.id());
    held(&DRAWN, |(at, s)| {
        (*at == id && s.bucket == bucket).then(|| s.clone())
    })
}

pub fn sheet(sha: &str, projection: &Projection, bucket: i32) -> Result<Arc<Sheet>, String> {
    if let Some(found) = drawn(sha, projection, bucket) {
        return Ok(found);
    }
    let id = (sha.to_string(), projection.id());
    let layer = match held(&LAYERS, |(at, l)| (*at == id).then(|| l.clone())) {
        Some(found) => found,
        None => {
            let made = Arc::new(Layer::new(crate::shapes::read(sha)?, projection.clone()));
            hold(&LAYERS, 2, id.clone(), made.clone());
            made
        }
    };
    let made = Arc::new(layer.sheet(bucket));
    hold(&DRAWN, SHEETS, id, made.clone());
    Ok(made)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Stroke {
    pub arc: usize,
    pub border: usize,
    pub ghost: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Wrong {
    #[default]
    None,
    EachRing,
    EveryBorder,
}

pub type Side = Option<String>;

fn met(sides: &[u32], by: &[Side]) -> bool {
    let mut held = sides.iter().map(|g| &by[*g as usize]);
    let Some(first) = held.next() else {
        return false;
    };
    let any = first.is_some() || sides.iter().any(|g| by[*g as usize].is_some());
    any && (sides.len() == 1 || held.any(|side| side != first))
}

pub fn strokes(
    shapes: &Shapes,
    borders: &[Vec<Side>],
    ghost: Option<(usize, &[Side])>,
    wrong: Wrong,
) -> Vec<Stroke> {
    let mut out = Vec::new();
    if let Some((border, before)) = ghost {
        for (arc, sides) in shapes.sides.iter().enumerate() {
            let now = met(sides, &borders[border]);
            if met(sides, before) && (!now || wrong == Wrong::EveryBorder) {
                out.push(Stroke {
                    arc,
                    border,
                    ghost: true,
                });
            }
        }
    }
    let first = |sides: &[u32]| borders.iter().position(|by| met(sides, by));
    if wrong == Wrong::EachRing {
        let rings = shapes
            .regions
            .iter()
            .flat_map(|r| r.polygons.iter().flatten().flatten());
        out.extend(rings.filter_map(|(arc, _)| {
            let arc = *arc as usize;
            let border = first(&shapes.sides[arc])?;
            Some(Stroke {
                arc,
                border,
                ghost: false,
            })
        }));
        return out;
    }
    out.extend(shapes.sides.iter().enumerate().filter_map(|(arc, sides)| {
        let border = first(sides)?;
        Some(Stroke {
            arc,
            border,
            ghost: false,
        })
    }));
    out
}

#[cfg(test)]
mod tests;
