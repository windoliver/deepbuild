use std::ops::Range;

use deep_canvas::ops;
use deep_canvas_geo::cells;

use super::Field;

pub const SIDES: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Cut {
    Plane { across: f64 },
    Sphere { resolution: u8 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Cell {
    Axial([i32; 2]),
    Sphere(u64),
}

#[derive(Debug)]
pub struct Cells {
    pub cells: Vec<(Cell, Range<u32>)>,
    pub members: Vec<u32>,
}

impl Cell {
    pub fn written(&self) -> String {
        match self {
            Cell::Axial([q, r]) => format!("{q},{r}"),
            Cell::Sphere(cell) => cells::written(*cell),
        }
    }
}

impl Cells {
    pub fn of(field: &Field, cut: Cut) -> Cells {
        let cell = |i: u32| match cut {
            Cut::Plane { across } => {
                let at = field.at[i as usize];
                Some(Cell::Axial(cell_at([at[0], at[1]], across)))
            }
            Cut::Sphere { resolution } => {
                let resolution = cells::resolution(u64::from(resolution))?;
                let keyed = cells::read(&field.keys[i as usize], resolution);
                keyed
                    .or_else(|| cells::cell_at(field.lon_lat(i as usize), resolution))
                    .map(Cell::Sphere)
            }
        };
        let mut held: Vec<(Cell, u32)> = (field.order.iter())
            .filter_map(|i| Some((cell(*i)?, *i)))
            .collect();
        held.sort_by_key(|h| h.0);
        let mut out = Vec::new();
        let mut from = 0;
        for run in held.chunk_by(|a, b| a.0 == b.0) {
            let to = from + run.len() as u32;
            out.push((run[0].0, from..to));
            from = to;
        }
        Cells {
            cells: out,
            members: held.into_iter().map(|h| h.1).collect(),
        }
    }
}

pub fn cell_at([x, y]: [f64; 2], across: f64) -> [i32; 2] {
    let r = y / (across * ops::sqrt(3.0) / 2.0);
    let q = x / across - r / 2.0;
    let s = -q - r;
    let (mut near, off) = (
        [q.round(), r.round(), s.round()],
        [
            (q.round() - q).abs(),
            (r.round() - r).abs(),
            (s.round() - s).abs(),
        ],
    );
    if off[0] > off[1] && off[0] > off[2] {
        near[0] = -near[1] - near[2];
    } else if off[1] > off[2] {
        near[1] = -near[0] - near[2];
    }
    [near[0] as i32, near[1] as i32]
}

pub fn center([q, r]: [i32; 2], across: f64) -> [f64; 2] {
    let (q, r) = (f64::from(q), f64::from(r));
    [across * (q + r / 2.0), across * ops::sqrt(3.0) / 2.0 * r]
}

pub fn ring(cell: [i32; 2], across: f64) -> [[f64; 2]; SIDES] {
    let ([x, y], out) = (center(cell, across), across / ops::sqrt(3.0));
    [0, 1, 2, 3, 4, 5].map(|k| {
        let a = ops::rad(30.0 + 60.0 * f64::from(k));
        [x + out * ops::cos(a), y + out * ops::sin(a)]
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_point_falls_in_the_cell_whose_center_is_nearest() {
        let across = 7.0;
        for k in 0..4000 {
            let at = [
                f64::from(k % 63) * 1.31 - 40.0,
                f64::from(k / 63) * 1.17 - 35.0,
            ];
            let off = |c| {
                let m = center(c, across);
                ops::hypot(m[0] - at[0], m[1] - at[1])
            };
            let cell = cell_at(at, across);
            for [dq, dr] in [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] {
                let beside = [cell[0] + dq, cell[1] + dr];
                assert!(off(cell) <= off(beside) + 1e-9, "{at:?}");
                let d = ops::hypot(
                    center(beside, across)[0] - center(cell, across)[0],
                    center(beside, across)[1] - center(cell, across)[1],
                );
                assert!((d - across).abs() < 1e-9);
            }
        }
    }

    #[test]
    fn two_neighbours_share_the_side_between_them() {
        let (a, b) = (ring([2, -1], 5.0), ring([3, -1], 5.0));
        let shared = |p: &&[f64; 2]| {
            b.iter()
                .any(|q| ops::hypot(p[0] - q[0], p[1] - q[1]) < 1e-9)
        };
        assert_eq!(a.iter().filter(shared).count(), 2);
    }
}
