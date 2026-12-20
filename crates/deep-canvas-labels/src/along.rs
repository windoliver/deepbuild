use deep_canvas::ops;

use crate::Bitmap;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    On,
    Above,
    Below,
}

impl Side {
    pub fn read(s: &str) -> Option<Side> {
        Some(match s {
            "on" => Side::On,
            "above" => Side::Above,
            "below" => Side::Below,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Reason {
    Bend,
    OutsideFrame,
    Collision,
    TooLong,
}

impl Reason {
    pub fn name(self) -> &'static str {
        match self {
            Reason::Bend => "bend",
            Reason::OutsideFrame => "outside_frame",
            Reason::Collision => "collision",
            Reason::TooLong => "too_long",
        }
    }
}

pub type Fraction = (u32, u32);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Plant {
    #[default]
    None,
    FlipsEachGlyph,
    RunBoxOccupancy,
    SpacedByCenters,
}

impl Plant {
    pub fn named(name: &str) -> Option<Plant> {
        Some(match name {
            "flips_each_glyph" => Plant::FlipsEachGlyph,
            "run_box_occupancy" => Plant::RunBoxOccupancy,
            "spaced_by_centers" => Plant::SpacedByCenters,
            _ => return None,
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Along {
    pub path: Vec<[f64; 2]>,
    pub side: Side,
    pub offset: f64,
    pub stretches: u8,
    pub max_bend: f64,
    pub repeat: Option<f64>,
    pub advances: Vec<f64>,
    pub graphemes: Vec<usize>,
    pub ascent: f64,
    pub descent: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Glyph {
    pub x: f64,
    pub y: f64,
    pub angle: f64,
    pub advance: f64,
}

impl Glyph {
    pub fn end(&self) -> [f64; 2] {
        [
            self.x + ops::cos(self.angle) * self.advance,
            self.y + ops::sin(self.angle) * self.advance,
        ]
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Run {
    pub glyphs: Vec<Glyph>,
    pub refused: Option<Reason>,
}

pub struct Space {
    pub zoom: f64,
    pub origin: [f64; 2],
    pub size: [f64; 2],
    pub padding: f64,
    pub plant: Plant,
}

#[derive(Clone)]
struct Line {
    points: Vec<[f64; 2]>,
    starts: Vec<f64>,
    length: f64,
}

impl Line {
    fn of(points: Vec<[f64; 2]>) -> Line {
        let mut kept: Vec<[f64; 2]> = Vec::with_capacity(points.len());
        for p in points {
            if kept.last() != Some(&p) {
                kept.push(p);
            }
        }
        let mut starts = Vec::with_capacity(kept.len());
        let mut length = 0.0;
        for w in kept.windows(2) {
            starts.push(length);
            length += ops::hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]);
        }
        Line {
            points: kept,
            starts,
            length,
        }
    }

    fn segment(&self, s: f64) -> (usize, f64) {
        let k = self
            .starts
            .partition_point(|&x| x <= s)
            .saturating_sub(1)
            .min(self.starts.len().saturating_sub(1));
        let (a, b) = (self.points[k], self.points[k + 1]);
        let len = ops::hypot(b[0] - a[0], b[1] - a[1]);
        (k, ((s - self.starts[k]) / len).clamp(0.0, 1.0))
    }

    fn at(&self, s: f64) -> ([f64; 2], f64) {
        let (k, f) = self.segment(s.clamp(0.0, self.length));
        let (a, b) = (self.points[k], self.points[k + 1]);
        (
            [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
            ops::atan2(b[1] - a[1], b[0] - a[0]),
        )
    }

    fn reversed(&self) -> Line {
        Line::of(self.points.iter().rev().copied().collect())
    }

    fn shifted(&self, d: f64) -> Line {
        let normal = |k: usize| {
            let (a, b) = (self.points[k], self.points[k + 1]);
            let len = ops::hypot(b[0] - a[0], b[1] - a[1]);
            [(b[1] - a[1]) / len, -(b[0] - a[0]) / len]
        };
        let last = self.points.len() - 1;
        let points = (0..=last)
            .map(|k| {
                let v = self.points[k];
                let n = if k == 0 {
                    normal(0)
                } else if k == last {
                    normal(last - 1)
                } else {
                    let (p, q) = (normal(k - 1), normal(k));
                    let scale = 1.0 / (1.0 + p[0] * q[0] + p[1] * q[1]).max(0.25);
                    [(p[0] + q[0]) * scale, (p[1] + q[1]) * scale]
                };
                [v[0] + d * n[0], v[1] + d * n[1]]
            })
            .collect();
        Line::of(points)
    }
}

fn fractions(n: u8) -> Vec<Fraction> {
    let mut out = Vec::with_capacity(usize::from(n));
    let mut level = 2u32;
    while out.len() < usize::from(n) {
        for k in (1..level).step_by(2) {
            if out.len() < usize::from(n) {
                out.push((k, level));
            }
        }
        level = level.saturating_mul(2);
    }
    out
}

fn turn(a: f64, b: f64) -> f64 {
    (b - a + ops::PI).rem_euclid(ops::TAU) - ops::PI
}

pub fn union(boxes: impl Iterator<Item = [f64; 4]>) -> [f64; 4] {
    let (lo, hi) = boxes.fold(
        ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]),
        |(lo, hi), b| {
            (
                [lo[0].min(b[0]), lo[1].min(b[1])],
                [hi[0].max(b[0] + b[2]), hi[1].max(b[1] + b[3])],
            )
        },
    );
    [lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]]
}

fn grown(b: [f64; 4], by: f64) -> [f64; 4] {
    [b[0] - by, b[1] - by, b[2] + 2.0 * by, b[3] + 2.0 * by]
}

impl Along {
    fn width(&self) -> f64 {
        self.advances.iter().sum()
    }

    fn lift(&self) -> f64 {
        match self.side {
            Side::Above => self.offset + self.descent,
            Side::Below => -(self.offset + self.ascent),
            Side::On => -(self.ascent - self.descent) / 2.0,
        }
    }

    pub fn glyph_box(&self, g: &Glyph) -> [f64; 4] {
        let (s, c) = (ops::sin(g.angle), ops::cos(g.angle));
        let corners = [
            [0.0, -self.ascent],
            [g.advance, -self.ascent],
            [g.advance, self.descent],
            [0.0, self.descent],
        ]
        .map(|[x, y]| [g.x + x * c - y * s, g.y + x * s + y * c, 0.0, 0.0]);
        union(corners.into_iter())
    }

    fn occupied(&self, run: &Run, plant: Plant) -> Vec<[f64; 4]> {
        let boxes = run.glyphs.iter().map(|g| self.glyph_box(g));
        if plant == Plant::RunBoxOccupancy {
            vec![union(boxes)]
        } else {
            boxes.collect()
        }
    }

    fn lay(&self, line: &Line, center: f64, plant: Plant) -> Run {
        let width = self.width();
        let (a, b) = (
            line.at(center - width / 2.0).0,
            line.at(center + width / 2.0).0,
        );
        let leftward = b[0] < a[0] || (b[0] == a[0] && b[1] > a[1]);
        let flipped = leftward && plant == Plant::FlipsEachGlyph;
        let (walk, along) = if leftward && !flipped {
            (line.reversed(), line.length - center)
        } else {
            (line.clone(), center)
        };
        let base = walk.shifted(if flipped { -self.lift() } else { self.lift() });
        let (k, f) = walk.segment(along);
        let from = |j: usize| base.starts.get(j).copied().unwrap_or(base.length);
        let start = from(k) + f * (from(k + 1) - from(k)) - width / 2.0;
        let n = self.advances.len().max(1) as f64;
        let mut pen = 0.0;
        let mut glyphs = Vec::with_capacity(self.advances.len());
        for (i, &advance) in self.advances.iter().enumerate() {
            let mid = if plant == Plant::SpacedByCenters {
                start + (i as f64 + 0.5) * width / n
            } else {
                start + pen + advance / 2.0
            };
            pen += advance;
            let (p, angle) = base.at(mid);
            let angle = if flipped { angle + ops::PI } else { angle };
            let (s, c) = (ops::sin(angle), ops::cos(angle));
            glyphs.push(Glyph {
                x: p[0] - c * advance / 2.0,
                y: p[1] - s * advance / 2.0,
                angle,
                advance,
            });
        }
        Run {
            glyphs,
            refused: None,
        }
    }

    fn fit(&self, run: &Run, space: &Space, bitmap: &Bitmap) -> Option<Reason> {
        let limit = ops::rad(self.max_bend) + 1e-9;
        if run
            .glyphs
            .windows(2)
            .any(|w| turn(w[0].angle, w[1].angle).abs() > limit)
        {
            return Some(Reason::Bend);
        }
        let [w, h] = space.size;
        let inside = run.glyphs.iter().all(|g| {
            let b = self.glyph_box(g);
            b[0] >= 0.0 && b[1] >= 0.0 && b[0] + b[2] <= w && b[1] + b[3] <= h
        });
        if !inside {
            return Some(Reason::OutsideFrame);
        }
        self.occupied(run, space.plant)
            .into_iter()
            .any(|b| bitmap.any(grown(b, space.padding)))
            .then_some(Reason::Collision)
    }

    pub(super) fn place(
        &self,
        space: &Space,
        bitmap: &mut Bitmap,
    ) -> Result<(Option<Fraction>, Vec<Run>), Reason> {
        let line = Line::of(
            self.path
                .iter()
                .map(|p| {
                    [
                        (p[0] - space.origin[0]) * space.zoom,
                        (p[1] - space.origin[1]) * space.zoom,
                    ]
                })
                .collect(),
        );
        let width = self.width();
        if line.points.len() < 2 || width > 0.9 * line.length {
            return Err(Reason::TooLong);
        }
        let mut worst = Reason::Bend;
        if let Some(every) = self.repeat.filter(|e| *e > 0.0) {
            let n = (line.length / every).floor().max(1.0);
            let first = (line.length - (n - 1.0) * every) / 2.0;
            let mut runs = Vec::new();
            for k in 0..n as usize {
                let mut run = self.lay(&line, first + k as f64 * every, space.plant);
                run.refused = self.fit(&run, space, bitmap);
                match run.refused {
                    Some(r) => worst = worst.max(r),
                    None => self.mark(&run, space, bitmap),
                }
                runs.push(run);
            }
            return if runs.iter().any(|r| r.refused.is_none()) {
                Ok((None, runs))
            } else {
                Err(worst)
            };
        }
        let lo = width / 2.0;
        let hi = line.length - width / 2.0;
        for f in fractions(self.stretches) {
            let at = f64::from(f.0) / f64::from(f.1) * line.length;
            let run = self.lay(&line, at.clamp(lo, hi), space.plant);
            match self.fit(&run, space, bitmap) {
                Some(r) => worst = worst.max(r),
                None => {
                    self.mark(&run, space, bitmap);
                    return Ok((Some(f), vec![run]));
                }
            }
        }
        Err(worst)
    }

    fn mark(&self, run: &Run, space: &Space, bitmap: &mut Bitmap) {
        for b in self.occupied(run, space.plant) {
            bitmap.set(grown(b, space.padding));
        }
    }
}
