use deep_canvas::ops;

use super::heightmap::MARCH;
use super::solve::{plane_root, Arc, Ground, NEWTON};
use super::spec::{Axis, Plane, NO_DRAG};
use super::{dot, len, scale, V3};

const NO_SURFACE: f64 = 1e30;
const JOINED_WITHIN: f64 = 1e-9;
const RESTING_WITHIN: f64 = 1e-9;
const PAST_A_SURFACE: f64 = 1e-6;

pub type Face = ([V3; 3], V3);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Facing {
    Against,
    Along,
    Any,
}

impl Facing {
    fn keeps(self, face: &Face, axis: Axis) -> bool {
        let toward = dot(face.1, axis.look());
        match self {
            Facing::Against => toward < 0.0,
            Facing::Along => toward > 0.0,
            Facing::Any => toward != 0.0,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid {
    pub axis: Axis,
    pub u0: f64,
    pub v0: f64,
    pub cell: f64,
    pub nu: usize,
    pub nv: usize,
}

impl Grid {
    pub fn over(faces: &[Face], axis: Axis, cell: f64) -> Grid {
        let (_, _, ui, vi) = axis.depth_sign_u_v();
        let mut lo = [f64::INFINITY; 2];
        let mut hi = [f64::NEG_INFINITY; 2];
        for p in faces.iter().flat_map(|f| f.0) {
            lo = [lo[0].min(p[ui]), lo[1].min(p[vi])];
            hi = [hi[0].max(p[ui]), hi[1].max(p[vi])];
        }
        let side = |a: f64, b: f64| (((b - a) / cell).ceil() as usize).max(1);
        Grid {
            axis,
            u0: lo[0],
            v0: lo[1],
            cell,
            nu: side(lo[0], hi[0]),
            nv: side(lo[1], hi[1]),
        }
    }

    pub fn cells(&self) -> usize {
        self.nu * self.nv
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Sheet {
    pub grid: Grid,
    pub layers: usize,
    pub depths: Vec<f64>,
    pub near: f64,
    pub far: f64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Maps {
    pub sheets: Vec<Sheet>,
}

impl Maps {
    pub fn bytes(&self) -> u64 {
        let cells: usize = self.sheets.iter().map(|s| s.depths.len()).sum();
        cells as u64 * super::rule::MAP_BYTES_PER_CELL
    }
}

pub fn span_in(t: &[[f64; 3]; 3], cu: [f64; 2], cv: [f64; 2]) -> Option<(f64, f64)> {
    let inside = |p: &[f64; 3]| p[0] >= cu[0] && p[0] <= cu[1] && p[1] >= cv[0] && p[1] <= cv[1];
    let mut span: Option<(f64, f64)> = None;
    let mut take = |s: f64| span = Some(span.map_or((s, s), |(lo, hi)| (lo.min(s), hi.max(s))));
    for p in t.iter().filter(|p| inside(p)) {
        take(p[2]);
    }
    for k in 0..3 {
        let (a, b) = (t[k], t[(k + 1) % 3]);
        for (axis, value) in [(0, cu[0]), (0, cu[1]), (1, cv[0]), (1, cv[1])] {
            let d = b[axis] - a[axis];
            if d == 0.0 {
                continue;
            }
            let s = (value - a[axis]) / d;
            if (0.0..=1.0).contains(&s) {
                let p = [
                    a[0] + (b[0] - a[0]) * s,
                    a[1] + (b[1] - a[1]) * s,
                    a[2] + (b[2] - a[2]) * s,
                ];
                let eps = 1e-12 * (1.0 + value.abs());
                if p[0] >= cu[0] - eps
                    && p[0] <= cu[1] + eps
                    && p[1] >= cv[0] - eps
                    && p[1] <= cv[1] + eps
                {
                    take(p[2]);
                }
            }
        }
    }
    let (au, av) = (t[1][0] - t[0][0], t[1][1] - t[0][1]);
    let (bu, bv) = (t[2][0] - t[0][0], t[2][1] - t[0][1]);
    let det = au * bv - av * bu;
    if det != 0.0 {
        for u in cu {
            for v in cv {
                let (pu, pv) = (u - t[0][0], v - t[0][1]);
                let x = (pu * bv - pv * bu) / det;
                let y = (au * pv - av * pu) / det;
                if x >= 0.0 && y >= 0.0 && x + y <= 1.0 {
                    take(t[0][2] + x * (t[1][2] - t[0][2]) + y * (t[2][2] - t[0][2]));
                }
            }
        }
    }
    span
}

impl Sheet {
    pub fn bake(faces: &[Face], grid: Grid, layers: usize, facing: Facing) -> Sheet {
        let (k, sign, ui, vi) = grid.axis.depth_sign_u_v();
        let (nu, nv, cell) = (grid.nu, grid.nv, grid.cell);
        let mut spans: Vec<(u32, f64, f64)> = Vec::new();
        for face in faces.iter().filter(|f| facing.keeps(f, grid.axis)) {
            let t = face.0.map(|p| [p[ui], p[vi], sign * p[k]]);
            let cells = |c: usize, o: f64, n: usize| {
                let lo = t[0][c].min(t[1][c]).min(t[2][c]);
                let hi = t[0][c].max(t[1][c]).max(t[2][c]);
                let cell_of = |x: f64| (((x - o) / cell).floor().max(0.0) as usize).min(n - 1);
                cell_of(lo)..=cell_of(hi)
            };
            for j in cells(1, grid.v0, nv) {
                for i in cells(0, grid.u0, nu) {
                    let e = cell * 1e-9;
                    let cu = [
                        grid.u0 + i as f64 * cell + e,
                        grid.u0 + (i + 1) as f64 * cell - e,
                    ];
                    let cv = [
                        grid.v0 + j as f64 * cell + e,
                        grid.v0 + (j + 1) as f64 * cell - e,
                    ];
                    if let Some((lo, hi)) = span_in(&t, cu, cv) {
                        spans.push(((j * nu + i) as u32, lo, hi));
                    }
                }
            }
        }
        spans.sort_unstable_by(|a, b| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)));
        let mut depths = vec![NO_SURFACE; layers * nu * nv];
        let (mut near, mut far) = (f64::INFINITY, f64::NEG_INFINITY);
        let mut at = 0;
        while at < spans.len() {
            let (c, mut lo, mut hi) = spans[at];
            let mut layer = 0;
            at += 1;
            loop {
                let more = at < spans.len() && spans[at].0 == c;
                if more && spans[at].1 <= hi + JOINED_WITHIN * (1.0 + hi.abs()) {
                    hi = hi.max(spans[at].2);
                    at += 1;
                    continue;
                }
                if layer < layers {
                    depths[layer * nu * nv + c as usize] = lo;
                    near = near.min(lo);
                    far = far.max(lo);
                    layer += 1;
                }
                if !more {
                    break;
                }
                (lo, hi) = (spans[at].1, spans[at].2);
                at += 1;
            }
        }
        Sheet {
            grid,
            layers,
            depths,
            near,
            far,
        }
    }

    fn depth(&self, layer: usize, i: usize, j: usize) -> f64 {
        self.depths[(layer * self.grid.nv + j) * self.grid.nu + i]
    }

    fn inside(&self, u: f64, v: f64) -> bool {
        let g = &self.grid;
        u >= g.u0
            && u <= g.u0 + g.nu as f64 * g.cell
            && v >= g.v0
            && v <= g.v0 + g.nv as f64 * g.cell
    }

    fn cell_at(&self, u: f64, v: f64) -> Option<(usize, usize)> {
        let g = &self.grid;
        let along =
            |x: f64, o: f64, n: usize| (((x - o) / g.cell).floor().max(0.0) as usize).min(n - 1);
        self.inside(u, v)
            .then(|| (along(u, g.u0, g.nu), along(v, g.v0, g.nv)))
    }

    fn layers_at(&self, cell: (usize, usize)) -> impl Iterator<Item = f64> + '_ {
        (0..self.layers).map(move |l| self.depth(l, cell.0, cell.1))
    }

    fn nearest_to(&self, about: f64, cell: (usize, usize)) -> Option<f64> {
        self.layers_at(cell)
            .filter(|d| *d < NO_SURFACE && (d - about).abs() <= 2.0 * self.grid.cell)
            .min_by(|a, b| (a - about).abs().total_cmp(&(b - about).abs()))
    }

    fn surface(&self, about: f64, u: f64, v: f64) -> Option<(f64, [f64; 2])> {
        let g = &self.grid;
        if !self.inside(u, v) {
            return None;
        }
        let along = |x: f64, o: f64, n: usize| -> (usize, usize, f64) {
            let c = ((x - o) / g.cell - 0.5).clamp(0.0, (n - 1) as f64);
            let i0 = (c.floor() as usize).min(n.saturating_sub(2));
            (i0, (i0 + 1).min(n - 1), c - i0 as f64)
        };
        let (i0, i1, fu) = along(u, g.u0, g.nu);
        let (j0, j1, fv) = along(v, g.v0, g.nv);
        let own = (
            if fu < 0.5 { i0 } else { i1 },
            if fv < 0.5 { j0 } else { j1 },
        );
        let anchor = self.nearest_to(about, own)?;
        let corner = |i: usize, j: usize| self.nearest_to(anchor, (i, j));
        let (Some(d00), Some(d10), Some(d01), Some(d11)) = (
            corner(i0, j0),
            corner(i1, j0),
            corner(i0, j1),
            corner(i1, j1),
        ) else {
            return Some((anchor, [0.0, 0.0]));
        };
        let lerp = |a: f64, b: f64, t: f64| a + (b - a) * t;
        let d = lerp(lerp(d00, d10, fu), lerp(d01, d11, fu), fv);
        let span_u = if i1 > i0 { g.cell } else { f64::INFINITY };
        let span_v = if j1 > j0 { g.cell } else { f64::INFINITY };
        let du = lerp(d10 - d00, d11 - d01, fv) / span_u;
        let dv = lerp(d01 - d00, d11 - d10, fu) / span_v;
        Some((d, [du, dv]))
    }

    fn past(&self, arc: &Arc, a: f64, about: f64) -> Past {
        let (k, sign, ui, vi) = self.grid.axis.depth_sign_u_v();
        let (p, v) = (arc.at(a), arc.vel(a));
        let seen = self.surface(about, p[ui], p[vi]);
        let (d, [du, dv]) = seen.unwrap_or((about, [0.0, 0.0]));
        let mut n = scale(self.grid.axis.look(), -1.0);
        n[ui] += du;
        n[vi] += dv;
        Past {
            short: sign * p[k] - d,
            closing: sign * v[k] - du * v[ui] - dv * v[vi],
            surface: seen.map(|_| d),
            normal: scale(n, 1.0 / len(n)),
        }
    }

    fn landing(&self, arc: &Arc, d: f64, earlier: f64, later: f64) -> Option<(f64, V3)> {
        let on = RESTING_WITHIN * (1.0 + d.abs());
        if !(self.past(arc, later, d).short >= 0.0 && self.past(arc, earlier, d).short < on) {
            return None;
        }
        let (mut low, mut high, mut x, mut about) = (earlier, later, later, d);
        for _ in 0..NEWTON {
            let at = self.past(arc, x, about);
            about = at.surface.unwrap_or(about);
            if at.short == 0.0 {
                break;
            }
            if at.short < 0.0 {
                low = x;
            } else {
                high = x;
            }
            let newton = x - at.short / at.closing;
            if newton > low && newton < high {
                x = newton;
            } else if at.short.abs() <= on {
                break;
            } else {
                x = 0.5 * (low + high);
            }
        }
        let at = self.past(arc, x, about);
        let met = at.surface.is_some() && at.short.abs() <= PAST_A_SURFACE * (1.0 + d.abs());
        met.then_some((x, at.normal))
    }

    fn first_hit(&self, arc: &Arc, hi: f64) -> Option<(f64, V3)> {
        let look = self.grid.axis.look();
        let (_, _, ui, vi) = self.grid.axis.depth_sign_u_v();
        let (lo, up) = heading(arc, look, hi)?;
        let from = Arc {
            x0: arc.at(lo),
            v0: arc.vel(lo),
            ..*arc
        };
        let reaching = |depth: f64| Plane {
            normal: scale(look, -1.0),
            offset: -depth,
        };
        let began = dot(from.x0, look);
        let mut left = self.cell_at(from.x0[ui], from.x0[vi]);
        let reach = 2.0 * self.grid.cell;
        if lo == 0.0 {
            let on = RESTING_WITHIN * (1.0 + began.abs());
            let sat_on = left.and_then(|cell| {
                self.layers_at(cell)
                    .filter(|d| (began - d).abs() <= reach)
                    .map(|d| self.past(&from, 0.0, d))
                    .find(|at| at.surface.is_some() && at.closing >= 0.0 && at.short.abs() <= on)
            });
            if let Some(at) = sat_on {
                return Some((0.0, at.normal));
            }
        }
        if began > self.far {
            return None;
        }
        let short = self.near - PAST_A_SURFACE * (1.0 + self.near.abs());
        let start = if began >= short {
            0.0
        } else {
            plane_root(&from, &reaching(short), false, up - lo)?
        };
        let beyond = self.far + PAST_A_SURFACE * (1.0 + self.far.abs());
        let end = plane_root(&from, &reaching(beyond), false, up - lo).unwrap_or(up - lo);
        if end <= start {
            return None;
        }
        let step = (end - start) / MARCH as f64;
        let mut before = dot(from.at(start), look);
        if start > 0.0 {
            let p = from.at(start);
            left = self.cell_at(p[ui], p[vi]);
        }
        for k in 1..=MARCH {
            let (earlier, a) = (start + step * (k - 1) as f64, start + step * k as f64);
            let p = from.at(a);
            let now = dot(p, look);
            let here = self.cell_at(p[ui], p[vi]);
            let cells = [left, here.filter(|cell| Some(*cell) != left)];
            let first = cells
                .into_iter()
                .flatten()
                .flat_map(|cell| self.layers_at(cell))
                .filter(|d| before - reach < *d && *d <= now + reach)
                .filter_map(|d| self.landing(&from, d, earlier, a))
                .min_by(|a, b| a.0.total_cmp(&b.0));
            if let Some((x, normal)) = first {
                return Some((lo + x, normal));
            }
            before = now;
            left = here;
        }
        None
    }
}

struct Past {
    short: f64,
    closing: f64,
    surface: Option<f64>,
    normal: V3,
}

fn heading(arc: &Arc, look: V3, hi: f64) -> Option<(f64, f64)> {
    let (b, g) = (dot(arc.v0, look), dot(arc.g, look));
    let turn = if arc.drag < NO_DRAG {
        (g != 0.0).then(|| -b / g)
    } else {
        let curve = g - arc.drag * b;
        let e = if curve != 0.0 { g / curve } else { 0.0 };
        (e > 0.0 && e < 1.0).then(|| -ops::log(e) / arc.drag)
    }
    .filter(|t| *t > 0.0 && *t < hi);
    let first = if b != 0.0 { b } else { g };
    match turn {
        Some(t) if first > 0.0 => Some((0.0, t)),
        Some(t) => Some((t, hi)),
        None => (first > 0.0).then_some((0.0, hi)),
    }
}

impl Ground for Maps {
    fn first_hit(&self, arc: &Arc, hi: f64, _on: bool) -> Option<(f64, V3)> {
        self.sheets
            .iter()
            .filter_map(|s| s.first_hit(arc, hi))
            .min_by(|a, b| a.0.total_cmp(&b.0))
    }
}

#[cfg(test)]
mod tests {
    use super::{Face, Facing, Grid, Maps, Sheet};
    use crate::particles::solve::{Arc, Ground};
    use crate::particles::spec::Axis;

    #[test]
    fn every_droplet_falling_onto_a_ramp_lands_on_it() {
        let rise = 0.5;
        let corner = |x: f64, z: f64| [x, rise * x, z];
        let up = [-rise, 1.0, 0.0];
        let faces: Vec<Face> = vec![
            ([corner(0.0, 0.0), corner(4.0, 0.0), corner(4.0, 2.0)], up),
            ([corner(0.0, 0.0), corner(4.0, 2.0), corner(0.0, 2.0)], up),
        ];
        let grid = Grid::over(&faces, Axis::Down, 0.05);
        let maps = Maps {
            sheets: vec![Sheet::bake(&faces, grid, 1, Facing::Against)],
        };
        let off_the_ramp: Vec<f64> = (0..2000)
            .map(|i| 0.3 + 3.4 * f64::from(i) / 2000.0)
            .filter(|x| {
                let arc = Arc {
                    x0: [*x, 5.0, 1.0],
                    v0: [0.0; 3],
                    g: [0.0, -9.81, 0.0],
                    drag: 0.0,
                };
                let landed = maps.first_hit(&arc, 10.0, false);
                let height = landed.map(|(age, _)| arc.at(age)[1]);
                !height.is_some_and(|y| (y - rise * x).abs() <= 0.03)
            })
            .collect();
        assert_eq!(off_the_ramp, Vec::<f64>::new());
    }
}
