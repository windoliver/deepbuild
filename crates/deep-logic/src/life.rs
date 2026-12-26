use std::cmp::Reverse;
use std::collections::BinaryHeap;

use deep_canvas_sandbox::layouts;
use deep_sandbox_wasmtime::layouts::Judged;
use serde_json::{json, Map, Value};

use crate::bad;
use crate::pages::judged;
use crate::piece::Item;
use crate::seeded::{Ran, Seeded};

const S_HEAD: usize = 64;
const S_UNIT: usize = 256;
const F_TEMPER: usize = 0;
const F_CHOICE: usize = 8;
const F_NEEDS: usize = 32;
const POPS_A_CALL: usize = 6_000;

pub(crate) struct Life {
    table: Vec<u8>,
    graph: Vec<u8>,
    units: Vec<u8>,
    state: Option<usize>,
}

fn u32_at(b: &[u8], at: usize) -> u32 {
    b.get(at..at + 4)
        .map_or(0, |x| u32::from_le_bytes(x.try_into().unwrap()))
}

fn i32_at(b: &[u8], at: usize) -> i32 {
    u32_at(b, at) as i32
}

fn f64_at(b: &[u8], at: usize) -> f64 {
    b.get(at..at + 8)
        .map_or(f64::NAN, |x| f64::from_le_bytes(x.try_into().unwrap()))
}

pub(crate) fn declared(piece: &Value, item: &Item) -> Result<Option<Life>, Value> {
    let Some(d) = piece.pointer(&format!("/items/{}/params/life", item.id)) else {
        return Ok(None);
    };
    let asset = |what: &str| {
        d.get(what)
            .and_then(Value::as_u64)
            .and_then(|i| item.assets.get(i as usize))
            .map(|(_, b)| b.clone())
            .ok_or_else(|| bad(&format!("life.{what} is an index of the item's assets")))
    };
    let state = match d.get("state") {
        None => None,
        Some(v) => Some(v.as_u64().ok_or_else(|| bad("life.state is an address"))? as usize),
    };
    Ok(Some(Life {
        table: asset("table")?,
        graph: asset("graph")?,
        units: asset("units")?,
        state,
    }))
}

struct Table {
    length: f64,
    needs: usize,
    temperaments: usize,
    offers: Vec<(u32, Vec<u32>)>,
}

fn table(b: &[u8]) -> Result<Table, Value> {
    if u32_at(b, 0) != u32::from_le_bytes(*b"LIFT") || u32_at(b, 4) != 1 {
        return Err(bad("life.table names life.table@1 bytes"));
    }
    let layout = layouts::named("life.table@1").expect("life.table@1 is first-party");
    if b.len() as u64 > layout.cap(layouts::Planted::default()) {
        return Err(bad("life.table passes life.table@1's cap"));
    }
    match judged(&layout, b).map_err(|e| bad(&format!("life.table: {e}")))? {
        Judged::Valid => {}
        Judged::Bad(o) => {
            let field = (layout.field)(b, o.max(0) as u64);
            return Err(bad(&format!(
                "life.table@1 refuses life.table at offset {o}, {field}"
            )));
        }
        Judged::Trap(t) => return Err(bad(&format!("life.table@1's validator trapped: {t}"))),
    }
    let (needs, temperaments, offers) = (
        u32_at(b, 40) as usize,
        u32_at(b, 44) as usize,
        u32_at(b, 48) as usize,
    );
    let at = 64 + 24 * needs + 144 * temperaments;
    let offers = (0..offers)
        .map(|o| {
            let r = at + 80 * o;
            let count = u32_at(b, r + 8).min(4) as usize;
            (
                u32_at(b, r),
                (0..count).map(|j| u32_at(b, r + 16 + 16 * j)).collect(),
            )
        })
        .collect();
    Ok(Table {
        length: f64_at(b, 8),
        needs,
        temperaments,
        offers,
    })
}

type Walks = Vec<Vec<(usize, f32)>>;

fn walk_links(g: &[u8]) -> Result<(usize, Walks), Value> {
    if u32_at(g, 0) != u32::from_le_bytes(*b"NAVG") {
        return Err(bad("life.graph names nav.graph@1 or @2 bytes"));
    }
    let v2 = u32_at(g, 4) >= 2;
    let tags = if v2 { 4 + 32 * u32_at(g, 72) as u64 } else { 0 };
    let (n, m) = (u32_at(g, 64) as u64, u32_at(g, 68) as u64);
    let links = 72 + tags + n * if v2 { 16 } else { 12 };
    let size = if v2 { 24 } else { 16 };
    if (g.len() as u64) < links + size * m {
        return Err(bad("life.graph ends before its nodes and links do"));
    }
    let (n, m, links, size) = (n as usize, m as usize, links as usize, size as usize);
    let mut next = vec![Vec::new(); n];
    for l in 0..m {
        let r = links + size * l;
        let kind = if v2 {
            g.get(r + 16).copied().unwrap_or(1)
        } else {
            0
        };
        let (a, b) = (u32_at(g, r) as usize, u32_at(g, r + 4) as usize);
        if kind == 0 && a < n && b < n {
            next[a].push((b, f32::from_le_bytes(u32_at(g, r + 8).to_le_bytes())));
        }
    }
    Ok((n, next))
}

fn reached(n: usize, next: &[Vec<(usize, f32)>], home: usize) -> Vec<bool> {
    let mut done = vec![false; n];
    if home >= n {
        return done;
    }
    let mut dist = vec![f64::INFINITY; n];
    dist[home] = 0.0;
    let mut heap = BinaryHeap::from([Reverse((0u64, home))]);
    let mut pops = 0;
    while let Some(Reverse((key, a))) = heap.pop() {
        if pops == POPS_A_CALL {
            break;
        }
        if done[a] {
            continue;
        }
        done[a] = true;
        pops += 1;
        let here = f64::from_bits(key);
        for &(b, cost) in &next[a] {
            let c = here + cost as f64;
            if !done[b] && c < dist[b] {
                dist[b] = c;
                heap.push(Reverse((c.to_bits(), b)));
            }
        }
    }
    done
}

pub(crate) fn reach(l: &Life) -> Result<Value, Value> {
    let t = table(&l.table)?;
    let (n, next) = walk_links(&l.graph)?;
    let units = u32_at(&l.units, 0) as usize;
    if units > 256 || l.units.len() < 8 + 144 * units {
        return Err(bad("life.units holds at most 256 units, each in the block"));
    }
    if units == 0 {
        return Ok(
            json!({"verdict": "BLOCKED", "fails": [], "why": "life.reach reads the units block, and it holds no unit"}),
        );
    }
    let mut fails = Vec::new();
    for u in 0..units {
        let home = u32_at(&l.units, 8 + 144 * u + 4) as usize;
        let seen = reached(n, &next, home);
        for need in 0..t.needs as u32 {
            let serving: Vec<usize> = (0..t.offers.len())
                .filter(|&o| t.offers[o].1.contains(&need))
                .collect();
            let reachable = serving.iter().any(|&o| {
                let node = t.offers[o].0 as usize;
                node < n && seen[node]
            });
            if !reachable {
                let offer = serving.first().map_or(-1, |&o| o as i64);
                fails.push(json!({"unit": u, "need": need, "offer": offer}));
            }
        }
    }
    Ok(json!({"verdict": if fails.is_empty() { "PASS" } else { "FAIL" }, "fails": fails}))
}

struct Seen {
    valid: bool,
    units: usize,
    needs: usize,
    rate: f64,
    temperament: Vec<u32>,
    needs_at: Vec<f64>,
    choice: Vec<i32>,
}

fn seen(memory: &[u8], state: usize) -> Seen {
    let units = (u32_at(memory, state + 8) as usize).min(256);
    let needs = (u32_at(memory, state + 12) as usize).min(16);
    let unit = |u: usize| state + S_HEAD + S_UNIT * u;
    let needs_at: Vec<f64> = (0..units)
        .flat_map(|u| (0..needs).map(move |n| (u, n)))
        .map(|(u, n)| f64_at(memory, unit(u) + F_NEEDS + 8 * n))
        .collect();
    Seen {
        valid: u32_at(memory, state) == u32::from_le_bytes(*b"LIFS")
            && units > 0
            && needs > 0
            && memory.len() >= unit(units)
            && needs_at.iter().all(|v| v.is_finite()),
        units,
        needs,
        rate: u32_at(memory, state + 20) as f64,
        temperament: (0..units)
            .map(|u| u32_at(memory, unit(u) + F_TEMPER))
            .collect(),
        needs_at,
        choice: (0..units)
            .map(|u| i32_at(memory, unit(u) + F_CHOICE))
            .collect(),
    }
}

struct Bound {
    below: f64,
    hours: f64,
    length: f64,
    span: i64,
    steps: i64,
    from: Vec<Option<i64>>,
    done: Vec<bool>,
    fails: Vec<Value>,
}

fn number(params: &Value, name: &str, or: f64) -> Result<f64, Value> {
    match params.get(name) {
        None => Ok(or),
        Some(v) => (v.as_f64())
            .filter(|x| x.is_finite())
            .ok_or_else(|| bad(&format!("life.bound.{name} is a number"))),
    }
}

impl Bound {
    fn new(params: &Value, length: f64) -> Result<Bound, Value> {
        let hours = number(params, "for", 1.0)?;
        if hours < 0.0 {
            return Err(bad("life.bound.for is 0 or more game hours"));
        }
        Ok(Bound {
            below: number(params, "below", 20.0)?,
            hours,
            length,
            span: 0,
            steps: 0,
            from: Vec::new(),
            done: Vec::new(),
            fails: Vec::new(),
        })
    }

    fn start(&mut self) {
        self.from.clear();
        self.done.clear();
    }

    fn see(&mut self, run: u64, k: i64, s: &Seen) {
        if self.from.len() != s.needs_at.len() {
            self.from = vec![None; s.needs_at.len()];
            self.done = vec![false; s.needs_at.len()];
        }
        let span = (self.hours * s.rate * self.length / 24.0).round() as i64;
        self.span = self.span.max(span);
        self.steps = self.steps.max(k + 1);
        for (i, v) in s.needs_at.iter().enumerate() {
            if *v < self.below {
                let start = *self.from[i].get_or_insert(k);
                if !self.done[i] && k - start == span {
                    self.done[i] = true;
                    self.fails.push(
                        json!({"run": run, "unit": i / s.needs, "need": i % s.needs, "step": k}),
                    );
                }
            } else {
                self.from[i] = None;
            }
        }
    }

    fn result(self, runs: u64) -> Value {
        if self.fails.is_empty() && self.steps <= self.span {
            return json!({"verdict": "BLOCKED", "fails": [], "runs": runs,
                "why": format!("life.bound's window is {} steps and its runs read {} steps", self.span, self.steps)});
        }
        json!({"verdict": if self.fails.is_empty() { "PASS" } else { "FAIL" }, "fails": self.fails, "runs": runs})
    }
}

struct Apart {
    offers: usize,
    temperaments: u32,
    held: Vec<f64>,
    temperament: Vec<u32>,
    total: f64,
}

impl Apart {
    fn new(t: &Table) -> Apart {
        Apart {
            offers: t.offers.len(),
            temperaments: t.temperaments as u32,
            held: Vec::new(),
            temperament: Vec::new(),
            total: 0.0,
        }
    }

    fn see(&mut self, s: &Seen) {
        if self.held.len() != s.units * self.offers {
            self.held = vec![0.0; s.units * self.offers];
            self.temperament = s.temperament.clone();
        }
        for (u, c) in s.choice.iter().enumerate() {
            if let Some(o) = usize::try_from(*c).ok().filter(|o| *o < self.offers) {
                self.held[u * self.offers + o] += 1.0;
            }
        }
        self.total += 1.0;
    }

    fn distance(&self, u: usize, m: u32) -> Option<f64> {
        let others: Vec<usize> = (0..self.temperament.len())
            .filter(|&v| v != u && self.temperament[v] == m)
            .collect();
        if others.is_empty() {
            return None;
        }
        let share = |v: usize, o: usize| self.held[v * self.offers + o] / self.total.max(1.0);
        Some(
            (0..self.offers)
                .map(|o| {
                    let mean =
                        others.iter().map(|&v| share(v, o)).sum::<f64>() / others.len() as f64;
                    (share(u, o) - mean).powi(2)
                })
                .sum::<f64>()
                .sqrt(),
        )
    }

    fn result(self, runs: u64) -> Value {
        let units = self.temperament.len();
        let mut fails = Vec::new();
        let mut alone = 0;
        for u in 0..units {
            let own = self.temperament[u];
            let own_d = self.distance(u, own);
            let nearest = (0..self.temperaments)
                .filter(|m| *m != own)
                .filter_map(|m| self.distance(u, m).map(|d| (d, m)))
                .fold(None, |best: Option<(f64, u32)>, (d, m)| match best {
                    Some((b, _)) if b <= d => best,
                    _ => Some((d, m)),
                });
            match (own_d, nearest) {
                (Some(o), Some((d, _))) if o < d => {}
                (Some(_), None) => alone += 1,
                (_, Some((_, m))) => fails.push(json!({"unit": u, "temperaments": [own, m]})),
                (None, None) => fails.push(json!({"unit": u, "temperaments": [own, own]})),
            }
        }
        let nearest_own = units - fails.len() - alone;
        let mut out = json!({"verdict": if fails.is_empty() { "PASS" } else { "FAIL" }, "fails": fails,
            "runs": runs, "units": units, "nearest_own": nearest_own});
        if out["fails"] == json!([]) && alone > 0 {
            out["verdict"] = json!("BLOCKED");
            out["why"] = json!(format!("life.apart sets each unit beside the other temperaments' units, and {alone} of {units} units had none to be set beside"));
        }
        out
    }
}

fn same_runs(a: &Value, b: &Value) -> bool {
    ["runs", "seed", "bot"].iter().all(|k| a.get(k) == b.get(k))
}

fn seeded(
    s: &Seeded,
    rules: &Value,
    item: &Item,
    l: &Life,
    state: usize,
    out: &mut Map<String, Value>,
) -> Result<(), Value> {
    let t = table(&l.table)?;
    let bound = rules.get("life.bound");
    let apart = rules.get("life.apart");
    let mut b = bound.map(|p| Bound::new(p, t.length)).transpose()?;
    let mut a = apart.map(|_| Apart::new(&t));
    let plays: Vec<(&Value, bool, bool)> = match (bound, apart) {
        (Some(p), Some(q)) if same_runs(p, q) => vec![(p, true, true)],
        _ => (bound.map(|p| (p, true, false)).into_iter())
            .chain(apart.map(|q| (q, false, true)))
            .collect(),
    };
    let (mut b_ran, mut a_ran): (Option<Ran>, Option<Ran>) = (None, None);
    let mut read = 0u64;
    let mut unread = false;
    for (p, to_b, to_a) in plays {
        let mut last = None;
        let ran = s.runs(item, p, &mut |run, k, world, at| {
            let seen = seen(world.lives[at].memory(), state);
            read += 1;
            unread |= !seen.valid;
            if let (true, Some(b)) = (to_b, b.as_mut()) {
                if last != Some(run) {
                    b.start();
                    last = Some(run);
                }
                b.see(run as u64, k, &seen);
            }
            if let (true, Some(a)) = (to_a, a.as_mut()) {
                a.see(&seen);
            }
        })?;
        match (to_b, to_a) {
            (true, true) => {
                a_ran = Some(Ran {
                    count: ran.count,
                    trap: ran.trap.clone(),
                });
                b_ran = Some(ran);
            }
            (true, false) => b_ran = Some(ran),
            _ => a_ran = Some(ran),
        }
    }
    let unread = unread || read == 0;
    let blocked = |rule: &str, runs: u32| json!({"verdict": "BLOCKED", "fails": [], "runs": runs, "why": format!("{rule} read no life.state@1 with units at life.state after a step of a run: {} steps, {runs} runs", s.steps.max(0))});
    if let (Some(b), Some(ran)) = (b, b_ran) {
        let v = if unread {
            blocked("life.bound", ran.count)
        } else {
            ran.unless_trapped(b.result(ran.count as u64))
        };
        out.insert("life.bound".into(), v);
    }
    if let (Some(a), Some(ran)) = (a, a_ran) {
        let v = if unread {
            blocked("life.apart", ran.count)
        } else {
            ran.unless_trapped(a.result(ran.count as u64))
        };
        out.insert("life.apart".into(), v);
    }
    Ok(())
}

pub(crate) fn judge(s: &Seeded, rules: &Value, out: &mut Map<String, Value>) -> Result<(), Value> {
    let asked: Vec<&str> = ["life.reach", "life.bound", "life.apart"]
        .into_iter()
        .filter(|r| rules.get(*r).is_some())
        .collect();
    if asked.is_empty() {
        return Ok(());
    }
    for item in &s.piece.items {
        let Some(l) = declared(s.piece_v, item)? else {
            continue;
        };
        let mut got = Map::new();
        if rules.get("life.reach").is_some() {
            got.insert("life.reach".into(), reach(&l)?);
        }
        if asked.iter().any(|r| *r != "life.reach") {
            match l.state {
                Some(at) => seeded(s, rules, item, &l, at, &mut got)?,
                None => {
                    for rule in asked.iter().filter(|r| **r != "life.reach") {
                        got.insert(rule.to_string(), json!({"verdict": "BLOCKED", "fails": [],
                            "why": format!("{rule} reads the item's life.state@1: life.state names its address")}));
                    }
                }
            }
        }
        let e = out
            .entry(item.id.clone())
            .or_insert_with(|| json!({"rules": {}}));
        if !e.get("rules").is_some_and(Value::is_object) {
            e["rules"] = json!({});
        }
        for (k, v) in got {
            e["rules"][k] = v;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(b: &mut Vec<u8>, at: usize, bytes: &[u8]) {
        if b.len() < at + bytes.len() {
            b.resize(at + bytes.len(), 0);
        }
        b[at..at + bytes.len()].copy_from_slice(bytes);
    }

    fn table_bytes(needs: u32, offers: u32, len: Option<usize>) -> Vec<u8> {
        let mut b = Vec::new();
        put(&mut b, 0, b"LIFT");
        put(&mut b, 4, &1u32.to_le_bytes());
        put(&mut b, 8, &24f64.to_le_bytes());
        put(&mut b, 40, &needs.to_le_bytes());
        put(&mut b, 44, &1u32.to_le_bytes());
        put(&mut b, 48, &offers.to_le_bytes());
        put(&mut b, 64 + 24 * needs as usize + 136, &24f64.to_le_bytes());
        let at = 64 + 24 * needs as usize + 144;
        b.resize(len.unwrap_or(at + 80 * offers as usize), 0);
        for o in 0..offers as usize {
            let r = at + 80 * o;
            if r + 32 <= b.len() {
                put(&mut b, r + 4, &1u32.to_le_bytes());
                put(&mut b, r + 8, &1u32.to_le_bytes());
            }
        }
        b
    }

    fn graph_bytes(n: u32, links: &[(u32, u32)], len: Option<usize>) -> Vec<u8> {
        let mut b = Vec::new();
        put(&mut b, 0, b"NAVG");
        put(&mut b, 4, &1u32.to_le_bytes());
        put(&mut b, 64, &n.to_le_bytes());
        put(&mut b, 68, &(links.len() as u32).to_le_bytes());
        let at = 72 + 12 * n as usize;
        b.resize(at, 0);
        for (i, (a, c)) in links.iter().enumerate() {
            put(&mut b, at + 16 * i, &a.to_le_bytes());
            put(&mut b, at + 16 * i + 4, &c.to_le_bytes());
            put(&mut b, at + 16 * i + 8, &1f32.to_le_bytes());
        }
        if let Some(l) = len {
            b.resize(l, 0);
        }
        b
    }

    fn units_bytes(count: u32, records: usize) -> Vec<u8> {
        let mut b = count.to_le_bytes().to_vec();
        b.resize(8 + 144 * records, 0);
        b
    }

    fn life(table: Vec<u8>, graph: Vec<u8>, units: Vec<u8>) -> Life {
        Life {
            table,
            graph,
            units,
            state: None,
        }
    }

    #[test]
    fn reach_passes_a_whole_level_whose_home_reaches_the_offer() {
        let l = life(
            table_bytes(1, 1, None),
            graph_bytes(1, &[], None),
            units_bytes(1, 1),
        );
        assert_eq!(reach(&l).unwrap()["verdict"], "PASS");
    }

    #[test]
    fn reach_refuses_a_table_with_no_needs() {
        let l = life(
            table_bytes(0, 1, None),
            graph_bytes(1, &[], None),
            units_bytes(1, 1),
        );
        assert!(reach(&l).is_err(), "{:?}", reach(&l));
    }

    #[test]
    fn reach_refuses_a_table_shorter_than_its_offers_or_past_the_layout_caps() {
        for t in [
            table_bytes(1, 2, Some(64 + 24 + 144 + 80)),
            table_bytes(1, 1025, None),
            table_bytes(17, 1, None),
        ] {
            let l = life(t, graph_bytes(1, &[], None), units_bytes(1, 1));
            assert!(reach(&l).is_err(), "{:?}", reach(&l));
        }
    }

    #[test]
    fn reach_refuses_a_units_block_shorter_than_its_count_or_over_256() {
        for u in [units_bytes(2, 1), units_bytes(257, 257)] {
            let l = life(table_bytes(1, 1, None), graph_bytes(1, &[], None), u);
            assert!(reach(&l).is_err(), "{:?}", reach(&l));
        }
    }

    #[test]
    fn reach_refuses_a_graph_shorter_than_its_nodes_or_links() {
        for g in [
            graph_bytes(100, &[], Some(72)),
            graph_bytes(1, &[(0, 0), (0, 0)], Some(72 + 12 + 16)),
        ] {
            let l = life(table_bytes(1, 1, None), g, units_bytes(1, 1));
            assert!(reach(&l).is_err(), "{:?}", reach(&l));
        }
    }

    #[test]
    fn apart_is_refused_a_table_with_no_offers() {
        assert!(table(&table_bytes(1, 0, None)).is_err());
    }

    fn state_bytes(units: u32, len: usize, need: f64) -> Vec<u8> {
        let mut m = Vec::new();
        put(&mut m, 0, b"LIFS");
        put(&mut m, 8, &units.to_le_bytes());
        put(&mut m, 12, &1u32.to_le_bytes());
        put(&mut m, 20, &60u32.to_le_bytes());
        for u in 0..units as usize {
            put(&mut m, S_HEAD + S_UNIT * u + F_NEEDS, &need.to_le_bytes());
        }
        m.resize(len, 0);
        m
    }

    #[test]
    fn a_state_is_read_only_when_every_unit_is_in_memory_and_every_need_a_number() {
        assert!(seen(&state_bytes(2, S_HEAD + 2 * S_UNIT, 50.0), 0).valid);
        assert!(!seen(&state_bytes(2, S_HEAD + S_UNIT, 50.0), 0).valid);
        assert!(!seen(&state_bytes(2, S_HEAD + 2 * S_UNIT, f64::NAN), 0).valid);
    }

    #[test]
    fn bound_blocks_runs_shorter_than_its_window() {
        let s = seen(&state_bytes(1, S_HEAD + S_UNIT, 5.0), 0);
        let mut b = Bound::new(&json!({"below": 20, "for": 1}), 24.0).unwrap();
        b.start();
        for k in 0..10 {
            b.see(0, k, &s);
        }
        assert_eq!(b.result(1)["verdict"], "BLOCKED");
        let mut b = Bound::new(&json!({"below": 20, "for": 1}), 24.0).unwrap();
        b.start();
        for k in 0..61 {
            b.see(0, k, &s);
        }
        assert_eq!(b.result(1)["verdict"], "FAIL");
    }
}
