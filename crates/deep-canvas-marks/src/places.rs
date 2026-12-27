use std::sync::{Arc, Mutex};

use deep_canvas_geo::line::unit_vector;
use deep_canvas_geo::projection::{wrapped, Projection};

pub mod cluster;
pub mod heat;
pub mod hex;

use cluster::{Level, Rule};
use hex::{Cells, Cut};

const FIELDS: usize = 6;
const LEVELS: usize = 6;
const CUTS: usize = 3;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Facing {
    pub radius: f64,
    pub toward: [f64; 3],
    pub least: f64,
}

impl Facing {
    pub fn sees(&self, up: [f64; 3]) -> bool {
        up[0] * self.toward[0] + up[1] * self.toward[1] + up[2] * self.toward[2] > self.least
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View {
    pub zoom: f64,
    pub level: Option<f64>,
    pub within: Option<[f64; 4]>,
    pub still: bool,
    pub facing: Option<Facing>,
}

impl Default for View {
    fn default() -> View {
        View::from(1.0)
    }
}

impl From<f64> for View {
    fn from(zoom: f64) -> View {
        View {
            zoom,
            level: None,
            within: None,
            still: true,
            facing: None,
        }
    }
}

impl View {
    pub fn seen(zoom: f64) -> View {
        View {
            still: false,
            ..View::from(zoom)
        }
    }
}

#[derive(Clone, Debug)]
pub enum Ground {
    Page,
    Map(Box<Projection>),
    Ball { radius: f64 },
}

type Levels = Vec<((Rule, i32), Arc<Level>)>;

#[derive(Debug)]
pub struct Field {
    id: [u64; 2],
    pub ground: Ground,
    pub at: Vec<[f64; 3]>,
    pub geo: Vec<[f64; 2]>,
    pub rows: Vec<u32>,
    pub keys: Vec<String>,
    weights: Option<Vec<f64>>,
    order: Vec<u32>,
    levels: Mutex<Levels>,
    cuts: Mutex<Vec<(Cut, Arc<Cells>)>>,
    mosts: Mutex<Vec<(u64, f64)>>,
}

pub struct Given {
    pub row: u32,
    pub key: String,
    pub weight: f64,
    pub at: [f64; 2],
}

struct Mixed(u64);

impl Mixed {
    fn word(&mut self, v: u64) {
        let mixed = (self.0 ^ v).wrapping_mul(0x9e37_79b9_7f4a_7c15);
        self.0 = mixed ^ (mixed >> 32);
    }

    fn text(&mut self, text: &str) {
        self.word(text.len() as u64);
        for chunk in text.as_bytes().chunks(8) {
            let mut word = [0; 8];
            word[..chunk.len()].copy_from_slice(chunk);
            self.word(u64::from_le_bytes(word));
        }
    }
}

// cache: entries 6 sets' rows, bytes 60 a row of each, 12 a row of each of its 6 levels and 4 a row of each of its 3 cuts into cells
static HELD: Mutex<Vec<([u64; 2], Arc<Field>)>> = Mutex::new(Vec::new());

impl Field {
    pub fn held(ground: Ground, given: Vec<Given>, weighted: bool) -> Arc<Field> {
        let mut lanes = [Mixed(1), Mixed(2)];
        for lane in &mut lanes {
            lane.text(&match &ground {
                Ground::Page => "page".to_string(),
                Ground::Map(projection) => projection.id(),
                Ground::Ball { radius } => format!("ball:{radius:?}"),
            });
            lane.word(u64::from(weighted));
            for g in &given {
                lane.word(u64::from(g.row));
                lane.word(g.at[0].to_bits());
                lane.word(g.at[1].to_bits());
                lane.word(g.weight.to_bits());
                lane.text(&g.key);
            }
        }
        let key = lanes.map(|l| l.0);
        let held = || HELD.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, field)) = held().iter().find(|(k, _)| *k == key) {
            return field.clone();
        }
        let mut field = Field::new(ground, given, weighted);
        field.id = key;
        let field = Arc::new(field);
        let mut kept = held();
        kept.insert(0, (key, field.clone()));
        kept.truncate(FIELDS);
        field
    }

    pub fn new(ground: Ground, given: Vec<Given>, weighted: bool) -> Field {
        let mut order: Vec<u32> = (0..given.len() as u32).collect();
        order.sort_unstable_by(|a, b| {
            let (a, b) = (&given[*a as usize], &given[*b as usize]);
            (b.weight.total_cmp(&a.weight)).then_with(|| (&a.key, a.row).cmp(&(&b.key, b.row)))
        });
        let geo: Vec<[f64; 2]> = match &ground {
            Ground::Page => Vec::new(),
            Ground::Map(p) => given.iter().map(|g| [p.dlon(g.at[0]), g.at[1]]).collect(),
            Ground::Ball { .. } => given.iter().map(|g| g.at).collect(),
        };
        let at = match &ground {
            Ground::Page => (given.iter()).map(|g| [g.at[0], g.at[1], 0.0]).collect(),
            Ground::Map(p) => {
                let (dlon, lat): (Vec<f64>, Vec<f64>) = geo.iter().map(|g| (g[0], g[1])).unzip();
                let placed = p.plane_batch(&dlon, &lat).into_iter();
                placed.map(|[x, y]| [x, y, 0.0]).collect()
            }
            Ground::Ball { .. } => given.iter().map(|g| unit_vector(g.at)).collect(),
        };
        Field {
            id: [0; 2],
            at,
            geo,
            rows: given.iter().map(|g| g.row).collect(),
            weights: weighted.then(|| given.iter().map(|g| g.weight).collect()),
            keys: given.into_iter().map(|g| g.key).collect(),
            order,
            levels: Mutex::new(Vec::new()),
            cuts: Mutex::new(Vec::new()),
            mosts: Mutex::new(Vec::new()),
            ground,
        }
    }

    pub fn len(&self) -> usize {
        self.at.len()
    }

    pub fn is_empty(&self) -> bool {
        self.at.is_empty()
    }

    pub fn lon_lat(&self, i: usize) -> [f64; 2] {
        let [dlon, lat] = self.geo[i];
        match &self.ground {
            Ground::Map(p) => [wrapped(p.center[0] + dlon), lat],
            _ => [dlon, lat],
        }
    }

    fn without(&self, left_out: impl Fn(usize) -> bool) -> Field {
        Field {
            id: self.id,
            ground: self.ground.clone(),
            at: self.at.clone(),
            geo: self.geo.clone(),
            rows: self.rows.clone(),
            keys: self.keys.clone(),
            weights: self.weights.clone(),
            order: (self.order.iter().copied())
                .filter(|i| !left_out(*i as usize))
                .collect(),
            levels: Mutex::new(Vec::new()),
            cuts: Mutex::new(Vec::new()),
            mosts: Mutex::new(Vec::new()),
        }
    }

    pub fn id(&self) -> String {
        format!("{:016x}{:016x}", self.id[0], self.id[1])
    }

    pub fn weighted(&self) -> bool {
        self.weights.is_some()
    }

    pub fn whole(&self) -> f64 {
        (self.weights.as_ref()).map_or(self.len() as f64, |w| w.iter().sum())
    }

    pub fn weight(&self, i: u32) -> f64 {
        self.weights.as_ref().map_or(1.0, |w| w[i as usize])
    }

    pub fn level(&self, rule: &Rule, bucket: i32) -> Arc<Level> {
        let key = (*rule, bucket.min(rule.max));
        let held = || self.levels.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, level)) = held().iter().find(|(k, _)| *k == key) {
            return level.clone();
        }
        let level = Arc::new(Level::of(self, rule, bucket));
        let mut kept = held();
        kept.insert(0, (key, level.clone()));
        kept.truncate(LEVELS);
        level
    }

    pub fn has_level(&self, rule: &Rule, bucket: i32) -> bool {
        let key = (*rule, bucket.min(rule.max));
        let held = self.levels.lock().unwrap_or_else(|e| e.into_inner());
        held.iter().any(|(k, _)| *k == key)
    }

    pub fn cells(&self, cut: Cut) -> Arc<Cells> {
        let held = || self.cuts.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, cells)) = held().iter().find(|(k, _)| *k == cut) {
            return cells.clone();
        }
        let cells = Arc::new(Cells::of(self, cut));
        let mut kept = held();
        kept.insert(0, (cut, cells.clone()));
        kept.truncate(CUTS);
        cells
    }

    fn over(&self, from: [f64; 3], to: [f64; 3]) -> Option<[[f64; 2]; 2]> {
        let Ground::Map(projection) = &self.ground else {
            return None;
        };
        let back = |p: [f64; 3]| {
            let [lon, lat] = projection.inverse([p[0], p[1]])?;
            Some([projection.dlon(lon), lat])
        };
        let (a, b) = (back(from)?, back(to)?);
        let apart = b[0] - a[0];
        (apart.abs() > 180.0).then(|| [a, [b[0] - 360.0 * apart.signum(), b[1]]])
    }
}
