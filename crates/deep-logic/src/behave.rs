use std::rc::Rc;

use serde_json::{json, Map, Value};

use crate::piece::{h64, Item, Piece};
use crate::sight::Level;
use crate::track::Entry;
use crate::world::{track_of, Record, World};
use crate::{bad, bake, Planted};

const ENTERED: usize = 32;
const NEEDS_SEEN: u32 = 1;

struct Tree {
    bytes: Vec<u8>,
    state: usize,
}

impl Tree {
    fn nodes(&self) -> usize {
        u32_at(&self.bytes, 8) as usize
    }
    fn needs_seen(&self, node: usize) -> bool {
        node < self.nodes() && u32_at(&self.bytes, 16 + 32 * node + 24) & NEEDS_SEEN != 0
    }
}

struct Sense {
    level: Level,
    agents: String,
    facing: String,
    targets: String,
    radius: f64,
    lose: f64,
    cone: f64,
    max_age: i64,
}

pub(crate) struct Behave {
    trees: Vec<Tree>,
    sense: Option<Sense>,
    chosen: Option<(String, String)>,
}

fn u32_at(b: &[u8], at: usize) -> u32 {
    b.get(at..at + 4)
        .map_or(0, |x| u32::from_le_bytes(x.try_into().unwrap()))
}

fn f64_at(b: &[u8], at: usize) -> f64 {
    f64::from_le_bytes(b[at..at + 8].try_into().unwrap())
}

fn v3_at(b: &[u8], at: usize) -> [f64; 3] {
    [f64_at(b, at), f64_at(b, at + 8), f64_at(b, at + 16)]
}

fn asset<'a>(item: &'a Item, v: &Value, what: &str) -> Result<&'a [u8], Value> {
    v.as_u64()
        .and_then(|i| item.assets.get(i as usize))
        .map(|(_, b)| b.as_slice())
        .ok_or_else(|| bad(&format!("behave.{what} is an index of the item's assets")))
}

pub(crate) fn declared(piece: &Value, item: &Item) -> Result<Option<Behave>, Value> {
    let Some(d) = piece.pointer(&format!("/items/{}/params/behave", item.id)) else {
        return Ok(None);
    };
    let name = |v: Option<&Value>, what: &str| {
        v.and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| bad(&format!("behave.{what} names a write array")))
    };
    let trees = d
        .get("trees")
        .and_then(Value::as_array)
        .ok_or_else(|| bad("behave.trees is [{asset, state}]"))?
        .iter()
        .map(|t| {
            let bytes = asset(item, &t["asset"], "trees.asset")?.to_vec();
            let state = t["state"]
                .as_u64()
                .ok_or_else(|| bad("behave.trees.state is an address"))?;
            Ok(Tree {
                bytes,
                state: state as usize,
            })
        })
        .collect::<Result<Vec<_>, Value>>()?;
    let sense = match d.get("sense") {
        None => None,
        Some(s) => {
            let level = Level::of(asset(item, &s["shapes"], "sense.shapes")?)
                .map_err(|e| bad(&format!("behave.sense.shapes: {e}")))?;
            let num = |p: &str| {
                s.pointer(p)
                    .and_then(Value::as_f64)
                    .ok_or_else(|| bad(&format!("behave.sense{p} is a number")))
            };
            Some(Sense {
                level,
                agents: name(s.get("agents"), "sense.agents")?,
                facing: name(s.get("facing"), "sense.facing")?,
                targets: name(s.get("targets"), "sense.targets")?,
                radius: num("/sight/radius")?,
                lose: num("/sight/lose_radius")?,
                cone: num("/sight/half_angle")?.to_radians().cos(),
                max_age: num("/max_age")? as i64,
            })
        }
    };
    let chosen = match d.get("chosen") {
        None => None,
        Some(c) => Some((
            name(c.get("leaf"), "chosen.leaf")?,
            name(c.get("target"), "chosen.target")?,
        )),
    };
    Ok(Some(Behave {
        trees,
        sense,
        chosen,
    }))
}

pub(crate) fn run_seed(seed: u64, run: u64) -> i64 {
    let mut b = seed.to_le_bytes().to_vec();
    b.extend(run.to_le_bytes());
    h64(&b) as i64
}

pub(crate) fn reach(
    piece: &Rc<Piece>,
    entries: &[Entry],
    planted: Planted,
    steps: i64,
    params: &Value,
    judged: &[(usize, &Behave)],
) -> Result<Vec<Value>, Value> {
    let runs = params.get("runs").and_then(Value::as_u64).unwrap_or(20);
    let seed = match params.get("seed") {
        None => piece.seed as u64,
        Some(Value::String(s)) => s.parse().map_err(|_| bad("behave.reach.seed is a u64"))?,
        Some(v) => v
            .as_u64()
            .ok_or_else(|| bad("behave.reach.seed is a u64"))?,
    };
    let mut entered: Vec<Vec<Vec<bool>>> = judged
        .iter()
        .map(|(_, b)| b.trees.iter().map(|t| vec![false; t.nodes()]).collect())
        .collect();
    for run in 0..runs {
        let mut p = (**piece).clone();
        p.seed = run_seed(seed, run);
        let mut rec = Record::default();
        let mut world = World::new(Rc::new(p), track_of(entries), true, planted, &mut rec, None)?;
        world.run(steps, &mut rec, &mut |_, _| {});
        for ((i, b), seen) in judged.iter().zip(entered.iter_mut()) {
            let memory = world.lives[*i].memory();
            for (t, nodes) in b.trees.iter().zip(seen.iter_mut()) {
                for (n, e) in nodes.iter_mut().enumerate() {
                    *e |= memory.get(t.state + ENTERED + n).is_some_and(|x| *x != 0);
                }
            }
        }
    }
    Ok(entered
        .iter()
        .map(|trees| {
            let fails: Vec<Value> = trees
                .iter()
                .enumerate()
                .flat_map(|(t, nodes)| {
                    nodes
                        .iter()
                        .enumerate()
                        .filter(|(_, e)| !**e)
                        .map(move |(n, _)| json!({"tree": t, "node": n}))
                })
                .collect();
            json!({"verdict": if fails.is_empty() { "PASS" } else { "FAIL" }, "fails": fails, "runs": runs})
        })
        .collect())
}

struct Pair {
    seen: bool,
    lost: Option<i64>,
}

pub(crate) fn agree(item: &Item, b: &Behave, rec: &Record, steps: i64) -> Result<Value, Value> {
    let (Some(s), Some((leaf, target)), Some(tree)) = (&b.sense, &b.chosen, b.trees.first()) else {
        return Ok(
            json!({"verdict": "BLOCKED", "fails": [], "why": "sense.agree reads behave's trees, sense and chosen"}),
        );
    };
    let at = |name: &str, ty: &str| {
        item.write(name)
            .filter(|e| e.ty == ty)
            .map(|e| (e.offset as usize, e.size as usize))
            .ok_or_else(|| bad(&format!("behave names {name}, a {ty} write array")))
    };
    let (pos, facing, targets) = (
        at(&s.agents, "vec3")?,
        at(&s.facing, "vec3")?,
        at(&s.targets, "vec3")?,
    );
    let (leaf, target) = (at(leaf, "i32")?, at(target, "i32")?);
    let n = (pos.1 / 24)
        .min(facing.1 / 24)
        .min(leaf.1 / 4)
        .min(target.1 / 4);
    let m = targets.1 / 24;
    let mut pairs: Vec<Pair> = (0..n * m)
        .map(|_| Pair {
            seen: false,
            lost: None,
        })
        .collect();
    let mut last: Option<Vec<u8>> = None;
    let mut fails = Vec::new();
    let mut player = bake::Player::new(rec, item);
    for k in 0..steps {
        let Some(bytes) = player.at(k) else { continue };
        if let Some(prev) = &last {
            for a in 0..n {
                let eye = v3_at(prev, pos.0 + 24 * a);
                let face = v3_at(prev, facing.0 + 24 * a);
                for t in 0..m {
                    let to = v3_at(prev, targets.0 + 24 * t);
                    let p = &mut pairs[a * m + t];
                    let d = [to[0] - eye[0], to[1] - eye[1], to[2] - eye[2]];
                    let dist = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
                    let f = (face[0] * face[0] + face[1] * face[1] + face[2] * face[2]).sqrt();
                    let inside = dist == 0.0
                        || (d[0] * face[0] + d[1] * face[1] + d[2] * face[2]) / (dist * f)
                            >= s.cone;
                    let reach = if p.seen { s.lose } else { s.radius };
                    let seen = dist <= reach && inside && !s.level.blocks(eye, to);
                    if seen {
                        p.lost = None;
                    } else if p.seen {
                        p.lost = Some(k);
                    }
                    p.seen = seen;
                }
            }
        }
        for a in 0..n {
            let node = i32::from_le_bytes(bytes[leaf.0 + 4 * a..][..4].try_into().unwrap());
            if node < 0 || !tree.needs_seen(node as usize) {
                continue;
            }
            let t = i32::from_le_bytes(bytes[target.0 + 4 * a..][..4].try_into().unwrap());
            let known = usize::try_from(t).ok().filter(|t| *t < m).is_some_and(|t| {
                let p = &pairs[a * m + t];
                p.seen || p.lost.is_some_and(|l| k - l < s.max_age)
            });
            if !known {
                fails.push(json!({"agent": a, "step": k, "target": t, "node": node}));
            }
        }
        last = Some(bytes.to_vec());
    }
    Ok(json!({"verdict": if fails.is_empty() { "PASS" } else { "FAIL" }, "fails": fails}))
}

pub(crate) fn put(out: &mut Map<String, Value>, id: &str, rule: &str, v: Value) {
    let e = out
        .entry(id.to_string())
        .or_insert_with(|| json!({"rules": {}}));
    if !e.get("rules").is_some_and(Value::is_object) {
        e["rules"] = json!({});
    }
    e["rules"][rule] = v;
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn judge(
    piece: &Rc<Piece>,
    piece_v: &Value,
    entries: &[Entry],
    planted: Planted,
    rec: &Record,
    steps: i64,
    rules: &Value,
    out: &mut Map<String, Value>,
) -> Result<(), Value> {
    let declared: Vec<(usize, Behave)> = piece
        .items
        .iter()
        .enumerate()
        .filter_map(|(i, item)| {
            declared(piece_v, item)
                .transpose()
                .map(|b| b.map(|b| (i, b)))
        })
        .collect::<Result<_, _>>()?;
    let mut put = |id: &str, rule: &str, v: Value| put(out, id, rule, v);
    if let Some(params) = rules.get("behave.reach") {
        let judged: Vec<(usize, &Behave)> = declared.iter().map(|(i, b)| (*i, b)).collect();
        for ((i, _), v) in judged
            .iter()
            .zip(reach(piece, entries, planted, steps, params, &judged)?)
        {
            put(&piece.items[*i].id, "behave.reach", v);
        }
    }
    if rules.get("sense.agree").is_some() {
        for (i, b) in &declared {
            let item = &piece.items[*i];
            put(&item.id, "sense.agree", agree(item, b, rec, steps)?);
        }
    }
    Ok(())
}
