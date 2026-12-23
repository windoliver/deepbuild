use std::rc::Rc;

use deep_canvas_sandbox::layouts;
use deep_sandbox_wasmtime::layouts::Judged;
use serde_json::{json, Map, Value};

use crate::behave::put;
use crate::pages::judged;
use crate::piece::{carried, h64, Item, Piece};
use crate::play::play;
use crate::track::Entry;
use crate::world::{track_of, Record, World};
use crate::{bad, Planted};

const HEADER: usize = 64;
const NODE: usize = 984;
const STATE_BYTES: usize = 7_776;
const ENDED: usize = 68;
const OBJECTIVES: usize = 1_616;
const ENTERED: usize = 3_664;
const ENDINGS_ENTERED: usize = 7_760;
const NONE: i32 = -1;
const OPEN: i32 = 1;

pub struct Graph {
    bytes: Vec<u8>,
}

pub struct Voiced {
    pub node: usize,
    pub line: i32,
    pub take: usize,
    pub voice: i32,
    pub length: f64,
}

struct Watched {
    state: usize,
    entered: Vec<bool>,
    ended: Vec<bool>,
    objectives: Vec<i32>,
    idle: Vec<Value>,
}

struct Runs {
    count: u32,
    graphs: Vec<Watched>,
    trap: Option<Value>,
}

fn i32_at(b: &[u8], at: usize) -> i32 {
    i32::from_le_bytes(b[at..at + 4].try_into().expect("4 bytes"))
}

fn run_seed(seed: u64, run: u32) -> u64 {
    let mut b = seed.to_le_bytes().to_vec();
    b.extend(run.to_le_bytes());
    h64(&b) >> 11
}

impl Graph {
    pub fn read(bytes: Vec<u8>) -> Result<Graph, String> {
        let layout = layouts::named("story.graph@1").expect("story.graph@1 is first-party");
        if bytes.len() as u64 > layout.cap(layouts::Planted::default()) {
            return Err("it passes story.graph@1's cap".into());
        }
        match judged(&layout, &bytes)? {
            Judged::Valid => Ok(Graph { bytes }),
            Judged::Bad(o) => {
                let field = (layout.field)(&bytes, o.max(0) as u64);
                Err(format!("story.graph@1 refuses it at offset {o}, {field}"))
            }
            Judged::Trap(t) => Err(format!("story.graph@1's validator trapped on it: {t}")),
        }
    }

    fn count(&self, at: usize) -> usize {
        i32_at(&self.bytes, at) as usize
    }

    pub fn voiced(&self) -> Vec<Voiced> {
        let (speakers, values, starts) = (self.count(8), self.count(12), self.count(16));
        let nodes = HEADER + 8 * speakers + 16 * values + 8 * starts.div_ceil(2);
        let voiced = |node: usize| {
            let at = nodes + NODE * node;
            let take = usize::try_from(i32_at(&self.bytes, at + 8)).ok()?;
            let speaker = self.count(at);
            let length = self.bytes[at + 16..at + 24].try_into().expect("8 bytes");
            Some(Voiced {
                node,
                line: i32_at(&self.bytes, at + 4),
                take,
                voice: i32_at(&self.bytes, HEADER + 8 * speaker + 4),
                length: f64::from_le_bytes(length),
            })
        };
        (0..self.count(20)).filter_map(voiced).collect()
    }
}

fn watched(item: &Item, params: &Value, declared: &Value) -> Result<Watched, Value> {
    let named = declared["asset"].as_u64();
    let sha = named.and_then(|i| params["assets"][i as usize].as_str());
    let (_, bytes) = (item.assets.iter())
        .find(|(held, _)| Some(held.as_str()) == sha)
        .ok_or_else(|| bad("story.graphs.asset is an index of the item's assets"))?;
    let graph = Graph::read(bytes.clone())
        .map_err(|why| bad(&format!("story.graphs.asset isn't a graph: {why}")))?;
    Ok(Watched {
        state: declared["state"]
            .as_u64()
            .ok_or_else(|| bad("story.graphs.state is an address"))? as usize,
        entered: vec![false; graph.count(20)],
        ended: vec![false; graph.count(32)],
        objectives: vec![0; graph.count(28)],
        idle: Vec::new(),
    })
}

impl Watched {
    fn read(&mut self, run: u32, step: i64, memory: &[u8]) {
        let state = memory
            .get(self.state..)
            .and_then(|m| m.get(..STATE_BYTES))
            .filter(|s| s.starts_with(b"STS1"));
        let mut now = vec![0; self.objectives.len()];
        if let Some(s) = state {
            for (seen, at) in [
                (&mut self.entered, ENTERED),
                (&mut self.ended, ENDINGS_ENTERED),
            ] {
                for (i, e) in seen.iter_mut().enumerate() {
                    *e |= s[at + i] != 0;
                }
            }
            for (i, o) in now.iter_mut().enumerate() {
                *o = i32_at(s, OBJECTIVES + 4 * i);
            }
        }
        let over = state.is_some_and(|s| i32_at(s, ENDED) != NONE);
        let failed = self.idle.last().is_some_and(|f| f["run"] == json!(run));
        if !over && !failed && !now.contains(&OPEN) {
            let closed = (0..now.len())
                .filter(|i| now[*i] != self.objectives[*i])
                .max_by_key(|i| (self.objectives[*i] == OPEN, *i));
            let objective = closed.map_or(json!(NONE), |i| json!(i));
            self.idle
                .push(json!({"run": run, "step": step, "objective": objective}));
        }
        self.objectives = now;
    }
}

fn runs(
    piece_v: &Value,
    piece: &Piece,
    item: &Item,
    track: &[Entry],
    planted: Planted,
    steps: i64,
    params: &Value,
) -> Result<Runs, Value> {
    let count = match params.get("runs") {
        None => 20,
        Some(n) => (n.as_u64().and_then(|n| u32::try_from(n).ok()))
            .filter(|n| *n > 0)
            .ok_or_else(|| bad("runs is 1 or more"))?,
    };
    let seed = match params.get("seed") {
        None => piece.seed as u64,
        Some(Value::String(s)) => s.parse().map_err(|_| bad("seed is a u64"))?,
        Some(v) => v.as_u64().ok_or_else(|| bad("seed is a u64"))?,
    };
    let declared = &piece_v["items"][&item.id]["params"];
    let mut graphs = (declared["story"]["graphs"].as_array().into_iter().flatten())
        .map(|g| watched(item, declared, g))
        .collect::<Result<Vec<_>, _>>()?;
    let at = piece.items.iter().position(|i| i.id == item.id);
    let at = at.expect("the item is the piece's");
    let mut trap = None;
    for run in 0..count {
        let seed = run_seed(seed, run);
        let entries = match params.get("bot").filter(|b| !b.is_null()) {
            None => track.to_vec(),
            Some(_) => {
                let mut call = params.clone();
                call["seed"] = json!(seed);
                call["piece_seed"] = json!("run");
                call["span"] = json!({"steps": steps});
                let played = play(
                    piece_v,
                    &carried(piece_v),
                    &call,
                    Default::default(),
                    &mut |_, _| None,
                )?;
                (played["entries"].as_array().into_iter().flatten())
                    .map(Entry::parse)
                    .collect::<Option<_>>()
                    .ok_or_else(|| bad("track"))?
            }
        };
        let mut piece = piece.clone();
        piece.seed = seed as i64;
        let mut rec = Record::none();
        let mut world = World::new(
            Rc::new(piece),
            track_of(&entries),
            true,
            planted,
            &mut rec,
            None,
        )?;
        for g in &mut graphs {
            g.objectives.fill(0);
        }
        for step in 0..steps {
            world.run_through(step * item.step, &mut rec);
            let memory = world.lives[at].memory();
            for g in &mut graphs {
                g.read(run, step, memory);
            }
        }
        let trapped = rec.traps.iter().find(|t| t["item"] == json!(item.id));
        trap = trap.or_else(|| trapped.map(|t| json!({"run": run, "trap": t})));
    }
    Ok(Runs {
        count,
        graphs,
        trap,
    })
}

impl Runs {
    fn rule(&self, fails: Vec<Value>) -> Value {
        let mut out = json!({"verdict": "PASS", "runs": self.count, "fails": fails});
        if out["fails"] != json!([]) {
            out["verdict"] = json!("FAIL");
        } else if let Some(trap) = &self.trap {
            out["verdict"] = json!("BLOCKED");
            out["why"] = json!(format!(
                "a run trapped, so it says nothing of the steps after: {trap}"
            ));
        }
        out
    }

    fn reach(&self) -> Value {
        let missing = |(g, graph): (usize, &Watched)| {
            let rows = |what: &'static str, seen: &[bool]| {
                (seen.iter().enumerate())
                    .filter(|(_, e)| !**e)
                    .map(move |(i, _)| json!({"graph": g, what: i}))
                    .collect::<Vec<_>>()
            };
            [rows("node", &graph.entered), rows("ending", &graph.ended)].concat()
        };
        self.rule(self.graphs.iter().enumerate().flat_map(missing).collect())
    }

    fn on(&self) -> Value {
        let idle = |(g, graph): (usize, &Watched)| {
            let named = |f: &Value| {
                let mut f = f.clone();
                f["graph"] = json!(g);
                f
            };
            graph.idle.iter().map(named).collect::<Vec<_>>()
        };
        self.rule(self.graphs.iter().enumerate().flat_map(idle).collect())
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn judge(
    piece: &Piece,
    piece_v: &Value,
    track: &[Entry],
    planted: Planted,
    steps: i64,
    rules: &Value,
    out: &mut Map<String, Value>,
) -> Result<(), Value> {
    for item in &piece.items {
        if piece_v["items"][&item.id]["params"].get("story").is_none() {
            continue;
        }
        let mut ran: Option<(&Value, Runs)> = None;
        for (name, read) in [
            ("story.reach", Runs::reach as fn(&Runs) -> Value),
            ("story.on", Runs::on),
        ] {
            let Some(params) = rules.get(name) else {
                continue;
            };
            let same = ran.take().filter(|(p, _)| *p == params);
            let (_, runs) = match same {
                Some(same) => ran.insert(same),
                None => {
                    let runs = runs(piece_v, piece, item, track, planted, steps, params)?;
                    ran.insert((params, runs))
                }
            };
            let judged = if runs.graphs.is_empty() || steps == 0 {
                json!({"verdict": "BLOCKED", "runs": runs.count, "fails": [], "why": format!("{name} reads the graphs the item's story names, over at least one step")})
            } else {
                read(runs)
            };
            put(out, &item.id, name, judged);
        }
    }
    Ok(())
}
