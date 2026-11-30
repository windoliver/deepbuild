use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::camera::{Vec3, FLICKS_PER_SECOND};
use deep_canvas::columns;
use deep_canvas::document::Issue;
use deep_canvas::schedule::Hasher;
use serde_json::{Map, Value};

use crate::arrays::{self, Reader};
use crate::contributed::{Fills, Memo};
use crate::geom::{Mesh, V3};
use crate::scene::{apply, Affine3, Assets, Items, Layer3, Refused, Shape, Solid};
use crate::trail::frame_interval;

pub const ADVANCES_BY_FRAMES_DRAWN: &str = "cycle_advances_by_frames_drawn";
pub const PLANTED: [&str; 1] = [ADVANCES_BY_FRAMES_DRAWN];

pub const PHASES: [f64; 2] = [0.0, 1.0 - f64::EPSILON / 2.0];
pub const RATES: [f64; 2] = [f64::from_bits(1), 8.0];
const MOST_SEQUENCES: usize = 64;

#[derive(Clone, Debug, PartialEq)]
pub struct Frames {
    pub positions: Vec<[f32; 3]>,
    pub normals: Vec<[f32; 3]>,
    pub count: u32,
    pub mixes: bool,
    pub span: f64,
    pub bounds: [V3; 2],
}

impl Frames {
    pub fn vertices(&self) -> u32 {
        (self.positions.len() / self.count.max(1) as usize) as u32
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Cycle {
    pub span: f64,
    pub turns: f64,
    pub rows: Vec<[f32; 2]>,
}

impl Cycle {
    pub(crate) fn set(&mut self, row: usize, at: [f32; 2]) {
        if self.rows.len() <= row {
            self.rows.resize(row + 1, [0.0; 2]);
        }
        self.rows[row] = at;
    }
}

pub(crate) type Kept = ([u8; 16], Arc<Mesh>, u64);

fn sequence(
    params: &Value,
    path: &str,
    read: Assets<'_>,
    memo: Option<&RefCell<Memo>>,
) -> Result<(Arc<Mesh>, u64), Refused> {
    let refused = |code, at: String| Refused {
        code,
        path: format!("{path}/{at}"),
    };
    let named: Vec<&str> = (params["frames"].as_array().into_iter().flatten())
        .filter_map(Value::as_str)
        .collect();
    let rate = params["frame_rate"].as_f64().unwrap_or(24.0);
    if named.is_empty() {
        return Err(refused("out_of_range", "frames".into()));
    }
    if !(rate.is_finite() && rate > 0.0) {
        return Err(refused("out_of_range", "frame_rate".into()));
    }
    let mixes = params["interpolate"].as_str() == Some("linear");
    let mut h = Hasher::new("scene3d.cycle");
    for sha in &named {
        h.text(sha);
    }
    h.bytes(&rate.to_le_bytes()).int(i64::from(mixes));
    let key = h.finish().0;
    let kept = |m: &RefCell<Memo>| m.borrow().sequences.iter().find(|k| k.0 == key).cloned();
    if let Some((_, mesh, shape)) = memo.and_then(kept) {
        return Ok((mesh, shape));
    }
    let mut first: Option<Mesh> = None;
    let mut frames = Frames {
        positions: Vec::new(),
        normals: Vec::new(),
        count: named.len() as u32,
        mixes,
        span: named.len() as f64 / rate,
        bounds: [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]],
    };
    for (k, sha) in named.iter().enumerate() {
        let at = format!("frames/{k}");
        let bytes = read(sha).ok_or_else(|| refused("asset_missing", at.clone()))?;
        let mesh = crate::gltf::mesh(&bytes, &Value::from(0))
            .map_err(|_| refused("out_of_range", at.clone()))?;
        let rest = first.get_or_insert_with(|| mesh.clone());
        if mesh.positions.len() != rest.positions.len() || mesh.indices != rest.indices {
            return Err(refused("out_of_range", at));
        }
        let [lo, hi] = mesh.bounds();
        for axis in 0..3 {
            frames.bounds[0][axis] = frames.bounds[0][axis].min(lo[axis]);
            frames.bounds[1][axis] = frames.bounds[1][axis].max(hi[axis]);
        }
        for (i, p) in mesh.positions.iter().enumerate() {
            frames.positions.push(p.map(|x| x as f32));
            let n = mesh.normals.get(i).copied().unwrap_or([0.0, 1.0, 0.0]);
            frames.normals.push(n.map(|x| x as f32));
        }
    }
    let Some(rest) = first else {
        return Err(refused("out_of_range", "frames".into()));
    };
    let mesh = Arc::new(Mesh {
        cycle: Some(Arc::new(frames)),
        ..rest
    });
    let shape = u64::from_le_bytes([
        key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
    ]);
    if let Some(memo) = memo {
        let kept = &mut memo.borrow_mut().sequences;
        if kept.len() >= MOST_SEQUENCES {
            kept.remove(0);
        }
        kept.push((key, mesh.clone(), shape));
    }
    Ok((mesh, shape))
}

pub(crate) fn rest(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    (assets, fills): (Option<Assets<'_>>, Fills<'_>),
    instancers: &[(usize, String)],
    protos: &mut BTreeMap<String, Vec<Solid>>,
) -> Result<BTreeSet<String>, Refused> {
    let mut cycled = BTreeSet::new();
    let Some(read) = assets else {
        return Ok(cycled);
    };
    for (_, id) in instancers {
        let of = items.get(id).and_then(|i| i.pointer("/params/of"));
        for proto in (of.and_then(Value::as_array).into_iter().flatten()).filter_map(Value::as_str)
        {
            let Some(item) = items.get(proto).filter(|i| i["kind"] == "mesh.sequence@1") else {
                continue;
            };
            let Some(solids) = protos.get_mut(proto).filter(|s| !s.is_empty()) else {
                continue;
            };
            cycled.insert(id.clone());
            let path = format!("items/{proto}/params");
            let (mesh, shape) = sequence(&item["params"], &path, read, fills.memo)?;
            let lod = crate::scene::lod_of(item, &path, mesh.reach(), Some((&mesh, shape)), doc)?;
            for s in solids.iter_mut() {
                s.mesh = Some(mesh.clone());
                s.shape = Shape::Built(shape);
                s.lod.clone_from(&lod);
            }
        }
    }
    Ok(cycled)
}

pub(crate) fn points(mesh: &Mesh, model: &Affine3) -> Vec<Vec3> {
    let Some(frames) = &mesh.cycle else {
        return mesh.positions.iter().map(|p| apply(model, *p)).collect();
    };
    let corner = |c: usize| {
        let side = |axis: usize| frames.bounds[(c >> axis) & 1][axis];
        apply(model, [side(0), side(1), side(2)])
    };
    (0..8).map(corner).collect()
}

pub(crate) struct Spec {
    phases: Option<Vec<f64>>,
    rates: [f64; 2],
    seed: u64,
}

fn within([lo, hi]: [f64; 2], v: f64) -> bool {
    v >= lo && v <= hi
}

impl Spec {
    pub(crate) fn read(id: &str, params: &Value, seed: u64) -> Result<Spec, Refused> {
        let cycle = &params["cycle"];
        let bad = |field: &str| Refused {
            code: "out_of_range",
            path: format!("items/{id}/params/cycle/{field}"),
        };
        let phases =
            match &cycle["phase"] {
                Value::Null => None,
                Value::String(word) if word == "hashed" => None,
                Value::Array(rows) => Some(
                    (rows.iter().map(|v| v.as_f64().ok_or_else(|| bad("phase"))))
                        .collect::<Result<Vec<f64>, Refused>>()?,
                ),
                column if arrays::is_array(column) => None,
                _ => return Err(bad("phase")),
            };
        let rates = match &cycle["rate"] {
            Value::Null => [1.0, 1.0],
            Value::Array(ends) => match (ends.len(), ends.first(), ends.get(1)) {
                (2, Some(lo), Some(hi)) => match (lo.as_f64(), hi.as_f64()) {
                    (Some(lo), Some(hi)) if within(RATES, lo) && within(RATES, hi) && lo <= hi => {
                        [lo, hi]
                    }
                    _ => return Err(bad("rate")),
                },
                _ => return Err(bad("rate")),
            },
            column if arrays::is_array(column) => [1.0, 1.0],
            _ => return Err(bad("rate")),
        };
        Ok(Spec {
            phases,
            rates,
            seed,
        })
    }

    pub(crate) fn row(
        &self,
        element: &str,
        row: usize,
        [phase, rate]: [Option<f64>; 2],
    ) -> Option<[f32; 2]> {
        let [lo, hi] = self.rates;
        let hashes = (phase.is_none() && self.phases.is_none()) || (rate.is_none() && lo != hi);
        let drawn = hashes.then(|| {
            let mut h = Hasher::v1("scene3d.cycle");
            h.bytes(&self.seed.to_le_bytes()).text(element);
            let k = h.finish().0;
            let share = |at: usize| {
                f64::from(u32::from_le_bytes([k[at], k[at + 1], k[at + 2], 0])) / 16_777_216.0
            };
            [share(0), share(3)]
        });
        let phase = match (phase, &self.phases) {
            (Some(read), _) => read,
            (None, Some(rows)) => *rows.get(row).filter(|p| within(PHASES, **p))?,
            (None, None) => drawn?[0],
        };
        let rate = match (rate, drawn) {
            (Some(read), _) => read,
            (None, Some([_, share])) if lo != hi => lo + (hi - lo) * share,
            _ => lo,
        };
        Some([phase as f32, rate as f32])
    }
}

fn steps(array: &Value) -> impl Iterator<Item = (i64, usize, &Value)> {
    (array["steps"].as_array().into_iter().flatten()).flat_map(|step| {
        let runs = step["values"].as_array().into_iter().flatten();
        runs.flat_map(move |run| {
            let start = run[0].as_u64().unwrap_or(0) as usize;
            let values = run[1].as_array().into_iter().flatten().enumerate();
            values.map(move |(k, v)| (step["step"].as_i64().unwrap_or(0), start + k, v))
        })
    })
}

type Write = (i64, usize, Option<bool>, Option<f64>);

pub(crate) fn excursions(
    arrays: &Value,
    item: &Value,
    reader: &Reader,
    read: &columns::Read,
    array: &Value,
) -> Vec<(i64, usize, f64)> {
    let live = &arrays[item["params"]["live"]["array"].as_str().unwrap_or_default()];
    if !reader.name.starts_with("cycle.") || live.is_null() {
        return columns::excursions(read, array);
    }
    let on = |v: &Value| v == &Value::Bool(true) || v.as_f64() == Some(1.0);
    let lives = steps(live).map(|(step, row, v)| (step, row, Some(on(v)), None));
    let number = |v: &Value| v.as_f64().unwrap_or(f64::NAN);
    let values = steps(array).map(|(step, row, v)| (step, row, None, Some(number(v))));
    let mut writes: Vec<Write> = lives.chain(values).collect();
    writes.sort_by_key(|w| (w.0, w.1));
    let rows = array["count"].as_u64().unwrap_or(0) as usize;
    let mut held = vec![(false, 0.0, false); rows];
    let mut out = Vec::new();
    for step in writes.chunk_by(|a, b| a.0 == b.0) {
        for (_, row, live, value) in step {
            if let Some(slot) = held.get_mut(*row) {
                slot.0 = live.unwrap_or(slot.0);
                slot.1 = value.unwrap_or(slot.1);
            }
        }
        for (at, row, ..) in step {
            let Some((live, value, hidden)) = held.get_mut(*row) else {
                continue;
            };
            let hides = *live && read.row(&[*value]).is_none();
            if hides && !*hidden {
                out.push((*at, *row, *value));
            }
            *hidden = hides;
        }
    }
    out
}

pub(crate) fn check(id: &str, params: &Value) -> Vec<Issue> {
    let spec = match Spec::read(id, params, 0) {
        Ok(spec) => spec,
        Err(refused) => {
            return vec![Issue::error(
                refused.code,
                id,
                refused.path,
                params["cycle"].clone(),
                "a cycle's phase is `hashed` or a column of values at least 0 and below 1, and its rate a column or [min, max] above 0 and at most 8",
            )]
        }
    };
    let path = format!("items/{id}/params/cycle/phase");
    let rows = spec.phases.iter().flatten().enumerate();
    rows.filter(|(_, phase)| !within(PHASES, **phase))
        .map(|(row, phase)| columns::out_of_range(id, "cycle.phase", &path, row, *phase, 0))
        .collect()
}

fn seconds(doc: &Map<String, Value>, t: i64, fills: Fills<'_>) -> f64 {
    let advances = fills.planted == Some(ADVANCES_BY_FRAMES_DRAWN);
    let at = match fills.memo.filter(|_| advances) {
        None => t,
        Some(memo) => {
            let mut memo = memo.borrow_mut();
            let (drawn, last, step) = memo.cycled.unwrap_or((0, t, frame_interval(doc)));
            let step = if t > last { t - last } else { step };
            let drawn = drawn + i64::from(t != last);
            memo.cycled = Some((drawn, t, step));
            drawn * step
        }
    };
    at as f64 / FLICKS_PER_SECOND as f64
}

pub(crate) fn turn(
    doc: &Map<String, Value>,
    items: &Items<'_>,
    t: i64,
    layers: &mut [Layer3],
    fills: Fills<'_>,
) -> Result<(), Refused> {
    let seed = doc.get("seed").and_then(Value::as_u64).unwrap_or(0);
    let mut seconds_at = None;
    for layer in layers.iter_mut() {
        let Layer3 {
            solids,
            cycles,
            fed,
            ..
        } = layer;
        let mut specs: BTreeMap<String, Spec> = BTreeMap::new();
        let mut hidden = BTreeSet::new();
        for (place, s) in solids.iter().enumerate() {
            let Some(frames) = s.mesh.as_ref().and_then(|m| m.cycle.as_ref()) else {
                continue;
            };
            if s.batch == 0 || fed.contains_key(&s.batch) {
                continue;
            }
            let owner = s.id.split('#').next().unwrap_or(&s.id);
            if !specs.contains_key(owner) {
                let params = items.get(owner).map_or(&Value::Null, |i| &i["params"]);
                specs.insert(owner.to_string(), Spec::read(owner, params, seed)?);
            }
            match specs[owner].row(&s.id, s.row as usize, [None, None]) {
                Some(at) => of(cycles, s.batch, frames).set(s.row as usize, at),
                None => {
                    hidden.insert(place);
                }
            }
        }
        if !hidden.is_empty() {
            let mut place = 0;
            solids.retain(|_| {
                place += 1;
                !hidden.contains(&(place - 1))
            });
        }
        for cycle in cycles.values_mut() {
            let at = *seconds_at.get_or_insert_with(|| seconds(doc, t, fills));
            cycle.turns = at / cycle.span;
        }
    }
    Ok(())
}

pub(crate) fn of<'c>(
    cycles: &'c mut BTreeMap<u32, Cycle>,
    batch: u32,
    frames: &Frames,
) -> &'c mut Cycle {
    cycles.entry(batch).or_insert_with(|| Cycle {
        span: frames.span,
        ..Cycle::default()
    })
}
