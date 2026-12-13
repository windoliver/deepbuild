use deep_canvas_physics::nav::V3;

const HEADER: usize = 44;
const SHAPE: usize = 76;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Kind {
    Box,
    Sphere,
    Capsule,
    Cylinder,
}

#[derive(Clone, Debug)]
struct Shape {
    kind: Kind,
    pos: V3,
    rot: [f64; 4],
    sizes: V3,
}

#[derive(Clone, Debug)]
pub struct Level {
    pub source: String,
    shapes: Vec<Shape>,
}

fn f32_at(b: &[u8], at: usize) -> f64 {
    f64::from(f32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]]))
}

fn u32_at(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

impl Level {
    pub fn of(bytes: &[u8]) -> Result<Level, String> {
        if bytes.len() < HEADER || &bytes[..4] != b"SHPS" || u32_at(bytes, 4) != 1 {
            return Err("it is no static.shapes@1 asset's bytes".into());
        }
        let source = bytes[8..40].iter().map(|b| format!("{b:02x}")).collect();
        let count = u32_at(bytes, 40) as usize;
        if bytes.len() != HEADER + count * SHAPE {
            return Err(format!(
                "it holds {} bytes, not the {} its {count} shapes take",
                bytes.len(),
                HEADER + count * SHAPE
            ));
        }
        let shapes = (0..count)
            .map(|i| {
                let at = HEADER + i * SHAPE;
                let kind = match u32_at(bytes, at + 32) {
                    0 => Kind::Box,
                    1 => Kind::Sphere,
                    2 => Kind::Capsule,
                    3 => Kind::Cylinder,
                    k => return Err(format!("shapes[{i}].kind is {k}, no kind the layout names")),
                };
                let v3 = |o: usize| {
                    [
                        f32_at(bytes, at + o),
                        f32_at(bytes, at + o + 4),
                        f32_at(bytes, at + o + 8),
                    ]
                };
                let rot = [
                    f32_at(bytes, at + 48),
                    f32_at(bytes, at + 52),
                    f32_at(bytes, at + 56),
                    f32_at(bytes, at + 60),
                ];
                Ok(Shape {
                    kind,
                    pos: v3(36),
                    rot,
                    sizes: v3(64),
                })
            })
            .collect::<Result<_, _>>()?;
        Ok(Level { source, shapes })
    }

    pub fn blocks(&self, a: V3, b: V3) -> bool {
        self.shapes.iter().any(|s| s.meets(a, b))
    }
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn unrotate(q: [f64; 4], v: V3) -> V3 {
    let n = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
    let (u, w) = if n > 0.0 {
        ([-q[0] / n, -q[1] / n, -q[2] / n], q[3] / n)
    } else {
        ([0.0; 3], 1.0)
    };
    let t = cross(u, v).map(|c| 2.0 * c);
    let ut = cross(u, t);
    [
        v[0] + w * t[0] + ut[0],
        v[1] + w * t[1] + ut[1],
        v[2] + w * t[2] + ut[2],
    ]
}

fn clip(mut lo: f64, mut hi: f64, p: f64, d: f64, min: f64, max: f64) -> Option<(f64, f64)> {
    if d.abs() < 1e-12 {
        return (p >= min && p <= max).then_some((lo, hi));
    }
    let (t0, t1) = ((min - p) / d, (max - p) / d);
    lo = lo.max(t0.min(t1));
    hi = hi.min(t0.max(t1));
    (lo <= hi).then_some((lo, hi))
}

fn segment_gap(p: V3, d: V3, q: V3, e: V3) -> f64 {
    let r = sub(p, q);
    let (a, b, c, f, g) = (dot(d, d), dot(d, e), dot(e, e), dot(d, r), dot(e, r));
    let along = |t: f64| {
        if a > 1e-12 {
            ((b * t - f) / a).clamp(0.0, 1.0)
        } else {
            0.0
        }
    };
    let (s, t) = if c <= 1e-12 {
        (along(0.0), 0.0)
    } else {
        let denom = a * c - b * b;
        let s = if denom > 1e-12 {
            ((b * g - c * f) / denom).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let t = (b * s + g) / c;
        if t < 0.0 {
            (along(0.0), 0.0)
        } else if t > 1.0 {
            (along(1.0), 1.0)
        } else {
            (s, t)
        }
    };
    let gap = sub(
        [p[0] + s * d[0], p[1] + s * d[1], p[2] + s * d[2]],
        [q[0] + t * e[0], q[1] + t * e[1], q[2] + t * e[2]],
    );
    dot(gap, gap).sqrt()
}

impl Shape {
    fn meets(&self, a: V3, b: V3) -> bool {
        let p = unrotate(self.rot, sub(a, self.pos));
        let d = sub(unrotate(self.rot, sub(b, self.pos)), p);
        let [s0, s1, _] = self.sizes;
        match self.kind {
            Kind::Box => (0..3)
                .try_fold((0.0, 1.0), |(lo, hi), k| {
                    clip(lo, hi, p[k], d[k], -self.sizes[k], self.sizes[k])
                })
                .is_some(),
            Kind::Sphere => segment_gap(p, d, [0.0; 3], [0.0; 3]) <= s0,
            Kind::Capsule => segment_gap(p, d, [0.0, -s0, 0.0], [0.0, 2.0 * s0, 0.0]) <= s1,
            Kind::Cylinder => {
                let Some((lo, hi)) = clip(0.0, 1.0, p[1], d[1], -s0, s0) else {
                    return false;
                };
                let (qa, qb, qc) = (
                    d[0] * d[0] + d[2] * d[2],
                    2.0 * (p[0] * d[0] + p[2] * d[2]),
                    p[0] * p[0] + p[2] * p[2] - s1 * s1,
                );
                if qa < 1e-12 {
                    return qc <= 0.0;
                }
                let disc = qb * qb - 4.0 * qa * qc;
                if disc < 0.0 {
                    return false;
                }
                let r = disc.sqrt();
                let (t0, t1) = ((-qb - r) / (2.0 * qa), (-qb + r) / (2.0 * qa));
                t0.max(lo) <= t1.min(hi)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn level(kind: u32, pos: V3, sizes: V3) -> Level {
        let mut b = b"SHPS".to_vec();
        b.extend(1u32.to_le_bytes());
        b.extend([0u8; 32]);
        b.extend(1u32.to_le_bytes());
        let mut id = b"wall".to_vec();
        id.resize(32, 0);
        b.extend(id);
        b.extend(kind.to_le_bytes());
        for v in pos
            .iter()
            .chain([0.0, 0.0, 0.0, 1.0].iter())
            .chain(sizes.iter())
        {
            b.extend((*v as f32).to_le_bytes());
        }
        Level::of(&b).expect("one shape")
    }

    #[test]
    fn a_wall_box_blocks_the_line_through_it_and_not_the_line_past_its_end() {
        let wall = level(0, [0.0, 1.5, 5.0], [3.0, 1.5, 0.1]);
        assert!(wall.blocks([0.0, 1.6, 0.0], [0.0, 0.9, 10.0]));
        assert!(!wall.blocks([0.0, 1.6, 0.0], [8.0, 0.9, 10.0]));
        assert!(!wall.blocks([0.0, 3.2, 0.0], [0.0, 3.1, 10.0]));
    }

    #[test]
    fn round_shapes_block_by_their_radius() {
        let ball = level(1, [0.0, 1.0, 5.0], [0.5, 0.0, 0.0]);
        assert!(ball.blocks([0.0, 1.0, 0.0], [0.0, 1.0, 10.0]));
        assert!(!ball.blocks([0.6, 1.0, 0.0], [0.6, 1.0, 10.0]));
        let post = level(3, [0.0, 1.0, 5.0], [1.0, 0.5, 0.0]);
        assert!(post.blocks([0.4, 1.9, 0.0], [0.4, 1.9, 10.0]));
        assert!(!post.blocks([0.0, 2.1, 0.0], [0.0, 2.1, 10.0]));
        let pill = level(2, [0.0, 1.0, 5.0], [1.0, 0.5, 0.0]);
        assert!(pill.blocks([0.0, 2.4, 0.0], [0.0, 2.4, 10.0]));
        assert!(!pill.blocks([0.0, 2.6, 0.0], [0.0, 2.6, 10.0]));
    }
}
