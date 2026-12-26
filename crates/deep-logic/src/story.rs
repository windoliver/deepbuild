use deep_canvas_sandbox::layouts;
use deep_sandbox_wasmtime::layouts::Judged;
use serde_json::{json, Map, Value};

use crate::bad;
use crate::behave::put;
use crate::pages::judged;
use crate::piece::Item;
use crate::seeded::{Ran, Seeded};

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
    ran: Ran,
    graphs: Vec<Watched>,
}

fn i32_at(b: &[u8], at: usize) -> i32 {
    i32::from_le_bytes(b[at..at + 4].try_into().expect("4 bytes"))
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

fn runs(seeded: &Seeded, item: &Item, params: &Value) -> Result<Runs, Value> {
    let declared = seeded.declared(item);
    let mut graphs = (declared["story"]["graphs"].as_array().into_iter().flatten())
        .map(|g| watched(item, declared, g))
        .collect::<Result<Vec<_>, _>>()?;
    let ran = seeded.runs(item, params, &mut |run, step, world, at| {
        for g in &mut graphs {
            if step == 0 {
                g.objectives.fill(0);
            }
            g.read(run, step, world.lives[at].memory());
        }
    })?;
    Ok(Runs { ran, graphs })
}

impl Runs {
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
        self.ran
            .rule(self.graphs.iter().enumerate().flat_map(missing).collect())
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
        self.ran
            .rule(self.graphs.iter().enumerate().flat_map(idle).collect())
    }
}

pub(crate) fn judge(
    seeded: &Seeded,
    rules: &Value,
    out: &mut Map<String, Value>,
) -> Result<(), Value> {
    for item in &seeded.piece.items {
        if seeded.declared(item).get("story").is_none() {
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
                    let runs = runs(seeded, item, params)?;
                    ran.insert((params, runs))
                }
            };
            let judged = if runs.graphs.is_empty() || seeded.steps == 0 {
                json!({"verdict": "BLOCKED", "runs": runs.ran.count, "fails": [], "why": format!("{name} reads the graphs the item's story names, over at least one step")})
            } else {
                read(runs)
            };
            put(out, &item.id, name, judged);
        }
    }
    Ok(())
}
