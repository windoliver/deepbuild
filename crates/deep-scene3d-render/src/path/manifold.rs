use std::array::from_fn;

use deep_canvas_scene3d::deviation::Bvh;
use deep_canvas_scene3d::geom::V3;

pub const LONGEST_CHAIN: usize = 4;
pub const MOST_ITERATIONS: u8 = 8;
const TOLERANCE: f64 = 1e-5;
const START_DRAWS: u32 = 64;
const MANIFOLD_DRAWS: u32 = 0x6d6e_6664;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Caustics {
    pub max_iterations: u8,
    pub max_chain: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    Refract,
    Reflect,
}

#[derive(Clone, Copy, Debug)]
pub struct Light {
    pub at: V3,
    pub normal: V3,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Walk {
    pub converged: bool,
    pub iterations: u8,
    pub weight: f64,
    pub vertices: [V3; LONGEST_CHAIN],
}

pub struct Body {
    bvh: Bvh,
    corners: Vec<[V3; 3]>,
    normals: Vec<[V3; 3]>,
    ior: f64,
}

#[derive(Clone, Copy, Default)]
struct Vertex {
    at: V3,
    face: V3,
    normal: V3,
    tangents: [V3; 2],
    turns: [V3; 2],
}

type Block = [[f64; 2]; 2];
type Columns = [[f64; 3]; 2];

struct Linear {
    residual: f64,
    on_their_sides: bool,
    moves: [Columns; LONGEST_CHAIN],
    first_leg: V3,
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn plus(a: V3, b: V3, k: f64) -> V3 {
    from_fn(|i| a[i] + b[i] * k)
}

fn minus(a: V3, b: V3) -> V3 {
    plus(a, b, -1.0)
}

fn times(a: V3, k: f64) -> V3 {
    a.map(|x| x * k)
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn unit(a: V3) -> V3 {
    times(a, 1.0 / dot(a, a).sqrt())
}

fn across(v: V3, n: V3) -> V3 {
    plus(v, n, -dot(v, n))
}

fn basis(n: V3) -> [V3; 2] {
    let sign = 1f64.copysign(n[2]);
    let a = -1.0 / (sign + n[2]);
    let b = n[0] * n[1] * a;
    [
        [1.0 + sign * n[0] * n[0] * a, sign * b, -sign * n[0]],
        [b, sign + n[1] * n[1] * a, -n[1]],
    ]
}

fn weighted(corners: &[V3; 3], [u, v]: [f64; 2]) -> V3 {
    let from_first = plus(times(corners[0], 1.0 - u - v), corners[1], u);
    plus(from_first, corners[2], v)
}

fn product<const N: usize>(a: &Block, b: &[[f64; N]; 2]) -> [[f64; N]; 2] {
    from_fn(|r| from_fn(|c| a[r][0] * b[0][c] + a[r][1] * b[1][c]))
}

fn difference<const N: usize>(a: &[[f64; N]; 2], b: &[[f64; N]; 2]) -> [[f64; N]; 2] {
    from_fn(|r| from_fn(|c| a[r][c] - b[r][c]))
}

fn inverse(m: &Block) -> Block {
    let k = 1.0 / (m[0][0] * m[1][1] - m[0][1] * m[1][0]);
    [[m[1][1] * k, -m[0][1] * k], [-m[1][0] * k, m[0][0] * k]]
}

fn eliminated(
    lower: &[Block],
    diagonal: &mut [Block],
    upper: &[Block],
    right: &mut [Columns; LONGEST_CHAIN],
) {
    let last = diagonal.len() - 1;
    for i in 1..=last {
        let factor = product(&lower[i], &inverse(&diagonal[i - 1]));
        diagonal[i] = difference(&diagonal[i], &product(&factor, &upper[i - 1]));
        right[i] = difference(&right[i], &product(&factor, &right[i - 1]));
    }
    right[last] = product(&inverse(&diagonal[last]), &right[last]);
    for i in (0..last).rev() {
        let known = difference(&right[i], &product(&upper[i], &right[i + 1]));
        right[i] = product(&inverse(&diagonal[i]), &known);
    }
}

fn lowbias32(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

pub fn path_hash(seed: u64, frame: u32, pixel: [u32; 2], sample: u32) -> u32 {
    [
        seed as u32,
        (seed >> 32) as u32,
        frame,
        pixel[0],
        pixel[1],
        sample,
    ]
    .iter()
    .fold(0, |h, v| lowbias32(h ^ v))
}

struct Draws {
    seed: u32,
    drawn: u32,
}

impl Draws {
    fn unit(&mut self) -> f64 {
        self.drawn += 1;
        f64::from(lowbias32(self.seed ^ self.drawn)) / 4_294_967_296.0
    }
}

impl Body {
    pub fn new(corners: Vec<[V3; 3]>, normals: Vec<[V3; 3]>, ior: f64) -> Body {
        assert_eq!(corners.len(), normals.len());
        Body {
            bvh: Bvh::new(corners.clone()),
            corners,
            normals,
            ior,
        }
    }

    pub fn walk(
        &self,
        receiver: V3,
        light: Light,
        chain: &[Event],
        caustics: Caustics,
        hash: u32,
    ) -> Walk {
        let most = caustics.max_iterations.min(MOST_ITERATIONS);
        let longest = LONGEST_CHAIN.min(usize::from(caustics.max_chain));
        let unsolved = Walk {
            iterations: most,
            ..Walk::default()
        };
        if chain.is_empty() || chain.len() > longest {
            return unsolved;
        }
        let Some(mut vertices) = self.start(receiver, chain, hash) else {
            return unsolved;
        };
        let (mut iterations, mut step) = (0, 1.0);
        loop {
            let held = &vertices[..chain.len()];
            let linear = self.linear(receiver, light, chain, held);
            if linear.residual < TOLERANCE {
                let weight = weight(&vertices[0], &linear);
                if !linear.on_their_sides || !weight.is_finite() || weight <= 0.0 {
                    return unsolved;
                }
                return Walk {
                    converged: true,
                    iterations,
                    weight,
                    vertices: vertices.map(|v| v.at),
                };
            }
            vertices = loop {
                if iterations == most {
                    return unsolved;
                }
                iterations += 1;
                if let Some(moved) = self.moved(receiver, chain, held, &linear.moves, step) {
                    step = 1.0;
                    break moved;
                }
                step *= 0.5;
            };
        }
    }

    fn start(&self, receiver: V3, chain: &[Event], hash: u32) -> Option<[Vertex; LONGEST_CHAIN]> {
        let mut draws = Draws {
            seed: lowbias32(hash ^ MANIFOLD_DRAWS),
            drawn: 0,
        };
        (0..START_DRAWS).find_map(|_| {
            let triangle = (draws.unit() * self.corners.len() as f64) as usize;
            let (root, v) = (draws.unit().sqrt(), draws.unit());
            let aim = weighted(self.corners.get(triangle)?, [root * (1.0 - v), root * v]);
            self.traced(receiver, minus(aim, receiver), chain)
        })
    }

    fn traced(
        &self,
        mut from: V3,
        mut along: V3,
        chain: &[Event],
    ) -> Option<[Vertex; LONGEST_CHAIN]> {
        let mut vertices = [Vertex::default(); LONGEST_CHAIN];
        let mut inside = false;
        for (vertex, event) in vertices.iter_mut().zip(chain) {
            *vertex = self.met(from, along, inside)?;
            along = self.bent(unit(along), vertex.normal, *event, inside)?;
            from = vertex.at;
            inside ^= *event == Event::Refract;
        }
        Some(vertices)
    }

    fn moved(
        &self,
        receiver: V3,
        chain: &[Event],
        held: &[Vertex],
        moves: &[Columns; LONGEST_CHAIN],
        step: f64,
    ) -> Option<[Vertex; LONGEST_CHAIN]> {
        let mut vertices = [Vertex::default(); LONGEST_CHAIN];
        let (mut from, mut inside) = (receiver, false);
        for (i, event) in chain.iter().enumerate() {
            let [s, t] = held[i].tangents;
            let slid = plus(held[i].at, s, moves[i][0][0] * step);
            let aim = plus(slid, t, moves[i][1][0] * step);
            vertices[i] = self.met(from, minus(aim, from), inside)?;
            from = vertices[i].at;
            inside ^= *event == Event::Refract;
        }
        Some(vertices)
    }

    fn met(&self, from: V3, along: V3, inside: bool) -> Option<Vertex> {
        if !along.iter().all(|x| x.is_finite()) {
            return None;
        }
        let (distance, triangle) = self.bvh.first(from, along, f64::INFINITY, |_| true)?;
        let vertex = self.vertex(triangle, plus(from, along, distance));
        ((dot(along, vertex.face) > 0.0) == inside).then_some(vertex)
    }

    fn vertex(&self, triangle: usize, at: V3) -> Vertex {
        let corners = &self.corners[triangle];
        let normals = &self.normals[triangle];
        let edges = [minus(corners[1], corners[0]), minus(corners[2], corners[0])];
        let area = cross(edges[0], edges[1]);
        let share = |v: V3| {
            let k = 1.0 / dot(area, area);
            [
                dot(cross(v, edges[1]), area) * k,
                dot(cross(edges[0], v), area) * k,
            ]
        };
        let face = unit(area);
        let tangents = basis(face);
        let blend = weighted(normals, share(minus(at, corners[0])));
        let normal = unit(blend);
        let turns = tangents.map(|t| {
            let [u, v] = share(t);
            let turn = plus(
                times(minus(normals[1], normals[0]), u),
                minus(normals[2], normals[0]),
                v,
            );
            times(across(turn, normal), 1.0 / dot(blend, blend).sqrt())
        });
        Vertex {
            at,
            face,
            normal,
            tangents,
            turns,
        }
    }

    fn iors(&self, event: Event, inside: bool) -> [f64; 2] {
        let of = |inside: bool| if inside { self.ior } else { 1.0 };
        [of(inside), of(inside ^ (event == Event::Refract))]
    }

    fn bent(&self, along: V3, normal: V3, event: Event, inside: bool) -> Option<V3> {
        let facing = times(normal, if inside { -1.0 } else { 1.0 });
        let cosine = -dot(along, facing);
        if cosine <= 0.0 {
            return None;
        }
        if event == Event::Reflect {
            return Some(plus(along, facing, 2.0 * cosine));
        }
        let [before, after] = self.iors(event, inside);
        let ratio = before / after;
        let through = 1.0 - ratio * ratio * (1.0 - cosine * cosine);
        (through > 0.0).then(|| plus(times(along, ratio), facing, ratio * cosine - through.sqrt()))
    }

    fn linear(&self, receiver: V3, light: Light, chain: &[Event], held: &[Vertex]) -> Linear {
        let last = held.len() - 1;
        let mut lower = [[[0.0; 2]; 2]; LONGEST_CHAIN];
        let mut diagonal = lower;
        let mut upper = lower;
        let mut linear = Linear {
            residual: 0.0,
            on_their_sides: true,
            moves: [[[0.0; 3]; 2]; LONGEST_CHAIN],
            first_leg: minus(held[0].at, receiver),
        };
        let mut inside = false;
        for (i, vertex) in held.iter().enumerate() {
            let back = minus(if i == 0 { receiver } else { held[i - 1].at }, vertex.at);
            let on = minus(if i == last { light.at } else { held[i + 1].at }, vertex.at);
            let lengths = [back, on].map(|v| dot(v, v).sqrt());
            let ways = [times(back, 1.0 / lengths[0]), times(on, 1.0 / lengths[1])];
            let iors = self.iors(chain[i], inside);
            let leaves_inside = inside ^ (chain[i] == Event::Refract);
            let half = plus(times(ways[0], iors[0]), ways[1], iors[1]);
            let axes = basis(vertex.normal);
            let swing = |end: usize, v: V3| times(across(v, ways[end]), iors[end] / lengths[end]);
            let moved_by = |end: usize, by: [V3; 2]| -> Block {
                from_fn(|r| from_fn(|c| dot(axes[r], swing(end, by[c]))))
            };

            if i > 0 {
                lower[i] = moved_by(0, held[i - 1].tangents);
            }
            let beyond = match i == last {
                true => basis(light.normal),
                false => held[i + 1].tangents,
            };
            upper[i] = moved_by(1, beyond);
            let ends = [0, 1].map(|end| moved_by(end, vertex.tangents));
            let along_normal = dot(vertex.normal, half);
            diagonal[i] = from_fn(|r| {
                from_fn(|c| {
                    -ends[0][r][c] - ends[1][r][c] - dot(axes[r], vertex.turns[c]) * along_normal
                })
            });

            let off = axes.map(|a| dot(a, half));
            linear.residual = linear.residual.max(off[0].hypot(off[1]));
            linear.moves[i] = from_fn(|r| match i == last {
                true => [-off[r], -upper[i][r][0], -upper[i][r][1]],
                false => [-off[r], 0.0, 0.0],
            });
            linear.on_their_sides &= [vertex.face, vertex.normal].iter().all(|n| {
                (dot(ways[0], *n) < 0.0) == inside && (dot(ways[1], *n) < 0.0) == leaves_inside
            });
            inside = leaves_inside;
        }
        eliminated(&lower, &mut diagonal[..=last], &upper, &mut linear.moves);
        linear
    }
}

fn weight(first: &Vertex, linear: &Linear) -> f64 {
    let m = &linear.moves[0];
    let spread = (m[0][1] * m[1][2] - m[0][2] * m[1][1]).abs();
    let leg = linear.first_leg;
    let distance_squared = dot(leg, leg);
    let cosine = dot(unit(leg), first.face).abs();
    spread * cosine / distance_squared
}
