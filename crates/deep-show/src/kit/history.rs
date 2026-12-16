use std::collections::{BTreeMap, BTreeSet};
use std::panic::{catch_unwind, AssertUnwindSafe};

use deep_canvas::schedule::{Canonical, Hasher, Run, Scheduler, Session, Val};
use deep_canvas_scene3d::build::Built;
use deep_canvas_scene3d::geom::Mesh;
use serde_json::{json, Map, Value};

use super::engine::{self, ALPHA, BRAVO};
use super::fuzz::Bench;
use super::instance::{self, Evaluated, How, Painter};
use super::{derive, failure, Case, Ctx, PartRun, Rng, Verdict};
use crate::hub::{Hub, Planted};

pub const DEPTH: usize = 3;
pub const WRONG_AT_STEP_TWO: &str = "frame_wrong_healed_next_step";
pub const STOPS_SHORT: &str = "sequences_stop_short";
pub const SHARED_WRITTEN_IN_PLACE: &str = "shared_mesh_written_in_place";
pub const PLANTED: [&str; 3] = [WRONG_AT_STEP_TWO, STOPS_SHORT, SHARED_WRITTEN_IN_PLACE];
const FRAME: i64 = 705_600_000 / 60;
const PART: &str = "clean_rebuild";
const VIEWS: [usize; 5] = [1, 2, 3, 4, 5];

#[derive(Clone, Debug)]
enum Step {
    Patch(String, Value),
    Time(i64),
    View(usize, Value),
}

impl Step {
    fn read(v: &Value) -> Option<Step> {
        if let Some(p) = v.get("patch") {
            let writer = v["writer"].as_str().unwrap_or(ALPHA).to_string();
            return Some(Step::Patch(writer, p.clone()));
        }
        if let Some(t) = v.get("t").and_then(Value::as_i64) {
            return Some(Step::Time(t));
        }
        let k = v.get("view").and_then(Value::as_u64)? as usize;
        (k < 6).then(|| Step::View(k, v.get("value").cloned().unwrap_or(Value::Null)))
    }

    fn json(&self) -> Value {
        match self {
            Step::Patch(writer, patch) => json!({"writer": writer, "patch": patch}),
            Step::Time(t) => json!({"t": t}),
            Step::View(k, v) => json!({"view": k, "value": v}),
        }
    }
}

fn other_view(k: usize, v: &Value, doc: &Value) -> Value {
    let home = instance::view(doc);
    match k {
        2 => json!(if v.as_f64() == Some(1.0) { 2 } else { 1 }),
        3 if v.is_null() => json!("someone"),
        3 => Value::Null,
        4 => json!(if v.as_str() == Some("de") { "en" } else { "de" }),
        5 => json!(!v.as_bool().unwrap_or(false)),
        _ if *v != home[k] => home[k].clone(),
        _ => match v
            .as_array()
            .map(|a| a.iter().map(Value::as_f64).collect::<Vec<_>>())
        {
            Some(wh) if wh.len() == 2 && wh.iter().all(Option::is_some) => {
                let half = |x: Option<f64>| (x.unwrap_or(2.0) / 2.0).round().max(1.0);
                json!([half(wh[0]), half(wh[1])])
            }
            _ => json!([160, 100]),
        },
    }
}

struct Drawn {
    t: i64,
    view: [Value; 6],
    patches: usize,
    readers: Vec<&'static str>,
    pending: Vec<(String, Value, Vec<&'static str>)>,
}

fn draw(b: &Bench<'_>, doc: &Value, at: &mut Drawn, seed: u64, j: usize, rng: &mut Rng) -> Step {
    if j == 1 && b.module == "scene3d" {
        at.pending = super::readers::patches(doc);
    }
    if j % 2 == 1 && !at.pending.is_empty() {
        let (writer, patch, which) = at.pending.remove(0);
        at.readers.extend(which);
        return Step::Patch(writer, patch);
    }
    match rng.below(4) {
        0 if rng.chance(50) => Step::Time(at.t + FRAME),
        0 => Step::Time(rng.below(121) as i64 * FRAME),
        1 => {
            let k = VIEWS[rng.below(VIEWS.len())];
            Step::View(k, other_view(k, &at.view[k], doc))
        }
        _ => {
            let (writer, layer) = match at.patches % 2 {
                0 => (ALPHA, "alpha-main"),
                _ => (BRAVO, "bravo-main"),
            };
            let mut r = Rng::new(derive(seed, "patch", j as u64));
            let (p, _, _) =
                engine::draw_patch(&b.registry, doc, layer, &b.kinds, &mut r, seed ^ j as u64);
            Step::Patch(writer.to_string(), p)
        }
    }
}

struct Shadow<'s> {
    s: Scheduler<'s>,
    session: Session,
}

impl<'s> Shadow<'s> {
    fn of(b: &Bench<'s>, doc: &Value, readings: &BTreeMap<String, Value>) -> Shadow<'s> {
        let mut s = Scheduler::new(b.sealed, How::default().options());
        let session = instance::session(&mut s, doc, &b.look, readings);
        Shadow { s, session }
    }

    fn at(&mut self, t: i64, view: &[Value; 6]) -> Session {
        self.session.clean(&mut self.s, t, view, None)
    }
}

pub struct Mismatch {
    what: &'static str,
    place: String,
    item: Option<String>,
    field: Option<String>,
    shared: Vec<String>,
}

fn mesh_field(a: &Mesh, b: &Mesh) -> &'static str {
    if a.positions != b.positions {
        "positions"
    } else if a.indices != b.indices {
        "indices"
    } else if a.uv0 != b.uv0 {
        "uv0"
    } else if a.normals != b.normals {
        "normals"
    } else if a.uv1 != b.uv1 {
        "uv1"
    } else {
        "mesh"
    }
}

fn field_of(got: &[Val], want: &[Val]) -> Option<String> {
    for (g, w) in got.iter().zip(want) {
        if let (Some(g), Some(w)) = (g.as_typed::<Built>(), w.as_typed::<Built>()) {
            for (a, b) in [(&g.mesh, &w.mesh), (&g.built, &w.built)] {
                match (a, b) {
                    (Some(a), Some(b)) if a != b => return Some(mesh_field(a, b).to_string()),
                    (Some(_), None) | (None, Some(_)) => return Some("mesh".to_string()),
                    _ => {}
                }
            }
        }
        if let (Some(g), Some(w)) = (
            g.as_typed::<deep_canvas_marks::modules::Drawing>(),
            w.as_typed::<deep_canvas_marks::modules::Drawing>(),
        ) {
            return deep_canvas_marks::in_place::differing_item(&g, &w)
                .map(|id| format!("item:{id}"));
        }
    }
    None
}

fn shared_with(got: &Evaluated, place: &str) -> Vec<String> {
    let Some(n) = got.nodes.get(place) else {
        return Vec::new();
    };
    got.nodes
        .values()
        .filter(|o| o.place() != place && o.operator == n.operator && o.result == n.result)
        .filter_map(|o| o.item.clone())
        .collect()
}

fn compare(
    got: &Evaluated,
    want: &Evaluated,
    cache: &BTreeMap<String, String>,
    carried: &BTreeSet<String>,
    compared: &mut [u64; 5],
) -> Option<Mismatch> {
    compared[4] += 1;
    let mut problem: Option<(&'static str, String)> = None;
    for (place, w) in want
        .nodes
        .iter()
        .filter(|(_, w)| !carried.contains(&w.operator))
    {
        compared[0] += 1;
        compared[2] += 1;
        match got.nodes.get(place) {
            Some(g) if g.key != w.key => {
                problem.get_or_insert(("key", place.clone()));
            }
            Some(g) if g.result != w.result => {
                problem.get_or_insert(("array", place.clone()));
            }
            Some(_) => {}
            None => {
                problem.get_or_insert(("array", place.clone()));
            }
        }
        if problem.is_some() {
            break;
        }
    }
    if problem.is_none() {
        if let Some((extra, _)) = got
            .nodes
            .iter()
            .find(|(p, g)| !want.nodes.contains_key(*p) && !carried.contains(&g.operator))
        {
            problem = Some(("array", extra.clone()));
        }
    }
    if problem.is_none() {
        for (place, g) in got
            .nodes
            .iter()
            .filter(|(_, g)| !carried.contains(&g.operator))
        {
            if let (Some(cached), Some(w)) = (cache.get(&g.key), want.nodes.get(place)) {
                compared[1] += 1;
                if *cached != w.result {
                    problem = Some(("cache", place.clone()));
                    break;
                }
            }
        }
    }
    let (what, place) = problem?;
    let item = got
        .nodes
        .get(&place)
        .or_else(|| want.nodes.get(&place))
        .and_then(|n| n.item.clone());
    let field = match (got.values.get(&place), want.values.get(&place)) {
        (Some(g), Some(w)) => field_of(g, w),
        _ => None,
    };
    let (item, field) = match field.as_deref().and_then(|f| f.strip_prefix("item:")) {
        Some(id) => (Some(id.to_string()), None),
        None => (item, field),
    };
    let shared = if field.is_some() {
        shared_with(got, &place)
    } else {
        Vec::new()
    };
    Some(Mismatch {
        what,
        place,
        item,
        field,
        shared,
    })
}

fn reuse(got: &Evaluated, into: &mut BTreeMap<String, [u64; 3]>) {
    for (place, (run, check)) in &got.runs {
        if *check {
            continue;
        }
        let Some(n) = got.nodes.get(place) else {
            continue;
        };
        let k = match run {
            Run::Ran => 0,
            Run::Hit => 1,
            Run::Kept => 2,
        };
        into.entry(n.module.clone()).or_default()[k] += 1;
    }
}

fn reused_nodes(counts: &BTreeMap<String, [u64; 3]>) -> u64 {
    counts.values().map(|[_, hit, kept]| hit + kept).sum()
}

fn reuse_json(counts: &BTreeMap<String, [u64; 3]>) -> Value {
    let modules = counts
        .iter()
        .map(|(m, [ran, hit, kept])| (m.clone(), json!({"ran": ran, "reused": hit + kept})))
        .collect::<Map<_, _>>();
    json!({"nodes": reused_nodes(counts), "modules": modules})
}

fn content_key(mesh: &Mesh) -> String {
    let mut h = Hasher::new("scene3d.mesh");
    h.bytes(&mesh.canonical_bytes());
    h.finish().hex()
}

type Shared = std::sync::Arc<Built>;

fn mesh_of(b: &Built) -> Option<&Mesh> {
    b.mesh.as_ref().or(b.built.as_ref())
}

fn meshes_of(e: &Evaluated) -> BTreeMap<String, (Shared, Run)> {
    let mut out = BTreeMap::new();
    for (place, vals) in &e.values {
        let (Some(n), Some((run, _))) = (e.nodes.get(place), e.runs.get(place)) else {
            continue;
        };
        let Some(item) = &n.item else {
            continue;
        };
        for b in vals.iter().filter_map(Val::as_typed::<Built>) {
            if mesh_of(&b).is_some() {
                out.insert(item.clone(), (b, *run));
            }
        }
    }
    out
}

#[derive(Default)]
struct Meshes {
    slots: BTreeMap<String, Shared>,
    of_item: BTreeMap<String, String>,
}

impl Meshes {
    fn frame(
        &mut self,
        live: &BTreeMap<String, (Shared, Run)>,
        in_place: bool,
        step: usize,
    ) -> Value {
        let (mut built, mut reused) = (Vec::new(), Vec::new());
        for (item, (shared, run)) in live {
            match run {
                Run::Ran => built.push(item),
                Run::Hit | Run::Kept => reused.push(item),
            }
            if *run == Run::Kept && self.of_item.contains_key(item) {
                continue;
            }
            let Some(key) = mesh_of(shared).map(content_key) else {
                continue;
            };
            match self.of_item.get(item) {
                Some(old) if in_place && *old != key => {
                    self.slots.insert(old.clone(), shared.clone());
                }
                _ => {
                    self.slots
                        .entry(key.clone())
                        .or_insert_with(|| shared.clone());
                    self.of_item.insert(item.clone(), key);
                }
            }
        }
        self.of_item.retain(|id, _| live.contains_key(id));
        json!({"step": step, "built": built, "reused": reused, "meshes": self.of_item})
    }

    fn compare(&self, want: &Evaluated) -> Option<Mismatch> {
        for (item, (built, _)) in meshes_of(want) {
            let Some(mesh) = mesh_of(&built) else {
                continue;
            };
            let key = self.of_item.get(&item);
            let served = key.and_then(|k| self.slots.get(k)).and_then(|b| mesh_of(b));
            if served == Some(mesh) {
                continue;
            }
            let shared = self
                .of_item
                .iter()
                .filter(|(id, k)| **id != item && Some(*k) == key)
                .map(|(id, _)| id.clone())
                .collect();
            return Some(Mismatch {
                what: "mesh",
                place: format!("mesh:{item}"),
                field: Some(served.map_or("mesh", |s| mesh_field(s, mesh)).to_string()),
                item: Some(item),
                shared,
            });
        }
        None
    }
}

fn twin_of(nodes: &Evaluated) -> Evaluated {
    let mut twin = nodes.clone();
    if let Some(n) = twin.nodes.values_mut().next() {
        n.result = format!("twin:{}", n.result);
    }
    twin
}

struct Played {
    compared: [u64; 5],
    problem: Option<(usize, i64, Mismatch)>,
    twin_failed: bool,
    reused: BTreeMap<String, [u64; 3]>,
    steps: usize,
    readers: Vec<&'static str>,
    frames: Vec<Value>,
}

struct SeqResult {
    case: Case,
    failure: Option<Value>,
    compared: [u64; 5],
    reused: BTreeMap<String, [u64; 3]>,
    corpus: Option<String>,
}

struct Seq<'a> {
    seed: u64,
    base: usize,
    given: Option<&'a Value>,
    planted: Option<&'a str>,
}

fn sequence(b: &Bench<'_>, painter: &mut Painter, q: Seq<'_>) -> SeqResult {
    let Seq {
        seed,
        base,
        given,
        planted,
    } = q;
    let mut rng = Rng::new(seed);
    let no_readings = BTreeMap::new();
    let (base, readings) = match given {
        Some(file) => (&file["document"], &no_readings),
        None => {
            let (doc, readings) = &b.docs[base % b.docs.len()];
            (doc, readings)
        }
    };
    let engine = b.engine();
    let mut taken: Vec<Value> = Vec::new();
    let mut case = Case::new(format!("seq:{seed}"), Verdict::Pass).with("seed", json!(seed));
    let planned: Option<Vec<Step>> = given.map(|file| {
        file["patches"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Step::read)
            .collect()
    });
    let depth = match (&planned, planted) {
        (Some(list), _) => list.len(),
        (None, Some(STOPS_SHORT)) => DEPTH / 2,
        (None, _) => DEPTH,
    };
    let in_place = planted == Some(SHARED_WRITTEN_IN_PLACE);
    let outcome = catch_unwind(AssertUnwindSafe(|| -> Result<Played, String> {
        let mut doc = base.clone();
        let mut prev = engine.full(&doc);
        let mut live_s = Scheduler::new(b.sealed, b.live.options());
        let mut live = instance::session(&mut live_s, &doc, &b.look, readings);
        let mut shadow = Shadow::of(b, &doc, readings);
        let mut at = Drawn {
            t: 0,
            view: instance::view(&doc),
            patches: 0,
            readers: Vec::new(),
            pending: Vec::new(),
        };
        let mut verified: BTreeSet<String> = BTreeSet::new();
        let mut played = Played {
            compared: [0; 5],
            problem: None,
            twin_failed: false,
            reused: BTreeMap::new(),
            steps: 0,
            readers: Vec::new(),
            frames: Vec::new(),
        };
        let mut meshes = Meshes::default();
        let mut want = Evaluated::default();
        let mut got = Evaluated::default();
        let mut scratch: Option<Session> = None;
        for j in 0..=depth {
            if j > 0 {
                let step = match &planned {
                    Some(list) => list[j - 1].clone(),
                    None => draw(b, &doc, &mut at, seed, j, &mut rng),
                };
                taken.push(step.json());
                match step {
                    Step::Patch(writer, patch) => {
                        at.patches += 1;
                        let out = engine.patch(&doc, &prev, &writer, &patch, None, false);
                        if out.applied {
                            prev = out.after;
                            doc = out.doc.into_owned();
                            live.load(&mut live_s, &doc);
                            shadow = Shadow::of(b, &doc, readings);
                        }
                    }
                    Step::Time(t) => at.t = t,
                    Step::View(k, v) => at.view[k] = v,
                }
            }
            live.frame(&mut live_s, at.t, &at.view);
            if live.frozen().is_some()
                || live
                    .report
                    .issues
                    .iter()
                    .any(|i| i.code == "operator_panic")
            {
                return Err("operator_panic".to_string());
            }
            got = Evaluated::of_session(&live, &live_s);
            if j == 2 && planted == Some(WRONG_AT_STEP_TWO) {
                if let Some(n) = got
                    .nodes
                    .values_mut()
                    .find(|n| !b.carried.contains(&n.operator))
                {
                    n.result = format!("wrong:{}", n.result);
                }
            }
            let clean = shadow.at(at.t, &at.view);
            want = Evaluated::of_session(&clean, &shadow.s);
            scratch = Some(clean);
            if want.panicked || got.panicked {
                return Err("operator_panic".to_string());
            }
            played.steps = j;
            if j > 0 {
                reuse(&got, &mut played.reused);
            }
            let fresh: BTreeSet<String> = got
                .nodes
                .values()
                .filter(|n| !b.carried.contains(&n.operator) && !verified.contains(&n.key))
                .map(|n| n.key.clone())
                .collect();
            let cache = live_s.cache_results(&fresh);
            let frame = meshes.frame(&meshes_of(&got), in_place, j);
            if given.is_some() {
                played.frames.push(frame);
            }
            let problem = compare(&got, &want, &cache, &b.carried, &mut played.compared)
                .or_else(|| meshes.compare(&want));
            if let Some(m) = problem {
                played.problem = Some((j, at.t, m));
                break;
            }
            verified.extend(cache.into_keys());
        }
        if played.problem.is_none() {
            let size = instance::fit(&doc, 96.0);
            let a = painter.pixels(&live_s, &live, size);
            let c = scratch.as_ref().map(|s| painter.pixels(&shadow.s, s, size));
            played.compared[3] += 1;
            if c.is_some_and(|c| c != a) {
                let m = Mismatch {
                    what: "snapshot",
                    place: format!("t={}", at.t),
                    item: None,
                    field: None,
                    shared: Vec::new(),
                };
                played.problem = Some((played.steps, at.t, m));
            }
        }
        played.twin_failed =
            instance::first_difference(&got, &twin_of(&want), &|_| false).is_some();
        played.readers = at.readers;
        Ok(played)
    }));
    let corpus = |steps: &[Value]| -> Option<String> {
        if given.is_some() {
            return None;
        }
        let dir = b.evidence.join("corpus");
        std::fs::create_dir_all(&dir).ok()?;
        let path = dir.join(format!("{}-{PART}-{seed}.json", b.module));
        let file = json!({"module": b.module, "part": PART, "seed": seed,
                          "document": base, "patches": steps});
        std::fs::write(&path, serde_json::to_vec_pretty(&file).ok()?).ok()?;
        Some(path.to_string_lossy().into_owned())
    };
    match outcome {
        Ok(Ok(played)) => {
            case.set("steps", json!(played.steps));
            case.set("reused", reuse_json(&played.reused));
            if given.is_some() {
                case.set("frames", json!(played.frames));
            }
            if !played.readers.is_empty() {
                case.set("readers", json!(played.readers));
            }
            case.set(
                "twin",
                json!({"verdict": if played.twin_failed { "FAIL" } else { "PASS" }}),
            );
            let mut failure_out = None;
            if let Some((step, t, m)) = played.problem {
                let mut fields = json!({"what": m.what, "name": m.place, "seed": seed,
                                        "step": step, "t": t});
                if let Some(item) = m.item {
                    fields["item"] = json!(item);
                }
                if let Some(field) = m.field {
                    fields["field"] = json!(field);
                }
                if !m.shared.is_empty() {
                    fields["shared"] = json!(m.shared);
                }
                let f = failure("mismatch", &b.module, PART, fields);
                case.fail(Verdict::Fail, f.clone());
                failure_out = Some(f);
            } else if !played.twin_failed {
                let f = failure("twin_passed", &b.module, PART, json!({"case": case.name()}));
                case.fail(Verdict::Invalid, f.clone());
                failure_out = Some(f);
            }
            SeqResult {
                case,
                failure: failure_out,
                compared: played.compared,
                reused: played.reused,
                corpus: None,
            }
        }
        Ok(Err(_)) | Err(_) => {
            let file = corpus(&taken);
            let f = failure(
                "crash",
                &b.module,
                PART,
                json!({"seed": seed, "corpus": file.clone().unwrap_or_default()}),
            );
            case.fail(Verdict::Fail, f.clone());
            SeqResult {
                case,
                failure: Some(f),
                compared: [0; 5],
                reused: BTreeMap::new(),
                corpus: file,
            }
        }
    }
}

pub fn clean_rebuild(hub: &mut Hub<'_>, ctx: &mut Ctx<'_>) -> Option<PartRun> {
    let b = Bench::of(hub, ctx);
    let replay: Option<Value> = ctx
        .call
        .replay
        .as_ref()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .filter(|f: &Value| f["module"] == ctx.module && f["part"] == PART);
    let declared = if replay.is_some() {
        1
    } else {
        u64::from(ctx.call.sequences)
    };
    let mut to_run = declared as usize;
    if hub.planted(Planted::PartRunsHalf) {
        to_run /= 2;
    }
    let name = format!("{}/{PART}", ctx.module);
    let seed = ctx.call.seed;
    let planted = hub.scenario.module_planted.clone();
    let planted = planted.as_deref().filter(|p| PLANTED.contains(p));
    let results: Vec<SeqResult> = match &replay {
        Some(file) => {
            let mut painter = Painter::new(b.evidence.clone(), b.ground);
            let q = Seq {
                seed: file["seed"].as_u64().unwrap_or(0),
                base: 0,
                given: Some(file),
                planted,
            };
            vec![sequence(&b, &mut painter, q)]
        }
        None => instance::spread(
            to_run,
            || Painter::new(b.evidence.clone(), b.ground),
            |painter, i| {
                let q = Seq {
                    seed: derive(seed, &name, i as u64),
                    base: i,
                    given: None,
                    planted,
                };
                sequence(&b, painter, q)
            },
        ),
    };
    let mut run = PartRun::new(declared);
    let mut compared = [0u64; 5];
    let mut reused: BTreeMap<String, [u64; 3]> = BTreeMap::new();
    for r in results {
        for (sum, n) in compared.iter_mut().zip(r.compared) {
            *sum += n;
        }
        for (m, counts) in r.reused {
            for (sum, n) in reused.entry(m).or_default().iter_mut().zip(counts) {
                *sum += n;
            }
        }
        if let Some(f) = r.failure {
            run.failures.push(f);
        }
        if let Some(c) = r.corpus {
            ctx.corpus.push(c);
        }
        run.cases.push(r.case);
    }
    if replay.is_none() && reused_nodes(&reused) == 0 {
        run.failures.push(failure(
            "nothing_reused",
            ctx.module,
            PART,
            json!({"sequences": run.cases.len(), "reused": 0}),
        ));
    }
    run.extra.insert(
        "stats".into(),
        json!({"compared": {"arrays": compared[0], "caches": compared[1], "keys": compared[2],
                            "snapshots": compared[3], "frames": compared[4]},
               "depth": DEPTH, "reused": reuse_json(&reused)}),
    );
    Some(run)
}
