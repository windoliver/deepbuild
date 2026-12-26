use std::collections::BTreeMap;

use serde_json::{json, Value};
use sha2::Digest as _;

#[cfg(all(target_arch = "wasm32", feature = "exports"))]
mod wasm;

pub const KIND: &str = "policy@1";
pub const TRAIN_DOMAIN: &[u8] = b"deep.train@1";

pub type Row = [i32; 3];

pub fn ln(x: f64) -> f64 {
    if cfg!(feature = "plant-platform-math") {
        x.ln()
    } else {
        libm::log(x)
    }
}

pub fn mix(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

pub fn draw(seed: u64, k: i64, salt: u64) -> u64 {
    mix(seed ^ mix(k as u64 ^ mix(salt)))
}

pub fn unit(bits: u64) -> f64 {
    ((bits >> 11) as f64 + 0.5) / (1u64 << 53) as f64
}

fn seed_of(bytes: &[u8]) -> u64 {
    let d = sha2::Sha256::digest(bytes);
    u64::from_be_bytes(d[..8].try_into().unwrap_or([0; 8])) >> 11
}

pub fn train_seed(seed: u64, episode: u64) -> u64 {
    let mut b = TRAIN_DOMAIN.to_vec();
    b.extend(seed.to_le_bytes());
    b.extend(episode.to_le_bytes());
    seed_of(&b)
}

pub fn run_seed(seed: u64, run: u32) -> u64 {
    let mut b = seed.to_le_bytes().to_vec();
    b.extend(run.to_le_bytes());
    seed_of(&b)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    sha2::Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn feed(v: &Value, eat: &mut dyn FnMut(&[u8])) {
    match v {
        Value::Number(n) => eat(&n.as_f64().unwrap_or(0.0).to_bits().to_le_bytes()),
        Value::Bool(b) => eat(&f64::from(u8::from(*b)).to_bits().to_le_bytes()),
        Value::Array(a) => {
            eat(&[9]);
            eat(&(a.len() as u64).to_le_bytes());
            for x in a {
                feed(x, eat);
            }
        }
        Value::String(s) => {
            eat(&[7]);
            eat(s.as_bytes());
        }
        _ => eat(&[0]),
    }
}

pub fn key(arrays: &[&[Value]]) -> u64 {
    let mut h = 0xcbf2_9ce4_8422_2325u64;
    let mut eat = |bytes: &[u8]| {
        for b in bytes {
            h ^= u64::from(*b);
            h = h.wrapping_mul(0x0100_0000_01b3);
        }
    };
    for a in arrays {
        eat(&(a.len() as u64).to_le_bytes());
        for x in *a {
            feed(x, &mut eat);
        }
    }
    h
}

pub fn path_of(v: &Value) -> Option<&str> {
    v.as_str().or_else(|| {
        ["name", "path", "at"]
            .iter()
            .find_map(|k| v.get(*k).and_then(Value::as_str))
    })
}

pub const LISTS: [&str; 3] = ["legal.rows", "legal.count", "legal.score"];

pub fn named(play: &Value) -> Vec<(String, String, usize)> {
    let mut out: Vec<(String, String, usize)> = Vec::new();
    let path = |v: &Value| path_of(v).map(str::to_string);
    let me = play
        .pointer("/units/self")
        .and_then(Value::as_u64)
        .unwrap_or(0) as usize;
    for k in ["turn", "accepted", "refused"] {
        if let Some(p) = play.get(k).and_then(path) {
            out.push((k.into(), p, 0));
        }
    }
    for group in ["rewards", "values"] {
        for (k, v) in play
            .get(group)
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if let Some(p) = path(v) {
                out.push((k.clone(), p, 0));
            }
        }
    }
    for k in ["hp", "side", "alive"] {
        if let Some(p) = play.pointer(&format!("/units/{k}")).and_then(path) {
            out.push((k.into(), p, me));
        }
    }
    for form in ["side", "space", "vehicle"] {
        let Some(units) = play.pointer(&format!("/{form}/units")) else {
            continue;
        };
        let row = units.get("self").and_then(Value::as_u64).unwrap_or(0) as usize;
        for k in [
            "pos", "facing", "yaw", "pitch", "speed", "alive", "side", "hp",
        ] {
            if out.iter().any(|(n, _, _)| n == k) {
                continue;
            }
            if let Some(p) = units.get(k).and_then(path) {
                out.push((k.into(), p, row));
            }
        }
    }
    let pointers = [
        ("cell", "/units/cell"),
        ("cells", "/grid/cells"),
        ("floor", "/grid/floor"),
        ("legal.rows", "/legal/rows"),
        ("legal.count", "/legal/count"),
        ("legal.score", "/legal/score"),
    ];
    for (name, at) in pointers {
        if let Some(p) = play.pointer(at).and_then(path) {
            out.push((name.into(), p, 0));
        }
    }
    out
}

pub fn hidden(play: &Value) -> Vec<String> {
    play.get("hidden")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|n| n.as_str().map(str::to_string))
        .collect()
}

pub fn shown_names(play: &Value) -> Vec<String> {
    let hidden = hidden(play);
    named(play)
        .into_iter()
        .map(|(n, _, _)| n)
        .filter(|n| !LISTS.contains(&n.as_str()) && !hidden.contains(n))
        .collect()
}

pub fn refused(code: &str, name: &str, what: String) -> Value {
    json!({"ok": false, "code": code, "name": name, "what": what})
}

pub fn shown(play: &Value, names: &[String], whose: &str) -> Result<(), Value> {
    let hidden = hidden(play);
    match names.iter().find(|n| hidden.contains(n)) {
        Some(n) => Err(refused(
            "play.hidden",
            n,
            format!("{whose} reads {n}, which the play interface hides from players"),
        )),
        None => Ok(()),
    }
}

pub fn row_of(v: &Value) -> Option<Row> {
    let a = v.as_array()?;
    let n = |i: usize| a.get(i)?.as_i64().and_then(|x| i32::try_from(x).ok());
    Some([n(0)?, n(1)?, n(2)?])
}

pub fn listed(rows: &[Value], count: &[Value], actions: usize) -> Vec<Row> {
    let n = count
        .first()
        .map_or(0.0, |v| {
            v.as_f64().or(v.as_bool().map(f64::from)).unwrap_or(0.0)
        })
        .max(0.0) as usize;
    let flat: Vec<i32> = rows
        .iter()
        .map(|v| v.as_i64().unwrap_or(0) as i32)
        .collect();
    flat.as_chunks::<3>()
        .0
        .iter()
        .take(n)
        .copied()
        .filter(|r| usize::try_from(r[0]).is_ok_and(|a| a < actions))
        .collect()
}

#[derive(Clone, Debug, PartialEq)]
pub struct Policy {
    pub reads: Vec<String>,
    pub every: u32,
    pub sharpness: f64,
    pub states: BTreeMap<u64, Vec<(Row, f64)>>,
    pub train: Value,
}

impl Policy {
    pub fn parse(bytes: &[u8]) -> Result<Policy, String> {
        let v: Value =
            serde_json::from_slice(bytes).map_err(|e| format!("the policy isn't JSON: {e}"))?;
        if v["kind"] != KIND {
            return Err(format!("the asset's kind is {}, not {KIND}", v["kind"]));
        }
        let reads = v["reads"]
            .as_array()
            .and_then(|a| a.iter().map(|r| r.as_str().map(str::to_string)).collect())
            .ok_or("the policy's reads are names")?;
        let every = v["every"]
            .as_u64()
            .and_then(|e| u32::try_from(e).ok())
            .filter(|e| *e > 0)
            .ok_or("the policy acts every 1 step or more")?;
        let sharpness = v["sharpness"]
            .as_f64()
            .filter(|t| *t > 0.0)
            .ok_or("the policy's sharpness is above 0")?;
        let mut states = BTreeMap::new();
        for s in v["states"]
            .as_array()
            .ok_or("the policy's states are a list")?
        {
            let k = s[0]
                .as_str()
                .and_then(|h| u64::from_str_radix(h, 16).ok())
                .ok_or("a state's key is 16 hex digits")?;
            let rows = s[1]
                .as_array()
                .ok_or("a state's rows are a list")?
                .iter()
                .map(|r| Some((row_of(r)?, r.get(3)?.as_f64()?)))
                .collect::<Option<Vec<_>>>()
                .ok_or("a state's row is [action, a, b, q]")?;
            states.insert(k, rows);
        }
        Ok(Policy {
            reads,
            every,
            sharpness,
            states,
            train: v["train"].clone(),
        })
    }

    pub fn bytes(&self) -> Vec<u8> {
        let states: Vec<Value> = self
            .states
            .iter()
            .map(|(k, rows)| {
                let rows: Vec<Value> = rows
                    .iter()
                    .map(|(r, q)| json!([r[0], r[1], r[2], q]))
                    .collect();
                json!([format!("{k:016x}"), rows])
            })
            .collect();
        let v = json!({"kind": KIND, "math": "pinned", "reads": self.reads, "every": self.every,
                       "sharpness": self.sharpness, "states": states, "train": self.train});
        serde_json::to_vec(&v).unwrap_or_default()
    }

    pub fn seeds(&self) -> Vec<u64> {
        self.train["seeds"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
            .collect()
    }

    fn score(&self, key: u64, row: &Row) -> f64 {
        self.states
            .get(&key)
            .and_then(|rows| rows.iter().find(|(x, _)| x == row))
            .map_or(0.0, |(_, q)| *q)
    }
}

pub struct Player {
    pub policy: Policy,
    seed: u64,
    chain: u64,
}

impl Player {
    pub fn new(policy: Policy, seed: u64) -> Player {
        Player {
            policy,
            seed,
            chain: 0,
        }
    }

    pub fn act(&mut self, k: i64, key: u64, listed: &[Row]) -> Option<Row> {
        let q: Vec<f64> = listed.iter().map(|r| self.policy.score(key, r)).collect();
        let top = q.iter().copied().reduce(f64::max)?;
        let spread = top - q.iter().copied().reduce(f64::min)?;
        let mut best: Option<(f64, Row)> = None;
        for (i, row) in listed.iter().enumerate() {
            let u = unit(draw(self.seed ^ self.chain, k, i as u64));
            let noise = -ln(-ln(u));
            self.chain = mix(self.chain ^ noise.to_bits());
            let scaled = if spread > 0.0 {
                self.policy.sharpness * (q[i] - top) / spread
            } else {
                0.0
            };
            if best.is_none_or(|(b, _)| scaled + noise > b) {
                best = Some((scaled + noise, *row));
            }
        }
        best.map(|(_, r)| r)
    }
}

pub struct Turn {
    pub key: u64,
    pub row: Row,
    pub reward: f64,
    pub next: Option<(u64, Vec<Row>)>,
}

#[derive(Clone, Debug, Default)]
pub struct Learner {
    pub q: BTreeMap<u64, BTreeMap<Row, f64>>,
    pub alpha: f64,
    pub gamma: f64,
}

impl Learner {
    fn value(&self, key: u64, row: &Row) -> f64 {
        self.q
            .get(&key)
            .and_then(|rows| rows.get(row))
            .copied()
            .unwrap_or(0.0)
    }

    pub fn best(&self, key: u64, rows: &[Row]) -> f64 {
        rows.iter()
            .map(|r| self.value(key, r))
            .reduce(f64::max)
            .unwrap_or(0.0)
    }

    pub fn explore(&self, key: u64, rows: &[Row], epsilon: f64, bits: u64) -> Option<Row> {
        if rows.is_empty() {
            return None;
        }
        if unit(bits) < epsilon {
            return Some(rows[(mix(bits) % rows.len() as u64) as usize]);
        }
        let top = self.best(key, rows);
        let ties: Vec<Row> = rows
            .iter()
            .copied()
            .filter(|r| self.value(key, r) == top)
            .collect();
        Some(ties[(mix(bits ^ 1) % ties.len() as u64) as usize])
    }

    pub fn learn(&mut self, turns: &[Turn]) {
        for t in turns.iter().rev() {
            let ahead = t
                .next
                .as_ref()
                .map_or(0.0, |(k, rows)| self.gamma * self.best(*k, rows));
            let target = t.reward + ahead;
            let q = self.q.entry(t.key).or_default().entry(t.row).or_insert(0.0);
            *q += self.alpha * (target - *q);
        }
    }

    pub fn policy(&self, reads: Vec<String>, every: u32, sharpness: f64, train: Value) -> Policy {
        let states = self
            .q
            .iter()
            .map(|(k, rows)| (*k, rows.iter().map(|(r, q)| (*r, *q)).collect()))
            .collect();
        Policy {
            reads,
            every,
            sharpness,
            states,
            train,
        }
    }
}

fn bad(what: &str) -> Value {
    json!({"ok": false, "code": "bad_input", "what": what})
}

pub fn base64_decode(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in text
        .bytes()
        .filter(|c| *c != b'=' && !c.is_ascii_whitespace())
    {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => return None,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Some(out)
}

fn acts(call: &Value) -> Result<Value, Value> {
    let bytes = call["policy"]
        .as_str()
        .and_then(base64_decode)
        .ok_or_else(|| bad("policy: the policy's bytes in base64"))?;
    let policy = Policy::parse(&bytes).map_err(|e| refused("policy.bad", "policy", e))?;
    let play = call
        .get("play")
        .filter(|p| p.is_object())
        .ok_or_else(|| bad("play"))?;
    shown(play, &policy.reads, "the policy")?;
    let seed = call["seed"].as_u64().ok_or_else(|| bad("seed"))?;
    let values = call["values"]
        .as_object()
        .ok_or_else(|| bad("values: by path"))?;
    let names = named(play);
    let steps_of = |name: &str| -> Result<&Vec<Value>, Value> {
        let (_, path, _) = names.iter().find(|(n, _, _)| n == name).ok_or_else(|| {
            refused(
                "play.missing",
                name,
                format!("the play interface declares no name {name}"),
            )
        })?;
        values
            .get(path)
            .and_then(Value::as_array)
            .ok_or_else(|| bad(&format!("values: no steps of {path}, which {name} names")))
    };
    let reads = policy
        .reads
        .iter()
        .map(|n| steps_of(n))
        .collect::<Result<Vec<_>, _>>()?;
    let (rows, count) = (steps_of("legal.rows")?, steps_of("legal.count")?);
    let actions = play["actions"].as_object().map_or(0, |a| a.len());
    let empty = Vec::new();
    let at = |steps: &Vec<Value>, k: usize| -> Vec<Value> {
        steps
            .get(k)
            .and_then(Value::as_array)
            .unwrap_or(&empty)
            .clone()
    };
    let every = i64::from(policy.every);
    let mut player = Player::new(policy, seed);
    let out: Vec<Value> = (0..rows.len())
        .map(|k| {
            if k as i64 % every != 0 {
                return Value::Null;
            }
            let arrays: Vec<Vec<Value>> = reads.iter().map(|s| at(s, k)).collect();
            let slices: Vec<&[Value]> = arrays.iter().map(Vec::as_slice).collect();
            let list = listed(&at(rows, k), &at(count, k), actions);
            player
                .act(k as i64, key(&slices), &list)
                .map_or(Value::Null, |r| json!(r))
        })
        .collect();
    Ok(json!({"ok": true, "arch": std::env::consts::ARCH, "rows": out}))
}

pub fn answer(text: &str) -> String {
    let reply = match serde_json::from_str::<Value>(text) {
        Ok(call) if call["call"] == "act" => acts(&call).unwrap_or_else(|e| e),
        Ok(_) => bad("call: act"),
        Err(_) => bad("a call is one JSON object"),
    };
    reply.to_string()
}
