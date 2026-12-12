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
    let played = crate::fixtures::played(params, path, read)?;
    let rate = played.rate;
    let count = played.len();
    let mixes = params["interpolate"].as_str() == Some("linear");
    let mut h = Hasher::new("scene3d.cycle");
    for sha in &played.hashes {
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
        count: count as u32,
        mixes,
        span: count as f64 / rate,
        bounds: [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]],
    };
    for k in 0..count {
        let mesh = played.load(k, path, read)?;
        let rest = first.get_or_insert_with(|| mesh.clone());
        let same = mesh.positions.len() == rest.positions.len() && mesh.indices == rest.indices;
        if !same || !played.pairs(0, k) {
            return Err(refused("out_of_range", played.at(k)));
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
    rated: Option<Vec<f64>>,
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
        let written = |rows: &[Value], field: &str| {
            (rows.iter().map(|v| v.as_f64().ok_or_else(|| bad(field))))
                .collect::<Result<Vec<f64>, Refused>>()
        };
        let phases = match &cycle["phase"] {
            Value::Null => None,
            Value::String(word) if word == "hashed" => None,
            Value::Array(rows) => Some(written(rows, "phase")?),
            column if arrays::is_array(column) => None,
            _ => return Err(bad("phase")),
        };
        let (rates, rated) = match &cycle["rate"] {
            Value::Null => ([1.0, 1.0], None),
            Value::Array(ends) if ends.len() == 2 => match (ends[0].as_f64(), ends[1].as_f64()) {
                (Some(lo), Some(hi)) if within(RATES, lo) && within(RATES, hi) && lo <= hi => {
                    ([lo, hi], None)
                }
                _ => return Err(bad("rate")),
            },
            Value::Array(rows) => ([1.0, 1.0], Some(written(rows, "rate")?)),
            column if arrays::is_array(column) => ([1.0, 1.0], None),
            _ => return Err(bad("rate")),
        };
        Ok(Spec {
            phases,
            rates,
            rated,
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
        let ranged = rate.is_none() && self.rated.is_none() && lo != hi;
        let hashes = (phase.is_none() && self.phases.is_none()) || ranged;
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
        let rate = match (rate, &self.rated, drawn) {
            (Some(read), ..) => read,
            (None, Some(rows), _) => *rows.get(row).filter(|r| within(RATES, **r))?,
            (None, None, Some([_, share])) if ranged => lo + (hi - lo) * share,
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
    let columns = [
        ("phase", &spec.phases, PHASES),
        ("rate", &spec.rated, RATES),
    ];
    let mut issues = Vec::new();
    for (name, rows, range) in columns {
        let path = format!("items/{id}/params/cycle/{name}");
        let column = format!("cycle.{name}");
        for (row, value) in rows.iter().flatten().enumerate() {
            if !within(range, *value) {
                issues.push(columns::out_of_range(id, &column, &path, row, *value, 0));
            }
        }
    }
    issues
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
    let seed = deep_canvas::document::seed(doc);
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn spec(cycle: Value, seed: u64) -> Result<Spec, Refused> {
        Spec::read("crowd", &json!({"cycle": cycle}), seed)
    }

    fn element(slot: usize) -> String {
        format!("crowd#{slot}.1")
    }

    #[test]
    fn a_hashed_phase_is_below_one_and_differs_by_element_and_by_seed() {
        let hashed = spec(Value::Null, 7).unwrap();
        let rows: Vec<[f32; 2]> = (0..64)
            .map(|slot| hashed.row(&element(slot), slot, [None, None]).unwrap())
            .collect();
        assert!(rows.iter().all(|[phase, _]| (0.0..1.0).contains(phase)));
        assert!(rows.iter().all(|[_, rate]| *rate == 1.0));
        let phases: BTreeSet<u32> = rows.iter().map(|[phase, _]| phase.to_bits()).collect();
        assert!(
            phases.len() > 56,
            "64 elements draw {} phases",
            phases.len()
        );
        assert_eq!(hashed.row(&element(3), 3, [None, None]), Some(rows[3]));
        let reseeded = spec(json!({"phase": "hashed"}), 8).unwrap();
        assert_ne!(reseeded.row(&element(3), 3, [None, None]), Some(rows[3]));
    }

    #[test]
    fn a_rate_range_draws_each_elements_rate_inside_it() {
        let ranged = spec(json!({"rate": [0.5, 2]}), 7).unwrap();
        let rates: Vec<f32> = (0..64)
            .map(|slot| {
                ranged
                    .row(&element(slot), slot, [Some(0.25), None])
                    .unwrap()[1]
            })
            .collect();
        assert!(rates.iter().all(|rate| (0.5..=2.0).contains(rate)));
        let drawn: BTreeSet<u32> = rates.iter().map(|rate| rate.to_bits()).collect();
        assert!(drawn.len() > 56, "64 elements draw {} rates", drawn.len());
        assert!(rates.iter().any(|rate| *rate > 1.25) && rates.iter().any(|rate| *rate < 1.25));
        let read = ranged.row(&element(0), 0, [Some(0.25), Some(4.0)]);
        assert_eq!(read, Some([0.25, 4.0]));
    }

    #[test]
    fn a_written_column_gives_each_row_its_value_and_hides_a_row_out_of_range() {
        let params = json!({"cycle": {"phase": [0, 0.5, 1.2, 0.25], "rate": [1, 9, 2, 0]}});
        let written = Spec::read("crowd", &params, 7).unwrap();
        let row = |slot: usize| written.row(&element(slot), slot, [None, None]);
        assert_eq!(row(0), Some([0.0, 1.0]));
        assert_eq!(row(1), None);
        assert_eq!(row(2), None);
        assert_eq!(row(3), None);
        assert_eq!(row(4), None);
        let raised: Vec<(String, u64, f64)> = check("crowd", &params)
            .iter()
            .map(|issue| {
                assert_eq!(issue.code, "column.out_of_range");
                let named = &issue.actual;
                (
                    named["column"].as_str().unwrap().to_string(),
                    named["row"].as_u64().unwrap(),
                    named["value"].as_f64().unwrap(),
                )
            })
            .collect();
        let wanted = [
            ("cycle.phase", 2, 1.2),
            ("cycle.rate", 1, 9.0),
            ("cycle.rate", 3, 0.0),
        ];
        assert_eq!(raised.len(), wanted.len());
        for (column, row, value) in wanted {
            assert!(
                raised.contains(&(column.to_string(), row, value)),
                "{column} row {row}"
            );
        }
    }

    #[test]
    fn a_cycle_that_is_no_range_or_column_is_refused_at_its_field() {
        let refused = |cycle: Value| spec(cycle, 7).err().map(|r| (r.code, r.path));
        let at = |field: &str| Some(("out_of_range", format!("items/crowd/params/cycle/{field}")));
        assert_eq!(refused(json!({"rate": [0, 1]})), at("rate"));
        assert_eq!(refused(json!({"rate": [1, 9]})), at("rate"));
        assert_eq!(refused(json!({"rate": [2, 1]})), at("rate"));
        assert_eq!(refused(json!({"rate": 2})), at("rate"));
        assert_eq!(refused(json!({"phase": "random"})), at("phase"));
        assert_eq!(refused(json!({"phase": ["a"]})), at("phase"));
        assert_eq!(refused(json!({"rate": [0.5, 8]})), None);
        assert_eq!(check("crowd", &json!({"cycle": {"rate": [1, 9]}})).len(), 1);
    }

    #[test]
    fn a_cycle_column_raises_for_a_live_slot_at_the_step_it_cannot_be_read() {
        let array = |ty: &str, steps: Value| json!({"type": ty, "count": 2, "every": 10, "linear": false, "steps": steps});
        let arrays = json!({
            "brain.live": array("bool", json!([
                {"step": 0, "changed": [[0, 2]], "values": [[0, [false, true]]]},
                {"step": 2, "changed": [[0, 1]], "values": [[0, [true]]]}])),
            "brain.rate": array("f64", json!([
                {"step": 0, "changed": [[0, 2]], "values": [[0, [0, 1]]]},
                {"step": 3, "changed": [[1, 2]], "values": [[1, [9]]]},
                {"step": 4, "changed": [[1, 2]], "values": [[1, [8]]]},
                {"step": 5, "changed": [[1, 2]], "values": [[1, [8.5]]]}])),
        });
        let item = json!({"kind": "instance@1", "params": {
            "live": {"array": "brain.live", "as": "bool"},
            "cycle": {"rate": {"array": "brain.rate", "as": "f32"}},
        }});
        let readers = crate::slots::readers("crowd", &item["params"]);
        let reader = readers.iter().find(|r| r.name == "cycle.rate").unwrap();
        let read = columns::Read::of(&reader.column, "f64").unwrap();
        let raised = excursions(&arrays, &item, reader, &read, &arrays["brain.rate"]);
        assert_eq!(raised, [(2, 0, 0.0), (3, 1, 9.0), (5, 1, 8.5)]);
    }

    #[test]
    fn a_sequence_prototype_whose_frames_hold_other_object_paths_is_refused_at_its_asset() {
        use crate::fixtures::tests::{convert_sequence, third_frame_flag_renamed, SHA};
        let params = json!({"asset": SHA, "interpolate": "linear"});
        let played = |file: Vec<u8>| {
            let read = move |sha: &str| (sha == SHA).then(|| file.clone());
            let out = sequence(&params, "items/proto/params", &read, None);
            out.err().map(|r| (r.code, r.path))
        };
        assert_eq!(played(convert_sequence(3, 30.0, 1.0)), None);
        let at = ("out_of_range", "items/proto/params/asset".to_string());
        assert_eq!(played(third_frame_flag_renamed(3)), Some(at));
    }
}
