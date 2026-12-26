use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::geometry_audit::Shape;
use deep_canvas::ops::{rad, tan};
use deep_canvas::schedule::{canonical, Hasher, Key};
use deep_canvas_marks::function::Formula;
use serde_json::{json, Map, Value};

use crate::builders::Fault;
use crate::curve::Curve;
use crate::geom::{Mesh, V3};
use crate::surface::formula;

mod joint;
mod lay;
pub mod meets;
mod pieces;
mod segments;
mod walk;

pub type Get<'a, 'b> = &'b dyn Fn(&str) -> Option<&'a Value>;

pub const KIND: &str = "road@1";
pub const MAX_LINES: usize = 256;
pub const DEPTH: f64 = 0.3;
const MAX_BANK: f64 = 45.0;
const LINE_KEYS: [&str; 5] = ["curve", "width", "lanes", "lane", "kind"];

pub const BANKS_ABOUT_INNER_EDGE: &str = "road_banks_about_inner_edge";
pub const IGNORES_MEETS: &str = "plate_ignores_meets";
pub const COLLIDES_ON_PLATE: &str = "road_collides_on_plate";
pub const RUNS_TO_LINE_END: &str = "road_runs_to_line_end";
pub const LINKS_MID_BLOCK: &str = "road_walk_links_mid_block";
pub const ALL_DOCUMENTED: &str = "road_marks_all_documented";
pub const ONE_KEY: &str = "road_one_key";
pub const PLANTED: [&str; 7] = [
    BANKS_ABOUT_INNER_EDGE,
    IGNORES_MEETS,
    COLLIDES_ON_PLATE,
    RUNS_TO_LINE_END,
    LINKS_MID_BLOCK,
    ALL_DOCUMENTED,
    ONE_KEY,
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Wide {
    pub half: f64,
    pub kerb: f64,
    pub rise: f64,
    pub pave: f64,
}

impl Wide {
    pub fn beside(&self) -> f64 {
        self.kerb + self.pave
    }

    pub fn reach(&self) -> f64 {
        self.half + self.beside()
    }

    fn lerp(&self, to: &Wide, f: f64) -> Wide {
        let mix = |a: f64, b: f64| a + (b - a) * f;
        Wide {
            half: mix(self.half, to.half),
            kerb: mix(self.kerb, to.kerb),
            rise: mix(self.rise, to.rise),
            pave: mix(self.pave, to.pave),
        }
    }
}

pub(crate) struct Line {
    pub curve: Curve,
    pub wide: Wide,
    pub documented: bool,
}

pub(crate) struct Crossing {
    pub line: usize,
    pub at: f64,
    pub width: f64,
}

enum Bank {
    Even(f64),
    Over(Box<Formula>, String),
}

pub(crate) struct Plan {
    pub lines: Vec<Line>,
    pub join: f64,
    bank: Bank,
    pub corner: f64,
    pub crossings: Vec<Crossing>,
    pub placed: Vec<(usize, f64, f64)>,
    pub segment: f64,
    inner_edge: bool,
    to_line_end: bool,
}

fn bad(at: &str) -> Fault {
    format!("params/{at}")
}

fn within(v: Option<&Value>, default: f64, range: [f64; 2], at: &str) -> Result<f64, Fault> {
    match v {
        None | Some(Value::Null) => Ok(default),
        Some(v) => v
            .as_f64()
            .filter(|x| (range[0]..=range[1]).contains(x))
            .ok_or_else(|| bad(at)),
    }
}

fn known(v: &Map<String, Value>, keys: &[&str], at: &str) -> Result<(), Fault> {
    match v.keys().find(|k| !keys.contains(&k.as_str())) {
        Some(k) => Err(bad(&format!("{at}/{k}"))),
        None => Ok(()),
    }
}

type Block<'a> = Option<&'a Map<String, Value>>;

fn block<'a>(params: &'a Value, at: &str, keys: &[&str]) -> Result<(bool, Block<'a>), Fault> {
    match params.get(at) {
        None | Some(Value::Null) => Ok((true, None)),
        Some(Value::String(s)) if s == "none" => Ok((false, None)),
        Some(Value::Object(o)) => known(o, keys, at).map(|()| (true, Some(o))),
        Some(_) => Err(bad(at)),
    }
}

pub fn items_of<'a>(doc: &'a Value) -> impl Fn(&str) -> Option<&'a Value> + 'a {
    move |id| doc.get("items")?.get(id)
}

pub fn curves(params: &Value) -> impl Iterator<Item = &str> {
    params
        .get("lines")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|l| l.get("curve").and_then(Value::as_str))
}

impl Plan {
    pub fn read(get: Get<'_, '_>, params: &Value, planted: Option<&str>) -> Result<Plan, Fault> {
        let (kerbed, kerb) = block(params, "kerb", &["height", "width"])?;
        let (paved, pavement) = block(params, "pavement", &["width"])?;
        let of = |b: Block<'_>, k: &str| b.and_then(|b| b.get(k)).cloned();
        let rise = within(of(kerb, "height").as_ref(), 0.15, [0.0, 1.0], "kerb/height")?;
        let kerb = within(of(kerb, "width").as_ref(), 0.3, [0.001, 10.0], "kerb/width")?;
        let pave = within(
            of(pavement, "width").as_ref(),
            2.0,
            [0.001, 100.0],
            "pavement/width",
        )?;
        let beside = Wide {
            half: 0.0,
            kerb: if kerbed { kerb } else { 0.0 },
            rise: if kerbed { rise } else { 0.0 },
            pave: if paved { pave } else { 0.0 },
        };
        let listed = params
            .get("lines")
            .and_then(Value::as_array)
            .filter(|l| (1..=MAX_LINES).contains(&l.len()))
            .ok_or_else(|| bad("lines"))?;
        let lines = listed
            .iter()
            .enumerate()
            .map(|(i, l)| line(get, l, beside, &format!("lines/{i}")))
            .collect::<Result<Vec<Line>, Fault>>()?;
        let crossings = match params.get("crossings") {
            None | Some(Value::Null) => Vec::new(),
            Some(v) => v
                .as_array()
                .ok_or_else(|| bad("crossings"))?
                .iter()
                .enumerate()
                .map(|(i, c)| crossing(c, lines.len(), &format!("crossings/{i}")))
                .collect::<Result<_, Fault>>()?,
        };
        Ok(Plan {
            lines,
            join: within(params.get("join"), 0.5, [0.0, 100.0], "join")?,
            bank: bank(params.get("bank"))?,
            corner: within(params.get("corner"), 4.0, [0.0, 1000.0], "corner")?,
            crossings,
            placed: Vec::new(),
            segment: within(params.get("segment"), 2000.0, [10.0, 1e6], "segment")?,
            inner_edge: planted == Some(BANKS_ABOUT_INNER_EDGE),
            to_line_end: planted == Some(RUNS_TO_LINE_END),
        })
    }

    fn slope(&self, line: usize, s: f64) -> f64 {
        match &self.bank {
            Bank::Even(t) => *t,
            Bank::Over(f, _) => {
                let degrees = f.at(&[s / self.lines[line].curve.length]);
                match degrees.abs() <= MAX_BANK {
                    true => tan(rad(degrees)),
                    false => f64::NAN,
                }
            }
        }
    }
}

fn bank(v: Option<&Value>) -> Result<Bank, Fault> {
    match v {
        Some(Value::String(text)) => {
            formula(v, &["u"], &Map::new(), "bank").map(|f| Bank::Over(Box::new(f), text.clone()))
        }
        v => within(v, 0.0, [-MAX_BANK, MAX_BANK], "bank").map(|d| Bank::Even(tan(rad(d)))),
    }
}

fn line(get: Get<'_, '_>, v: &Value, beside: Wide, at: &str) -> Result<Line, Fault> {
    let l = v.as_object().ok_or_else(|| bad(at))?;
    known(l, &LINE_KEYS, at)?;
    let on = |k: &str| format!("{at}/{k}");
    let street = match l.get("kind").map(Value::as_str) {
        None | Some(Some("street")) => true,
        Some(Some("path")) => false,
        _ => return Err(bad(&on("kind"))),
    };
    let lane = within(l.get("lane"), 3.5, [0.1, 100.0], &on("lane"))?;
    let lanes = match l.get("lanes") {
        None | Some(Value::Null) => None,
        Some(n) => Some(
            n.as_u64()
                .filter(|n| (1..=255).contains(n))
                .ok_or_else(|| bad(&on("lanes")))? as f64,
        ),
    };
    let given = l.get("width").filter(|w| !w.is_null());
    let width = match (given, lanes) {
        (Some(_), _) => within(given, 0.0, [0.1, 1000.0], &on("width"))?,
        (None, Some(n)) => n * lane,
        (None, None) if street => 2.0 * lane,
        (None, None) => 2.0,
    };
    let curve = l
        .get("curve")
        .and_then(Value::as_str)
        .and_then(get)
        .filter(|i| i.get("kind").and_then(Value::as_str) == Some("curve@1"))
        .and_then(|i| Curve::new(i.get("params").unwrap_or(&Value::Null)).ok())
        .filter(|c| c.length > 0.0)
        .ok_or_else(|| bad(&on("curve")))?;
    let half = width / 2.0;
    let wide = match street {
        true => Wide { half, ..beside },
        false => Wide {
            half,
            kerb: 0.0,
            rise: 0.0,
            pave: 0.0,
        },
    };
    Ok(Line {
        curve,
        wide,
        documented: given.is_some() || lanes.is_some(),
    })
}

fn crossing(v: &Value, lines: usize, at: &str) -> Result<Crossing, Fault> {
    let c = v.as_object().ok_or_else(|| bad(at))?;
    known(c, &["line", "at", "width"], at)?;
    let on = |k: &str| format!("{at}/{k}");
    let line = c
        .get("line")
        .and_then(Value::as_u64)
        .filter(|l| (*l as usize) < lines)
        .ok_or_else(|| bad(&on("line")))? as usize;
    if c.get("at").is_none_or(Value::is_null) {
        return Err(bad(&on("at")));
    }
    Ok(Crossing {
        line,
        at: within(c.get("at"), 0.0, [0.0, 1.0], &on("at"))?,
        width: within(c.get("width"), 4.0, [0.1, 1000.0], &on("width"))?,
    })
}

#[derive(Clone, Debug)]
pub struct Source {
    pub key: Key,
    pub triangles: std::ops::Range<usize>,
    pub bounds: [V3; 2],
}

#[derive(Debug)]
pub struct Road {
    pub mesh: Mesh,
    pub sources: Vec<Source>,
    pub upper: Vec<bool>,
    pub documented: Vec<(String, bool)>,
}

// cache: entries 4 roads, bytes 4 × 4,000,000 vertices of 48 bytes each at most
static ROADS: Mutex<Vec<(Key, Arc<Road>)>> = Mutex::new(Vec::new());
const KEPT: usize = 4;

fn key(get: Get<'_, '_>, params: &Value, planted: Option<&str>) -> Key {
    let mut h = Hasher::new("scene3d.road");
    h.bytes(&canonical(params));
    for id in curves(params) {
        h.bytes(&canonical(get(id).unwrap_or(&Value::Null)));
    }
    h.text(planted.filter(|p| PLANTED.contains(p)).unwrap_or(""));
    h.finish()
}

pub fn built(get: Get<'_, '_>, params: &Value, planted: Option<&str>) -> Result<Arc<Road>, Fault> {
    let key = key(get, params, planted);
    let held = |kept: &Vec<(Key, Arc<Road>)>| {
        let found = kept.iter().find(|(k, _)| *k == key);
        found.map(|(_, r)| r.clone())
    };
    if let Some(road) = held(&ROADS.lock().unwrap_or_else(|e| e.into_inner())) {
        return Ok(road);
    }
    let road = Arc::new(pieces::road(Plan::read(get, params, planted)?, planted)?);
    let mut kept = ROADS.lock().unwrap_or_else(|e| e.into_inner());
    if held(&kept).is_none() {
        kept.truncate(KEPT - 1);
        kept.insert(0, (key, road.clone()));
    }
    Ok(road)
}

pub fn documented(get: Get<'_, '_>, params: &Value, planted: Option<&str>) -> Vec<(String, bool)> {
    let Ok(road) = built(get, params, planted) else {
        return Vec::new();
    };
    let all = planted == Some(ALL_DOCUMENTED);
    (road.documented.iter())
        .map(|(part, known)| (part.clone(), *known || all))
        .collect()
}

pub fn prisms(mesh: &Mesh) -> BTreeMap<String, Vec<Shape>> {
    let solid = |t: &u32| {
        let t = *t as usize;
        let top = pieces::tops(mesh, t..t + 1).pop()?.1;
        Some(Shape::Prism {
            top: Arc::new(top),
            drop: [0.0, -DEPTH, 0.0],
        })
    };
    (mesh.parts.iter())
        .map(|(part, own)| (part.clone(), own.iter().filter_map(solid).collect()))
        .filter(|(_, own): &(String, Vec<Shape>)| !own.is_empty())
        .collect()
}

pub fn row(mesh: &Mesh) -> Option<&Value> {
    mesh.outputs.get("road")
}

pub(crate) fn listed(segments: Vec<Value>, nodes: Vec<Value>, walk: &walk::Walk) -> Value {
    json!({"segments": segments, "nodes": nodes, "walk": {"sha256": walk.sha256, "bytes": walk.bytes}})
}

#[cfg(test)]
mod tests;
