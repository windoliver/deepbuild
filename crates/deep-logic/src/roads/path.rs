use deep_canvas::ops;

const SAMPLE: f64 = 1.0;
const TURN_PER_SAMPLE: f64 = 0.12;
const NEAR: f64 = 1e-9;
const TOUCHES: f64 = 1e-3;
const GENTLE: f64 = 0.05;
const SIDEWAYS: f64 = 2.5;
pub const CUTS: f64 = 0.8;

pub fn hypot(v: [f64; 2]) -> f64 {
    ops::sqrt(v[0] * v[0] + v[1] * v[1])
}

pub fn between(a: [f64; 2], b: [f64; 2]) -> [f64; 2] {
    [b[0] - a[0], b[1] - a[1]]
}

pub fn dot(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}

pub fn cross(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

pub fn unit(v: [f64; 2]) -> [f64; 2] {
    let n = hypot(v).max(f64::MIN_POSITIVE);
    [v[0] / n, v[1] / n]
}

pub fn turned(from: [f64; 2], to: [f64; 2]) -> f64 {
    ops::atan2(cross(from, to), dot(from, to))
}

pub fn rounds(half: f64, least: f64) -> f64 {
    least.max(CUTS / (1.0 / ops::cos(half) - 1.0))
}

#[derive(Clone, Copy, Debug)]
pub struct Rect {
    pub at: [f64; 2],
    pub way: [f64; 2],
    pub half: [f64; 2],
}

impl Rect {
    pub fn rear(&self) -> [f64; 2] {
        [0, 1].map(|i| self.at[i] - self.way[i] * self.half[0])
    }

    pub fn apart(&self, other: &Rect) -> bool {
        let d = between(self.at, other.at);
        if dot(d, d) > 2.0 * (dot(self.half, self.half) + dot(other.half, other.half)) {
            return true;
        }
        let (u, v) = (self.way, other.way);
        let (cos, sin) = (dot(u, v).abs(), cross(u, v).abs());
        let near = |along: [f64; 2], a: &Rect, b: &Rect| {
            dot(d, along).abs() < a.half[0] + b.half[0] * cos + b.half[1] * sin - TOUCHES
                && cross(d, along).abs() < a.half[1] + b.half[0] * sin + b.half[1] * cos - TOUCHES
        };
        !(near(u, self, other) && near(v, other, self))
    }

    fn off(&self, p: [f64; 2]) -> f64 {
        let d = between(self.at, p);
        hypot([
            (dot(d, self.way).abs() - self.half[0]).max(0.0),
            (cross(d, self.way).abs() - self.half[1]).max(0.0),
        ])
    }

    fn corners(&self) -> [[f64; 2]; 4] {
        [[-1.0, -1.0], [-1.0, 1.0], [1.0, -1.0], [1.0, 1.0]].map(|[i, j]| {
            let (on, side) = (i * self.half[0], j * self.half[1]);
            let [x, y] = self.way;
            [
                self.at[0] + x * on - y * side,
                self.at[1] + y * on + x * side,
            ]
        })
    }

    pub fn gap(&self, other: &Rect) -> f64 {
        let theirs = other.corners().map(|p| self.off(p));
        let mine = self.corners().map(|p| other.off(p));
        theirs.into_iter().chain(mine).fold(f64::INFINITY, f64::min)
    }
}

#[derive(Clone, Debug, Default)]
pub struct Path {
    pub points: Vec<[f64; 2]>,
    pub along: Vec<f64>,
}

impl Path {
    pub fn of(points: Vec<[f64; 2]>) -> Path {
        let mut held: Vec<[f64; 2]> = Vec::with_capacity(points.len());
        for p in points {
            if held
                .last()
                .is_none_or(|q: &[f64; 2]| hypot(between(*q, p)) > NEAR)
            {
                held.push(p);
            }
        }
        let mut along = vec![0.0];
        for w in held.windows(2) {
            along.push(along[along.len() - 1] + hypot(between(w[0], w[1])));
        }
        Path {
            points: held,
            along,
        }
    }

    pub fn length(&self) -> f64 {
        self.along.last().copied().unwrap_or_default()
    }

    pub fn way(&self, i: usize) -> [f64; 2] {
        unit(between(self.points[i], self.points[i + 1]))
    }

    pub fn first_way(&self) -> [f64; 2] {
        self.way(0)
    }

    pub fn last_way(&self) -> [f64; 2] {
        self.way(self.points.len() - 2)
    }

    pub fn segment(&self, s: f64) -> usize {
        let i = self.along.partition_point(|a| *a <= s);
        i.clamp(1, self.points.len() - 1) - 1
    }

    pub fn share(&self, s: f64) -> (usize, f64) {
        let i = self.segment(s);
        let long = self.along[i + 1] - self.along[i];
        (i, (s - self.along[i]) / long)
    }

    pub fn across(&self, (i, share): (usize, f64)) -> f64 {
        self.along[i] + share * (self.along[i + 1] - self.along[i])
    }

    pub fn at(&self, s: f64) -> [f64; 2] {
        let i = self.segment(s);
        let (p, d) = (self.points[i], self.way(i));
        let into = s - self.along[i];
        [p[0] + d[0] * into, p[1] + d[1] * into]
    }

    pub fn nearest(&self, p: [f64; 2]) -> (f64, f64) {
        let mut best = (f64::INFINITY, 0.0);
        for i in 0..self.points.len() - 1 {
            let (a, d) = (self.points[i], self.way(i));
            let long = self.along[i + 1] - self.along[i];
            let r = between(a, p);
            let into = (r[0] * d[0] + r[1] * d[1]).clamp(0.0, long);
            let off = hypot([r[0] - d[0] * into, r[1] - d[1] * into]);
            if off < best.0 {
                best = (off, self.along[i] + into);
            }
        }
        best
    }

    pub fn reversed(&self) -> Path {
        Path::of(self.points.iter().rev().copied().collect())
    }

    pub fn cut(&self, from: f64, to: f64) -> Path {
        let mut held = vec![self.at(from)];
        for (p, s) in self.points.iter().zip(&self.along) {
            if *s > from + NEAR && *s < to - NEAR {
                held.push(*p);
            }
        }
        held.push(self.at(to));
        Path::of(held)
    }

    pub fn beside(&self, right: f64) -> Path {
        let last = self.points.len() - 1;
        let side = |i: usize| {
            let d = self.way(i);
            [-d[1], d[0]]
        };
        let moved = (0..=last).map(|i| {
            let (a, b) = (side(i.max(1) - 1), side(i.min(last - 1)));
            let mid = unit([a[0] + b[0], a[1] + b[1]]);
            let reach = right / (mid[0] * a[0] + mid[1] * a[1]).max(0.5);
            let p = self.points[i];
            [p[0] + mid[0] * reach, p[1] + mid[1] * reach]
        });
        Path::of(moved.collect())
    }

    pub fn joining(a: [f64; 2], leaving: [f64; 2], b: [f64; 2], arriving: [f64; 2]) -> Path {
        let gap = between(a, b);
        let turn = turned(leaving, arriving);
        let cross = leaving[0] * arriving[1] - leaving[1] * arriving[0];
        let handle = |half: f64| 4.0 / 3.0 * ops::tan(half / 2.0) / ops::tan(half);
        let (h, k) = if turn.abs() < 0.2 {
            let third = hypot(gap) / 3.0;
            (third, third)
        } else {
            let to = (gap[0] * arriving[1] - gap[1] * arriving[0]) / cross;
            let from = (leaving[0] * gap[1] - leaving[1] * gap[0]) / cross;
            if to > 0.0 && from > 0.0 {
                let part = handle(turn.abs().min(2.8) / 2.0);
                (to * part, from * part)
            } else {
                let part = hypot(gap) / 2.0;
                (part, part)
            }
        };
        let p = [
            a,
            [a[0] + leaving[0] * h, a[1] + leaving[1] * h],
            [b[0] - arriving[0] * k, b[1] - arriving[1] * k],
            b,
        ];
        let straight = turn.abs() < 1e-3 && turned(leaving, gap).abs() < 1e-3;
        let pieces = if straight {
            1
        } else {
            let bent = turn.abs() + 2.0 * turned(leaving, gap).abs();
            (hypot(gap) / SAMPLE)
                .max(bent / TURN_PER_SAMPLE)
                .ceil()
                .clamp(4.0, 48.0) as usize
        };
        let on = (0..=pieces).map(|i| {
            let t = i as f64 / pieces as f64;
            let u = 1.0 - t;
            let w = [u * u * u, 3.0 * u * u * t, 3.0 * u * t * t, t * t * t];
            [0, 1].map(|c| (0..4).map(|j| w[j] * p[j][c]).sum::<f64>())
        });
        Path::of(on.collect())
    }

    pub fn speeds(&self, most: f64, ends: f64, brakes: f64) -> Vec<f64> {
        let last = self.points.len() - 1;
        let mut out = vec![ends.min(most); last + 1];
        for i in (0..last).rev() {
            let bend = if i > 0 {
                turned(self.way(i - 1), self.way(i)).abs()
            } else {
                0.0
            };
            let radius = 0.5 * (self.along[i + 1] - self.along[i.max(1) - 1]) / bend.max(NEAR);
            let slows =
                out[i + 1] * out[i + 1] + 2.0 * brakes * (self.along[i + 1] - self.along[i]);
            out[i] = ops::sqrt((SIDEWAYS * radius).min(slows)).min(most);
        }
        out
    }

    pub fn rounded(&self, least: f64) -> Path {
        let mut out = vec![self.points[0]];
        for i in 1..self.points.len() - 1 {
            let (p, a, b) = (self.points[i], self.way(i - 1), self.way(i));
            let half = 0.5 * turned(a, b);
            if half.abs() < GENTLE {
                out.push(p);
                continue;
            }
            let room = (self.along[i + 1] - self.along[i]).min(self.along[i] - self.along[i - 1]);
            let tan = ops::tan(half.abs());
            let back = (0.45 * room).min(rounds(half.abs(), least) * tan);
            let radius = back / tan * half.signum();
            let from = [p[0] - a[0] * back, p[1] - a[1] * back];
            let centre = [from[0] - a[1] * radius, from[1] + a[0] * radius];
            let spoke = between(centre, from);
            let pieces = (2.0 * half.abs() / TURN_PER_SAMPLE).ceil() as usize;
            out.extend((0..=pieces).map(|k| {
                let angle = 2.0 * half * k as f64 / pieces as f64;
                let (sin, cos) = (ops::sin(angle), ops::cos(angle));
                [
                    centre[0] + spoke[0] * cos - spoke[1] * sin,
                    centre[1] + spoke[0] * sin + spoke[1] * cos,
                ]
            }));
        }
        out.push(self.points[self.points.len() - 1]);
        Path::of(out)
    }

    pub fn then(&self, next: &Path) -> Path {
        Path::of([&self.points[..], &next.points].concat())
    }

    pub fn piece(&self, from: f64, to: f64, half: f64) -> Rect {
        let (a, b) = (self.at(from), self.at(to));
        Rect {
            at: [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])],
            way: unit(between(a, b)),
            half: [0.5 * hypot(between(a, b)), half],
        }
    }

    pub fn body(&self, nose: f64, [length, width]: [f64; 2]) -> (f64, Rect) {
        let (a, b) = (self.at(nose - length), self.at(nose));
        let way = unit(between(a, b));
        let half = [0.5 * length, 0.5 * width];
        let at = [b[0] - way[0] * half[0], b[1] - way[1] * half[0]];
        let tail = nose - 2.0 * length + hypot(between(a, b));
        (tail, Rect { at, way, half })
    }
}
