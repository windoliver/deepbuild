use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::ops;
use deep_canvas_geo::projection::{Domain, Projection, RADIUS_KM};

use super::{Field, Ground};

const FINE: f64 = 0.5;
const REACH: f64 = 4.0;
const SPLINES: f64 = 2.0 / 3.0;
const TILE: i64 = 16;
const SPARE: f64 = 1.05;
const SOLID_FROM: f64 = 0.125;
const MOSTS: usize = 8;
pub const STOPS: usize = 256;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lattice {
    pub step: f64,
    pub ring: Option<i64>,
    pub sigma: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Window {
    pub from: [i64; 2],
    pub size: [usize; 2],
}

type Tiles = BTreeMap<[i64; 2], Vec<u32>>;

pub fn spline(t: f64) -> [f64; 4] {
    let u = 1.0 - t;
    [
        u * u * u / 6.0,
        (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0,
        (3.0 * u * u * u - 6.0 * u * u + 4.0) / 6.0,
        t * t * t / 6.0,
    ]
}

fn kernel(spread: f64) -> Vec<f64> {
    let reach = (REACH * ops::sqrt(spread)).ceil() as i32;
    let half: Vec<f64> = (0..=reach)
        .map(|k| {
            let k = f64::from(k);
            if k == 0.0 {
                1.0
            } else {
                ops::exp(-k * k / (2.0 * spread))
            }
        })
        .collect();
    let whole = half[0] + 2.0 * half[1..].iter().sum::<f64>();
    half.into_iter().map(|v| v / whole).collect()
}

impl Lattice {
    pub fn new(round: bool, sigma: f64, cell: f64) -> Lattice {
        let step = (sigma * FINE).max(cell);
        if !round {
            return Lattice {
                step,
                ring: None,
                sigma: sigma / step,
            };
        }
        let ring = (360.0 / step).ceil().max(8.0);
        let step = 360.0 / ring;
        Lattice {
            step,
            ring: Some(ring as i64),
            sigma: sigma / step,
        }
    }

    pub fn narrow(&self, row: i64) -> f64 {
        if self.ring.is_none() {
            return 1.0;
        }
        let round = ops::cos(ops::rad((row as f64 * self.step).clamp(-90.0, 90.0)));
        let least = ops::rad(self.sigma * self.step);
        ops::sqrt(round * round + least * least)
    }

    pub fn spreads(&self, row: i64) -> [f64; 2] {
        let own = self.sigma * self.sigma;
        let narrow = self.narrow(row);
        [own / (narrow * narrow), own].map(|v| (v - SPLINES).max(0.0))
    }

    pub fn margins(&self, window: &Window) -> [i64; 2] {
        let reach = |v: f64| (REACH * ops::sqrt(v)).ceil() as i64;
        let ends = [window.from[1], window.from[1] + window.size[1] as i64 - 1];
        let wide = ends.map(|row| reach(self.spreads(row)[0]));
        let wide = wide[0].max(wide[1]);
        let wide = self.ring.map_or(wide, |ring| wide.min(ring));
        [wide, reach(self.spreads(0)[1])]
    }

    pub fn per_area(&self, row: i64) -> f64 {
        let side = match self.ring {
            Some(_) => ops::rad(self.step) * RADIUS_KM,
            None => self.step,
        };
        1.0 / (side * side * self.narrow(row))
    }

    pub fn around(&self, corners: &[[f64; 2]]) -> Window {
        let ends = [0, 1].map(|k| {
            let at = corners.iter().map(|p| p[k] / self.step);
            let (lo, hi) = at.fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), v| {
                (lo.min(v), hi.max(v))
            });
            (lo.floor() as i64 - 1, hi.floor() as i64 + 2)
        });
        Window {
            from: ends.map(|e| e.0),
            size: ends.map(|e| (e.1 - e.0 + 1).max(1) as usize),
        }
    }

    fn laid(&self, points: impl Iterator<Item = ([f64; 2], f64)>, window: &Window) -> Vec<f64> {
        let [w, h] = window.size;
        let mut held = vec![0.0; w * h];
        let turns: &[i64] = if self.ring.is_some() {
            &[0, -1, 1]
        } else {
            &[0]
        };
        for (p, weight) in points {
            let at = p.map(|v| v / self.step);
            let cell = at.map(f64::floor);
            let shares = [0, 1].map(|k| spline(at[k] - cell[k]));
            let row = cell[1] as i64 - 1 - window.from[1];
            if row <= -4 || row >= h as i64 {
                continue;
            }
            for turn in turns {
                let shift = turn * self.ring.unwrap_or(0);
                let column = cell[0] as i64 - 1 + shift - window.from[0];
                if column <= -4 || column >= w as i64 {
                    continue;
                }
                for (j, down) in (row..)
                    .zip(shares[1])
                    .filter(|(j, _)| (0..h as i64).contains(j))
                {
                    for (i, along) in (column..).zip(shares[0]) {
                        if (0..w as i64).contains(&i) {
                            held[j as usize * w + i as usize] += weight * down * along;
                        }
                    }
                }
            }
        }
        held
    }

    pub fn density(
        &self,
        points: impl Iterator<Item = ([f64; 2], f64)>,
        window: &Window,
    ) -> Vec<f32> {
        let [w, h] = window.size;
        let [mx, my] = self.margins(window);
        let (wide, tall) = (w + 2 * mx as usize, h + 2 * my as usize);
        let laid = self.laid(
            points,
            &Window {
                from: [window.from[0] - mx, window.from[1] - my],
                size: [wide, tall],
            },
        );
        let down = kernel(self.spreads(0)[1]);
        let mut out = vec![0f32; w * h];
        let mut row = vec![0.0; wide];
        for j in 0..h {
            row.fill(0.0);
            let middle = j + my as usize;
            for (k, by) in down.iter().enumerate() {
                let both = [Some(middle - k), (k > 0).then_some(middle + k)];
                for from in both.into_iter().flatten() {
                    let line = &laid[from * wide..(from + 1) * wide];
                    for (sum, v) in row.iter_mut().zip(line) {
                        *sum += by * v;
                    }
                }
            }
            if row.iter().all(|v| *v == 0.0) {
                continue;
            }
            let at = window.from[1] + j as i64;
            let along = kernel(self.spreads(at)[0]);
            let per = self.per_area(at);
            for (i, out) in out[j * w..(j + 1) * w].iter_mut().enumerate() {
                let middle = i + mx as usize;
                let mut sum = along[0] * row[middle];
                for (k, by) in along.iter().enumerate().skip(1) {
                    let before = middle.checked_sub(k).map_or(0.0, |m| row[m]);
                    sum += by * (before + row.get(middle + k).copied().unwrap_or(0.0));
                }
                *out = (sum * per) as f32;
            }
        }
        out
    }

    pub fn read(&self, held: &[f32], window: &Window, p: [f64; 2]) -> f32 {
        let at = p.map(|v| v / self.step);
        let cell = at.map(f64::floor);
        let shares = [0, 1].map(|k| spline(at[k] - cell[k]));
        let from = [0, 1].map(|k| cell[k] as i64 - 1 - window.from[k]);
        let mut sum = 0.0;
        for (j, down) in (from[1]..).zip(shares[1]) {
            for (i, along) in (from[0]..).zip(shares[0]) {
                let inside = (0..window.size[0] as i64).contains(&i)
                    && (0..window.size[1] as i64).contains(&j);
                if inside {
                    sum += down * along * f64::from(held[j as usize * window.size[0] + i as usize]);
                }
            }
        }
        sum as f32
    }
}

fn summit(node: [i64; 2], read: &impl Fn([i64; 2]) -> f64) -> f64 {
    let here = read(node);
    let rise = |along: [i64; 2]| {
        let beside = [-1, 1].map(|by| read([0, 1].map(|k| node[k] + by * along[k])));
        if beside.iter().any(|v| *v <= 0.0 || *v > here) {
            return 0.0;
        }
        let [a, b, c] = [beside[0], here, beside[1]].map(ops::log);
        let bend = 2.0 * b - a - c;
        if bend > 0.0 {
            (a - c) * (a - c) / (8.0 * bend)
        } else {
            0.0
        }
    };
    here * ops::exp(rise([1, 0]) + rise([0, 1]))
}

impl Field {
    pub fn ground_of(&self, i: usize) -> [f64; 2] {
        match self.ground {
            Ground::Page => [self.at[i][0], self.at[i][1]],
            _ => self.geo[i],
        }
    }

    fn weighed(&self) -> impl Iterator<Item = ([f64; 2], f64)> + '_ {
        (0..self.len()).map(|i| (self.ground_of(i), self.weight(i as u32)))
    }

    fn tiles(&self, lattice: &Lattice) -> Tiles {
        let mut held = Tiles::new();
        for i in 0..self.len() {
            let at = self.ground_of(i).map(|v| (v / lattice.step).floor() as i64);
            let tile = at.map(|v| v.div_euclid(TILE));
            held.entry(tile).or_default().push(i as u32);
        }
        held
    }

    fn some(&self, rows: &[u32]) -> Vec<([f64; 2], f64)> {
        (rows.iter())
            .map(|i| (self.ground_of(*i as usize), self.weight(*i)))
            .collect()
    }

    pub fn most(&self, sigma: f64) -> f64 {
        let key = sigma.to_bits();
        let held = || self.mosts.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, most)) = held().iter().find(|(k, _)| *k == key) {
            return *most;
        }
        let most = self.densest(sigma);
        let mut kept = held();
        kept.insert(0, (key, most));
        kept.truncate(MOSTS);
        most
    }

    fn densest(&self, sigma: f64) -> f64 {
        let lattice = Lattice::new(!matches!(self.ground, Ground::Page), sigma, 0.0);
        let tiles = self.tiles(&lattice);
        let mut held: Vec<(f64, Window, Vec<u32>)> = (tiles.keys())
            .map(|tile| {
                let own = Window {
                    from: tile.map(|t| t * TILE),
                    size: [TILE as usize; 2],
                };
                let near = lattice.near(&tiles, &own);
                let sum: f64 = near.iter().map(|i| self.weight(*i)).sum();
                (sum * lattice.peak(&own) * SPARE, own, near)
            })
            .collect();
        held.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut most = 0.0_f64;
        for (bound, own, rows) in &held {
            if *bound <= most {
                break;
            }
            let wider = Window {
                from: own.from.map(|v| v - 2),
                size: own.size.map(|v| v + 5),
            };
            let nodes = lattice.density(self.some(rows).into_iter(), &wider);
            let read = |node: [i64; 2]| {
                let at = node.map(|v| v as f64 * lattice.step);
                f64::from(lattice.read(&nodes, &wider, at))
            };
            for k in 0..TILE * TILE {
                let node = [own.from[0] + k % TILE, own.from[1] + k / TILE];
                most = most.max(summit(node, &read));
            }
        }
        most
    }

    pub fn mass(&self, sigma: f64) -> f64 {
        let lattice = Lattice::new(!matches!(self.ground, Ground::Page), sigma, 0.0);
        let mut mass = 0.0;
        for rows in self.tiles(&lattice).values() {
            let points = self.some(rows);
            let core = lattice.around(&points.iter().map(|p| p.0).collect::<Vec<_>>());
            let [mx, my] = lattice.margins(&core);
            let whole = Window {
                from: [core.from[0] - mx, core.from[1] - my],
                size: [
                    core.size[0] + 2 * mx as usize,
                    core.size[1] + 2 * my as usize,
                ],
            };
            let nodes = lattice.density(points.into_iter(), &whole);
            for (row, held) in (whole.from[1]..).zip(nodes.chunks(whole.size[0])) {
                let sum: f64 = held.iter().map(|v| f64::from(*v)).sum();
                mass += sum * lattice.cell_area(row);
            }
        }
        mass
    }
}

impl Lattice {
    fn near(&self, tiles: &Tiles, own: &Window) -> Vec<u32> {
        let reach = self.margins(own).map(|m| m.div_euclid(TILE) + 2);
        let tile = own.from.map(|v| v.div_euclid(TILE));
        let mut out = Vec::new();
        for column in tile[0] - reach[0]..=tile[0] + reach[0] {
            let rows = [column, tile[1] - reach[1]]..=[column, tile[1] + reach[1]];
            out.extend(tiles.range(rows).flat_map(|(_, rows)| rows));
        }
        if let Some(ring) = self.ring {
            let far = (ring / TILE - reach[0]).max(reach[0] + 1);
            let sides = [[i64::MIN, tile[0] - far], [tile[0] + far, i64::MAX]];
            for [from, to] in sides {
                let over = tiles.range([from, i64::MIN]..=[to, i64::MAX]);
                let beside = over.filter(|(t, _)| (t[1] - tile[1]).abs() <= reach[1]);
                out.extend(beside.flat_map(|(_, rows)| rows));
            }
        }
        out
    }

    fn peak(&self, own: &Window) -> f64 {
        let ends = [own.from[1], own.from[1] + own.size[1] as i64];
        let at = |row: i64| {
            let [along, down] = self.spreads(row).map(|v| kernel(v)[0]);
            along * down * self.per_area(row)
        };
        at(ends[0]).max(at(ends[1]))
    }

    fn cell_area(&self, row: i64) -> f64 {
        let Some(_) = self.ring else {
            return self.step * self.step;
        };
        let edge = |by: f64| {
            let lat = (row as f64 + by) * self.step;
            ops::sin(ops::rad(lat.clamp(-90.0, 90.0)))
        };
        RADIUS_KM * RADIUS_KM * ops::rad(self.step) * (edge(0.5) - edge(-0.5))
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Limits {
    None,
    Lat([f64; 2]),
    Cap { sin: f64, cos: f64, least: f64 },
}

#[derive(Clone, Debug)]
pub struct Plan {
    pub lattice: Lattice,
    pub window: Window,
    pub mesh: [usize; 2],
    pub corners: Vec<Option<[f64; 2]>>,
    pub limits: Limits,
}

#[derive(Clone, Copy, Debug)]
pub struct Deposit {
    pub cell: [i32; 2],
    pub into: [f32; 2],
    pub weight: f32,
}

pub struct Kernels {
    pub taps: Vec<f32>,
    pub down: usize,
    pub rows: Vec<(usize, usize, f32)>,
}

impl Lattice {
    pub fn kernels(&self, window: &Window) -> Kernels {
        let mut taps: Vec<f32> = Vec::new();
        let mut push = |spread: f64| {
            let (from, own) = (taps.len(), kernel(spread));
            taps.extend(own.iter().map(|v| *v as f32));
            (from, own.len())
        };
        let (_, down) = push(self.spreads(0)[1]);
        let rows = (window.from[1]..).take(window.size[1]).map(|row| {
            let (from, len) = push(self.spreads(row)[0]);
            (from, len, self.per_area(row) as f32)
        });
        let rows = rows.collect();
        Kernels { taps, down, rows }
    }
}

impl Field {
    pub fn deposits(&self, lattice: &Lattice) -> Vec<Deposit> {
        self.weighed()
            .map(|(p, weight)| {
                let at = p.map(|v| v / lattice.step);
                let cell = at.map(f64::floor);
                Deposit {
                    cell: cell.map(|v| v as i32),
                    into: [0, 1].map(|k| (at[k] - cell[k]) as f32),
                    weight: weight as f32,
                }
            })
            .collect()
    }
}

#[derive(Debug)]
pub struct Heat {
    pub field: Arc<Field>,
    pub sigma: f64,
    pub cell_px: f64,
    pub scaled: f64,
    pub domain: [f64; 2],
    pub ramp: Vec<[u8; 4]>,
    pub by: [f64; 2],
    pub key: String,
}

impl PartialEq for Heat {
    fn eq(&self, other: &Heat) -> bool {
        self.key == other.key && self.by == other.by
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cells {
    pub from: [f64; 2],
    pub side: [f64; 2],
    pub size: [usize; 2],
}

impl Cells {
    pub fn covering(rect: [f64; 4], side: f64) -> Cells {
        let count = |v: f64| (v / side - 1e-9).ceil().max(1.0) as usize;
        Cells {
            from: [rect[0], rect[1]],
            side: [side; 2],
            size: [count(rect[2]), count(rect[3])],
        }
    }

    pub fn aligned(rect: [f64; 4], side: f64) -> Cells {
        let from = [0, 1].map(|k| (rect[k] / side).floor());
        let to = [0, 1].map(|k| ((rect[k] + rect[k + 2]) / side).ceil());
        Cells {
            from: from.map(|v| v * side),
            side: [side; 2],
            size: [0, 1].map(|k| (to[k] - from[k]).max(1.0) as usize),
        }
    }

    pub fn at(&self, i: f64, j: f64) -> [f64; 2] {
        [
            self.from[0] + (i + 0.5) * self.side[0],
            self.from[1] + (j + 0.5) * self.side[1],
        ]
    }
}

pub fn faded(ramp: &[[u8; 3]]) -> Vec<[u8; 4]> {
    let last = (ramp.len() - 1) as f64;
    let alpha = |k: usize| ((k as f64 / last / SOLID_FROM).min(1.0) * 255.0).round() as u8;
    let stops = ramp.iter().enumerate();
    stops.map(|(k, [r, g, b])| [*r, *g, *b, alpha(k)]).collect()
}

impl Heat {
    pub fn lattice(&self, side: f64) -> Lattice {
        let cell = match &self.field.ground {
            Ground::Page => side,
            Ground::Map(p) => ops::deg(side / p.unit),
            Ground::Ball { radius } => ops::deg(side / radius),
        };
        let round = !matches!(self.field.ground, Ground::Page);
        Lattice::new(round, self.sigma, cell)
    }

    pub fn ground_at(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        let p = [at[0] - self.by[0], at[1] - self.by[1]];
        match &self.field.ground {
            Ground::Page => Some(p),
            Ground::Map(projection) => lifted(projection, p),
            Ground::Ball { radius } => {
                let p = [ops::deg(p[0] / radius), -ops::deg(p[1] / radius)];
                (p[0].abs() <= 180.0 && p[1].abs() <= 90.0).then_some(p)
            }
        }
    }

    pub fn density(&self, cells: &Cells) -> Vec<f32> {
        let [w, h] = cells.size;
        let places: Vec<Option<[f64; 2]>> = (0..w * h)
            .map(|k| self.ground_at(cells.at((k % w) as f64, (k / w) as f64)))
            .collect();
        let held: Vec<[f64; 2]> = places.iter().flatten().copied().collect();
        if held.is_empty() {
            return vec![0.0; w * h];
        }
        let lattice = self.lattice(cells.side[0].max(cells.side[1]));
        let window = lattice.around(&held);
        let nodes = lattice.density(self.field.weighed(), &window);
        let scaled = self.scaled as f32;
        (places.iter())
            .map(|p| p.map_or(0.0, |p| lattice.read(&nodes, &window, p) * scaled))
            .collect()
    }

    fn limits(&self) -> Limits {
        let Ground::Map(p) = &self.field.ground else {
            return Limits::None;
        };
        match p.domain {
            Domain::Lat(lat) => Limits::Lat(lat),
            Domain::Cap(deg) => {
                let lat = ops::rad(p.center[1]);
                Limits::Cap {
                    sin: ops::sin(lat),
                    cos: ops::cos(lat),
                    least: ops::cos(ops::rad(deg)),
                }
            }
        }
    }

    pub fn plan(&self, cells: &Cells, every: usize, block: i64) -> Option<Plan> {
        let mesh = cells.size.map(|n| n.div_ceil(every) + 1);
        let corner = |k: usize| {
            let at = [(k % mesh[0]) as f64, (k / mesh[0]) as f64];
            let p =
                [0, 1].map(|c| cells.from[c] + at[c] * every as f64 * cells.side[c] - self.by[c]);
            match &self.field.ground {
                Ground::Map(projection) => projection.lifted(p),
                _ => Some(p),
            }
        };
        let mut corners: Vec<Option<[f64; 2]>> = (0..mesh[0] * mesh[1]).map(corner).collect();
        carried_on(&mut corners, mesh);
        let lattice = self.lattice(cells.side[0]);
        let held: Vec<[f64; 2]> = corners.iter().flatten().copied().collect();
        if held.is_empty() {
            return None;
        }
        let most = match self.limits() {
            Limits::None => [[f64::NEG_INFINITY, f64::INFINITY]; 2],
            Limits::Lat(lat) => [[-180.0, 180.0], lat],
            Limits::Cap { .. } => [[-180.0, 180.0], [-90.0, 90.0]],
        };
        let kept: Vec<[f64; 2]> = (held.iter())
            .map(|p| [0, 1].map(|c| p[c].clamp(most[c][0], most[c][1])))
            .collect();
        let near = lattice.around(&kept);
        let from = near.from.map(|v| v.div_euclid(block) * block);
        let size = [0, 1].map(|c| {
            let end = near.from[c] + near.size[c] as i64;
            ((end - from[c] + block - 1).div_euclid(block) * block) as usize
        });
        Some(Plan {
            lattice,
            window: Window { from, size },
            mesh,
            corners,
            limits: self.limits(),
        })
    }

    pub fn color(&self, density: f64) -> [u8; 4] {
        let [lo, hi] = self.domain;
        let at = ((density - lo) / (hi - lo)).clamp(0.0, 1.0) * (STOPS - 1) as f64;
        let k = (at.floor() as usize).min(STOPS - 2);
        let t = at - k as f64;
        let (a, b) = (self.ramp[k], self.ramp[k + 1]);
        [0, 1, 2, 3]
            .map(|c| (f64::from(a[c]) + (f64::from(b[c]) - f64::from(a[c])) * t).round() as u8)
    }

    pub fn pixels(&self, cells: &Cells) -> Vec<u8> {
        let painted = |v: &f32| {
            let [r, g, b, a] = self.color(f64::from(*v)).map(u32::from);
            [r, g, b, 255].map(|c| ((c * a + 127) / 255) as u8)
        };
        self.density(cells).iter().flat_map(painted).collect()
    }

    pub fn bounds(&self) -> [f64; 4] {
        let lattice = self.lattice(0.0);
        let mut points = Vec::new();
        for tile in self.field.tiles(&lattice).keys() {
            let own = Window {
                from: tile.map(|t| t * TILE),
                size: [TILE as usize; 2],
            };
            let reach = lattice.margins(&own).map(|m| m + 2);
            for k in 0..25 {
                let along = [0, 1].map(|a| {
                    let share = if a == 0 { k % 5 } else { k / 5 };
                    let from = own.from[a] - reach[a];
                    from as f64 + (TILE + 2 * reach[a]) as f64 * f64::from(share) / 4.0
                });
                points.extend(self.shown_at(along.map(|v| v * lattice.step)));
            }
        }
        deep_canvas_geo::layer::bounds(points.iter())
    }

    fn shown_at(&self, p: [f64; 2]) -> Vec<[f64; 2]> {
        let by = |q: [f64; 2]| [q[0] + self.by[0], q[1] + self.by[1]];
        let lat = p[1].clamp(-90.0, 90.0);
        match &self.field.ground {
            Ground::Page => vec![by(p)],
            Ground::Map(projection) if p[0].abs() > 180.0 => [-180.0, 180.0]
                .map(|dlon| by(projection.plane(dlon, lat)))
                .to_vec(),
            Ground::Map(projection) => vec![by(projection.plane(p[0], lat))],
            Ground::Ball { radius } => {
                vec![by([ops::rad(p[0]) * radius, -ops::rad(lat) * radius])]
            }
        }
    }
}

fn carried_on(corners: &mut [Option<[f64; 2]>], mesh: [usize; 2]) {
    let held = corners.to_vec();
    let at = |x: Option<usize>, y: Option<usize>| {
        let (x, y) = (x?, y?);
        (x < mesh[0] && y < mesh[1]).then(|| held[y * mesh[0] + x])?
    };
    for (k, corner) in corners.iter_mut().enumerate().filter(|(_, c)| c.is_none()) {
        let (x, y) = (k % mesh[0], k / mesh[0]);
        let beside = |n: usize| {
            [
                at(x.checked_sub(n), Some(y)),
                at(Some(x + n), Some(y)),
                at(Some(x), y.checked_sub(n)),
                at(Some(x), Some(y + n)),
            ]
        };
        let sides = beside(1).into_iter().zip(beside(2));
        *corner = sides
            .filter_map(|(near, far)| near.zip(far))
            .map(|(near, far)| [0, 1].map(|c| 2.0 * near[c] - far[c]))
            .next();
    }
}

fn lifted(projection: &Projection, p: [f64; 2]) -> Option<[f64; 2]> {
    let [lon, lat] = projection.inverse(p)?;
    Some([projection.dlon(lon), lat])
}

#[cfg(test)]
mod tests;
