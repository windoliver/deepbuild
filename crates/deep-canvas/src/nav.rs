use serde_json::{Map, Value};

use crate::camera::{
    add, cross, dot, rad, scale, Move, Offsets, Pose, Refused, User, Vec3, FLICKS_PER_SECOND,
};
use crate::ops::{cos, exp, expm1, sin, sqrt};

pub type Turn = [f64; 4];

fn object(value: Option<&Value>, path: &str, keys: &[&str]) -> Result<Map<String, Value>, Refused> {
    let fields = match value {
        None | Some(Value::Null) => return Ok(Map::new()),
        Some(Value::Object(fields)) => fields,
        Some(_) => return Err(Refused::new("out_of_range", path, "not an object")),
    };
    if let Some(key) = fields.keys().find(|k| !keys.contains(&k.as_str())) {
        return Err(Refused::new(
            "unknown_field",
            format!("{path}/{key}"),
            format!("not a field of {path}"),
        ));
    }
    Ok(fields.clone())
}

fn number(
    fields: &Map<String, Value>,
    path: &str,
    key: &str,
    default: Option<f64>,
) -> Result<f64, Refused> {
    match (fields.get(key), default) {
        (None | Some(Value::Null), Some(d)) => Ok(d),
        (value, _) => value
            .and_then(Value::as_f64)
            .filter(|n| n.is_finite())
            .ok_or_else(|| {
                Refused::new(
                    "out_of_range",
                    format!("{path}/{key}"),
                    "not a finite number",
                )
            }),
    }
}

fn switch(fields: &Map<String, Value>, path: &str, key: &str) -> Result<bool, Refused> {
    match fields.get(key) {
        None | Some(Value::Null) => Ok(false),
        Some(Value::Bool(on)) => Ok(*on),
        Some(_) => Err(Refused::new(
            "out_of_range",
            format!("{path}/{key}"),
            "true or false",
        )),
    }
}

fn above_zero(n: f64, path: &str, key: &str) -> Result<f64, Refused> {
    if n > 0.0 {
        Ok(n)
    } else {
        Err(Refused::new(
            "out_of_range",
            format!("{path}/{key}"),
            "not above 0",
        ))
    }
}

fn absent(value: Option<&Value>) -> bool {
    matches!(value, None | Some(Value::Null))
}

pub(crate) fn fling(value: Option<&Value>, path: &str) -> Result<Option<f64>, Refused> {
    if absent(value) {
        return Ok(None);
    }
    let fields = object(value, path, &["decay"])?;
    Ok(Some(above_zero(
        number(&fields, path, "decay", None)?,
        path,
        "decay",
    )?))
}

pub(crate) fn idle_turn(value: Option<&Value>, path: &str) -> Result<Option<[f64; 2]>, Refused> {
    if absent(value) {
        return Ok(None);
    }
    let fields = object(value, path, &["after", "rate"])?;
    let after = number(&fields, path, "after", None)?;
    if after < 0.0 {
        return Err(Refused::new(
            "out_of_range",
            format!("{path}/after"),
            "below 0",
        ));
    }
    Ok(Some([after, number(&fields, path, "rate", None)?]))
}

pub(crate) fn moves(value: Option<&Value>, path: &str) -> Result<Move, Refused> {
    match value {
        None | Some(Value::Null) => return Ok(Move::Orbit),
        Some(Value::String(s)) if s == "orbit" => return Ok(Move::Orbit),
        _ => {}
    }
    let wrong = || {
        Refused::new(
            "out_of_range",
            path,
            "orbit, walk {eye, radius, speed} or fly {speed, roll}",
        )
    };
    let tagged = value
        .and_then(Value::as_object)
        .filter(|o| o.len() == 1)
        .and_then(|o| o.iter().next());
    let (kind, fields) = match (value, tagged) {
        (Some(Value::String(word)), _) => (word.as_str(), None),
        (_, Some((kind, fields))) => (kind.as_str(), Some(fields)),
        _ => return Err(wrong()),
    };
    let at = format!("{path}/{kind}");
    match kind {
        "walk" => {
            let f = object(fields, &at, &["eye", "radius", "speed"])?;
            Ok(Move::Walk {
                eye: above_zero(number(&f, &at, "eye", Some(1.6))?, &at, "eye")?,
                radius: above_zero(number(&f, &at, "radius", Some(0.3))?, &at, "radius")?,
                speed: above_zero(number(&f, &at, "speed", Some(1.4))?, &at, "speed")?,
            })
        }
        "fly" => {
            let f = object(fields, &at, &["speed", "roll"])?;
            Ok(Move::Fly {
                speed: above_zero(number(&f, &at, "speed", Some(5.0))?, &at, "speed")?,
                roll: switch(&f, &at, "roll")?,
            })
        }
        _ => Err(wrong()),
    }
}

pub fn rotate(q: Turn, v: Vec3) -> Vec3 {
    let u = [q[1], q[2], q[3]];
    let t = scale(cross(u, v), 2.0);
    add(add(v, scale(t, q[0])), cross(u, t))
}

pub fn about(axis: Vec3, degrees: f64) -> Turn {
    let half = rad(degrees) / 2.0;
    let s = sin(half);
    [cos(half), axis[0] * s, axis[1] * s, axis[2] * s]
}

pub fn then(first: Turn, second: Turn) -> Turn {
    let [w1, x1, y1, z1] = second;
    let [w2, x2, y2, z2] = first;
    let q = [
        w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
        w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
        w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
        w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
    ];
    let n = sqrt(q.iter().map(|c| c * c).sum());
    q.map(|c| c / n)
}

pub fn part(turn: Turn, share: f64) -> Turn {
    let whole = if turn[0] < 0.0 { -1.0 } else { 1.0 };
    let [w, x, y, z] = turn.map(|c| c * whole * share);
    let q = [w + 1.0 - share, x, y, z];
    let n = sqrt(q.iter().map(|c| c * c).sum());
    q.map(|c| c / n)
}

pub fn coast(velocity: f64, decay: f64, seconds: f64) -> f64 {
    -velocity * decay * expm1(-seconds / decay)
}

pub fn idled(after_rate: [f64; 2], seconds: f64) -> f64 {
    after_rate[1] * (seconds - after_rate[0]).max(0.0)
}

pub fn free_turn(turn: Turn, pose: &Pose, yaw: f64, pitch: f64) -> Turn {
    let (right, up, _) = pose.basis();
    then(then(turn, about(up, yaw)), about(scale(right, -1.0), pitch))
}

pub fn level_turn(turn: Turn, pose: &Pose, yaw: f64, pitch: f64) -> Turn {
    let (right, ..) = pose.basis();
    then(
        then(turn, about([0.0, 1.0, 0.0], yaw)),
        about(scale(right, -1.0), pitch),
    )
}

pub fn ground_step(pose: &Pose, step: Vec3) -> Vec3 {
    let (right, up, forward) = pose.basis();
    let level = |v: Vec3| {
        let n = sqrt(v[0] * v[0] + v[2] * v[2]);
        if n > 0.0 {
            [v[0] / n, 0.0, v[2] / n]
        } else {
            [0.0; 3]
        }
    };
    let along = level(if forward[1].abs() < up[1].abs() {
        forward
    } else {
        up
    });
    let (ux, uy) = (dot(step, right), dot(step, up));
    let a = level(right);
    [a[0] * ux + along[0] * uy, 0.0, a[2] * ux + along[2] * uy]
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Anchor {
    pub at: i64,
    pub from: Offsets,
    pub velocity: [f64; 2],
}

impl Anchor {
    pub fn amount(&self, user: &User, t: i64, reduced_motion: bool) -> [f64; 2] {
        if reduced_motion {
            return [0.0, 0.0];
        }
        let seconds = (t - self.at) as f64 / FLICKS_PER_SECOND as f64;
        let mut amount = match user.fling {
            Some(decay) => self.velocity.map(|v| coast(v, decay, seconds)),
            None => [0.0, 0.0],
        };
        if let Some(idle) = user.idle_turn {
            amount[0] += idled(idle, seconds);
        }
        amount
    }

    pub fn velocity_at(&self, user: &User, t: i64) -> [f64; 2] {
        let Some(decay) = user.fling else {
            return [0.0, 0.0];
        };
        let seconds = (t - self.at) as f64 / FLICKS_PER_SECOND as f64;
        self.velocity.map(|v| v * exp(-seconds / decay))
    }

    pub fn coasting(&self, user: &User, t: i64) -> bool {
        let left = self.velocity_at(user, t);
        user.fling
            .is_some_and(|decay| left.iter().any(|v| v.abs() * decay > COASTED))
    }
}

const COASTED: f64 = 1e-9;

pub fn release_speed(px: f64, seconds: f64) -> f64 {
    if seconds <= 0.0 {
        return 0.0;
    }
    (px / seconds * 1024.0).round() / 1024.0
}

const SKIN: f64 = 1e-9;
const TOUCHING: f64 = 1e-9;
const STEP_UP: f64 = 0.3;

fn floor_under(solids: &[[Vec3; 2]], x: f64, z: f64, feet: f64) -> Option<f64> {
    solids
        .iter()
        .filter(|[lo, hi]| {
            (lo[0]..=hi[0]).contains(&x) && (lo[2]..=hi[2]).contains(&z) && hi[1] <= feet + STEP_UP
        })
        .map(|[_, hi]| hi[1])
        .reduce(f64::max)
}

struct Shell {
    lo: [f64; 2],
    hi: [f64; 2],
    reach: f64,
}

impl Shell {
    fn outward(&self, p: [f64; 2]) -> ([f64; 2], f64) {
        let q = [
            p[0].clamp(self.lo[0], self.hi[0]),
            p[1].clamp(self.lo[1], self.hi[1]),
        ];
        let d = [p[0] - q[0], p[1] - q[1]];
        let n = sqrt(d[0] * d[0] + d[1] * d[1]);
        if n > 0.0 {
            return ([d[0] / n, d[1] / n], n);
        }
        let gaps = [
            p[0] - self.lo[0],
            self.hi[0] - p[0],
            p[1] - self.lo[1],
            self.hi[1] - p[1],
        ];
        let side = (0..4)
            .min_by(|&a, &b| gaps[a].total_cmp(&gaps[b]))
            .unwrap_or(0);
        (
            [[-1.0, 0.0], [1.0, 0.0], [0.0, -1.0], [0.0, 1.0]][side],
            -gaps[side],
        )
    }

    fn entry(&self, p: [f64; 2], d: [f64; 2]) -> Option<f64> {
        let c = self.reach;
        let boxes = [
            ([self.lo[0] - c, self.lo[1]], [self.hi[0] + c, self.hi[1]]),
            ([self.lo[0], self.lo[1] - c], [self.hi[0], self.hi[1] + c]),
        ];
        let mut best: Option<f64> = None;
        let mut take = |t: f64| {
            let t = t.max(0.0);
            if t <= 1.0 && best.is_none_or(|b| t < b) {
                best = Some(t);
            }
        };
        for (lo, hi) in boxes {
            let (mut enter, mut leave) = (f64::NEG_INFINITY, f64::INFINITY);
            let mut misses = false;
            for k in 0..2 {
                if d[k] == 0.0 {
                    misses |= p[k] < lo[k] || p[k] > hi[k];
                    continue;
                }
                let (a, b) = ((lo[k] - p[k]) / d[k], (hi[k] - p[k]) / d[k]);
                enter = enter.max(a.min(b));
                leave = leave.min(a.max(b));
            }
            if !misses && enter <= leave && enter >= -TOUCHING {
                take(enter);
            }
        }
        for corner in [
            self.lo,
            [self.lo[0], self.hi[1]],
            [self.hi[0], self.lo[1]],
            self.hi,
        ] {
            let f = [p[0] - corner[0], p[1] - corner[1]];
            let a = d[0] * d[0] + d[1] * d[1];
            let b = f[0] * d[0] + f[1] * d[1];
            let disc = b * b - a * (f[0] * f[0] + f[1] * f[1] - c * c);
            let t = (-b - sqrt(disc.max(0.0))) / a;
            if a > 0.0 && disc >= 0.0 && t >= -TOUCHING {
                take(t);
            }
        }
        best
    }
}

pub fn walk(solids: &[[Vec3; 2]], eye: Vec3, reach: Vec3, height: f64, radius: f64) -> Vec3 {
    let y = floor_under(solids, eye[0], eye[2], eye[1] - height).map_or(eye[1], |f| f + height);
    let shells: Vec<Shell> = solids
        .iter()
        .filter_map(|[lo, hi]| {
            let gap = (lo[1] - y).max(y - hi[1]).max(0.0);
            (gap < radius).then(|| Shell {
                lo: [lo[0], lo[2]],
                hi: [hi[0], hi[2]],
                reach: sqrt(radius * radius - gap * gap) + SKIN,
            })
        })
        .collect();
    let (mut p, mut d) = ([eye[0], eye[2]], [reach[0], reach[2]]);
    for _ in 0..6 {
        let length = sqrt(d[0] * d[0] + d[1] * d[1]);
        if length == 0.0 {
            break;
        }
        let mut first: Option<(f64, [f64; 2])> = None;
        for shell in &shells {
            let (n, distance) = shell.outward(p);
            let inward = |n: [f64; 2]| n[0] * d[0] + n[1] * d[1] < -1e-12 * length;
            let hit = if distance < shell.reach - SKIN / 2.0 {
                inward(n).then_some((0.0, n))
            } else {
                shell.entry(p, d).and_then(|t| {
                    let n = shell.outward([p[0] + d[0] * t, p[1] + d[1] * t]).0;
                    inward(n).then_some((t, n))
                })
            };
            if let Some(h) = hit.filter(|h| first.is_none_or(|f| h.0 < f.0)) {
                first = Some(h);
            }
        }
        let Some((t, n)) = first else {
            p = [p[0] + d[0], p[1] + d[1]];
            break;
        };
        p = [p[0] + d[0] * t, p[1] + d[1] * t];
        let rest = [d[0] * (1.0 - t), d[1] * (1.0 - t)];
        let into = rest[0] * n[0] + rest[1] * n[1];
        d = [rest[0] - n[0] * into, rest[1] - n[1] * into];
    }
    let y = floor_under(solids, p[0], p[1], y - height).map_or(y, |f| f + height);
    [p[0], y, p[1]]
}
