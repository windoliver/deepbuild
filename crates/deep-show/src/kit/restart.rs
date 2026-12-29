use std::collections::BTreeSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use deep_canvas::canon::{hex, sha256_hex};
use deep_canvas::registry::{kept_mark, kept_marks};
use serde_json::{json, Value};

use super::{derive, failure, Case, Ctx, KitCall, PartRun, Rng, Verdict};
use crate::hub::Hub;

pub const PART: &str = "restart";
const FIXTURE: &str = "restart.bake_and_pages";
const STEPS: u64 = 120;
const MAX_PAGES: u32 = 16;
const PLANTS: [&str; 2] = ["other_build", "short"];

type Clean = Vec<(String, String, Vec<u8>)>;

fn kind_of(module: &str) -> Option<&'static str> {
    match module {
        "physics" => Some("physics.bake"),
        "logic" => Some("logic.pages"),
        _ => None,
    }
}

fn digest_of(module: &str) -> String {
    match module {
        "physics" => deep_physics_rapier::runner::source_digest(),
        _ => deep_logic::pages::source_digest(),
    }
}

fn fixture() -> Value {
    let ground = json!({"friction": 0.5, "restitution": 0.2, "density": 1000});
    let leather = json!({"friction": 0.5, "restitution": 0.4, "density": 80});
    let floor = json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "ground"}],
                       "pose": {"pos": [0, -0.1, 0]}});
    let ball = json!({"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "leather"}],
                      "pose": {"pos": [0.0, 0.11, 0.0]}, "sleep": false, "mass": 0.43,
                      "velocity": {"linear": [6, 3, 0.4]}});
    let lab = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
                     "gravity": [0, -9.81, 0], "mode": "dynamic",
                     "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
                     "contact_materials": {"ground": ground, "leather": leather},
                     "shapes": {"floor": {"kind": "box", "half": [30, 0.1, 30]}, "ball": {"kind": "sphere", "radius": 0.11}},
                     "bodies": {"floor": floor, "ball": ball}, "checkpoint": {"every": 60},
                     "outputs": {"ball": {"from": "ball", "read": "position"}}});
    let pages = json!({"max": MAX_PAGES, "slots": 1, "init": {"asset": "pager_pages"}});
    json!({"worlds": {"lab": lab},
           "items": {"pager": {"kind": "logic@1", "params": {"pages": pages}}},
           "assets": {"pager_pages": [[0, 1], [3, 7], [9, 2]]}})
}

fn patched(seed: u64, k: u64) -> (Value, usize) {
    let mut rng = Rng::new(derive(seed, FIXTURE, k));
    let mut doc = fixture();
    let patches = 1 + rng.below(3);
    for _ in 0..patches {
        let ball = &mut doc["worlds"]["lab"]["bodies"]["ball"];
        match rng.below(3) {
            0 => ball["velocity"]["linear"][0] = json!(4 + rng.below(5)),
            1 => ball["pose"]["pos"][2] = json!(rng.below(4) as f64 * 0.25),
            _ => {
                let pages = &mut doc["assets"]["pager_pages"];
                let at = rng.below(3);
                pages[at][1] = json!(rng.below(256));
            }
        }
    }
    (doc, patches)
}

fn pages_asset(spec: &Value) -> Vec<u8> {
    let pages: Vec<(u32, u8)> = (spec.as_array().into_iter().flatten())
        .filter_map(|p| Some((p[0].as_u64()? as u32, p[1].as_u64()? as u8)))
        .collect();
    let mut out = b"PAGS".to_vec();
    out.extend(1u32.to_le_bytes());
    out.extend((pages.len() as u32).to_le_bytes());
    for (number, fill) in pages {
        out.extend(number.to_le_bytes());
        out.extend(std::iter::repeat_n(fill, deep_logic::pages::SIZE));
    }
    out
}

struct Kept {
    key: String,
    path: String,
    read: bool,
}

fn physics(hub: &Hub<'_>, doc: &Value, store: &Path) -> Result<Vec<Kept>, Value> {
    let call = json!({"call": "bake", "world": doc["worlds"]["lab"], "track": [], "steps": STEPS, "store": store});
    let runner = crate::physics::runner(hub.physics_planted());
    let reply = runner.answer(&call).unwrap_or(Value::Null);
    let Some(key) = reply["key"].as_str().filter(|_| reply["ok"] == true) else {
        return Err(json!({"code": "bake_refused", "reply": reply}));
    };
    let read = reply["reused"] == true;
    Ok(vec![Kept {
        key: key.to_string(),
        path: format!("{key}.json"),
        read,
    }])
}

fn logic(doc: &Value, store: &Path) -> Result<Vec<Kept>, Value> {
    let bytes = pages_asset(&doc["assets"]["pager_pages"]);
    let paged = deep_logic::pages::init_pages("pager_pages", &bytes, MAX_PAGES)
        .map_err(|(what, why)| json!({"code": "pages_refused", "what": what, "why": why}))?;
    let pages = store.join("pages");
    let mut out: Vec<Kept> = Vec::new();
    for (hash, page) in paged.values() {
        let key = hex(hash);
        if out.iter().any(|k| k.key == key) {
            continue;
        }
        let read = deep_logic::pages::kept(&pages, &key).is_some();
        if !read {
            deep_logic::pages::keep(&pages, &key, page)
                .map_err(|e| json!({"code": "store", "what": e.to_string()}))?;
        }
        out.push(Kept {
            path: format!("pages/{key}.page"),
            key,
            read,
        });
    }
    Ok(out)
}

pub fn store_of(hub: &Hub<'_>, call: &KitCall) -> PathBuf {
    (call.store.clone()).unwrap_or_else(|| hub.scenario.evidence.join("cache"))
}

fn listed(dir: &Path, at: &str) -> Vec<String> {
    let names = std::fs::read_dir(dir).into_iter().flatten().flatten();
    names
        .filter_map(|f| Some(format!("{at}{}", f.file_name().into_string().ok()?)))
        .collect()
}

fn files(store: &Path) -> BTreeSet<String> {
    let mut out: BTreeSet<String> = listed(store, "").into_iter().collect();
    out.extend(listed(&store.join("pages"), "pages/"));
    out
}

fn planted_at(
    store: &Path,
    (key, path): (&str, &str),
    bytes: &[u8],
    mark: &str,
) -> std::io::Result<()> {
    let file = store.join(path);
    let dir = file.parent().unwrap_or(store);
    std::fs::create_dir_all(dir)?;
    for f in std::fs::read_dir(dir)?.flatten() {
        if f.file_name()
            .to_string_lossy()
            .starts_with(&kept_marks(key))
        {
            std::fs::remove_file(f.path())?;
        }
    }
    std::fs::write(&file, bytes)?;
    std::fs::File::create(dir.join(mark)).map(drop)
}

pub fn side(hub: &Hub<'_>, kept: &Value, store: &Path) -> Value {
    let doc = &kept["document"];
    let before = files(store);
    let made = match kept["module"].as_str() {
        Some("physics") => physics(hub, doc, store),
        Some("logic") => logic(doc, store),
        _ => Err(json!({"code": "no_module", "module": kept["module"]})),
    };
    let pid = std::process::id();
    let entries = match made {
        Ok(entries) => entries,
        Err(refused) => return json!({"pid": pid, "refused": refused}),
    };
    let listed = entries.iter().map(|e| {
        let bytes = std::fs::read(store.join(&e.path)).unwrap_or_default();
        json!({"key": e.key, "path": e.path, "read": e.read, "existed": before.contains(&e.path),
               "sha256": sha256_hex(&bytes), "bytes": bytes.len()})
    });
    json!({"pid": pid, "entries": listed.collect::<Vec<_>>()})
}

fn restarted(evidence: &Path, call: &Value) -> Result<Value, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut child = Command::new(&exe)
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("deep-show: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let scenario = json!({"evidence": evidence, "calls": [call]});
        stdin
            .write_all(format!("{scenario}\n").as_bytes())
            .map_err(|e| e.to_string())?;
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    let answer: Value = serde_json::from_slice(&out.stdout).unwrap_or(Value::Null);
    let reply = answer["replies"][0].clone();
    if reply["entries"].is_array() {
        return Ok(reply);
    }
    let err = String::from_utf8_lossy(&out.stderr);
    let tail: String = err
        .chars()
        .skip(err.chars().count().saturating_sub(800))
        .collect();
    let said = format!("deep-show exited {}: {answer} {tail}", out.status);
    Err(match std::env::var("HOME") {
        Ok(home) if !home.is_empty() => said.replace(&home, "~"),
        _ => said,
    })
}

fn clean(hub: &Hub<'_>, module: &str, doc: &Value) -> Result<Clean, Value> {
    let dir = (hub.scenario.evidence).join(format!("restart-clean-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let reply = side(hub, &json!({"module": module, "document": doc}), &dir);
    let listed = reply["entries"].as_array().into_iter().flatten();
    let out: Clean = listed
        .filter_map(|e| {
            let (key, path) = (e["key"].as_str()?, e["path"].as_str()?);
            let bytes = std::fs::read(dir.join(path)).ok()?;
            Some((key.to_string(), path.to_string(), bytes))
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    match reply.get("refused") {
        Some(refused) => Err(refused.clone()),
        None => Ok(out),
    }
}

fn read_back(case: &mut Case, (module, kind): (&str, &str), clean: &Clean, reader: &Value) {
    let (mut reads, mut removed, mut rebuilt, mut wrong) = (vec![], vec![], vec![], vec![]);
    for e in reader["entries"].as_array().into_iter().flatten() {
        let key = e["key"].as_str().unwrap_or("");
        let entry = format!("{kind}:{key}");
        let made = clean.iter().find(|(k, _, _)| k == key);
        let (clean_sha, clean_bytes) =
            made.map_or((String::new(), 0), |c| (sha256_hex(&c.2), c.2.len()));
        if e["sha256"] != clean_sha || e["bytes"] != clean_bytes {
            wrong.push(json!(entry));
        }
        if e["read"] != true {
            rebuilt.push(json!({"entry": entry}));
            if e["existed"] == true {
                removed.push(json!({"entry": entry}));
            }
        }
        reads.push(json!({"entry": entry, "kind": kind, "key": key, "sha256": e["sha256"], "bytes": e["bytes"],
                          "clean_sha256": clean_sha, "clean_bytes": clean_bytes}));
    }
    if reads.is_empty() || !wrong.is_empty() {
        let fl = json!({"case": case.name(), "read": reads.len(), "differs": wrong});
        case.fail(Verdict::Fail, failure("restart_read", module, PART, fl));
    }
    case.set("reader_pid", reader["pid"].clone());
    case.set("source_digest", json!(digest_of(module)));
    case.set("reads", json!(reads));
    case.set("removed", json!(removed));
    case.set("rebuilt", json!(rebuilt));
}

fn broken(case: &mut Case, module: &str, what: Value) -> Case {
    let fl = json!({"case": case.name(), "what": what});
    case.fail(Verdict::Fail, failure("restart_failed", module, PART, fl));
    case.clone()
}

fn sequence(
    hub: &Hub<'_>,
    ctx: &Ctx<'_>,
    kind: &str,
    k: u64,
    side: &dyn Fn(&Value) -> Result<Value, String>,
) -> Case {
    let (doc, patches) = patched(ctx.call.seed, k);
    let mut case =
        Case::new(format!("sequence:{k}"), Verdict::Pass).with("patches", json!(patches));
    let writer = match side(&doc) {
        Ok(w) => w,
        Err(what) => return broken(&mut case, ctx.module, json!(what)),
    };
    case.set("writer_pid", writer["pid"].clone());
    let (reader, made) = match (side(&doc), clean(hub, ctx.module, &doc)) {
        (Ok(r), Ok(c)) => (r, c),
        (Err(what), _) => return broken(&mut case, ctx.module, json!(what)),
        (_, Err(refused)) => return broken(&mut case, ctx.module, refused),
    };
    read_back(&mut case, (ctx.module, kind), &made, &reader);
    if case.fields["removed"]
        .as_array()
        .is_some_and(|r| !r.is_empty())
    {
        let fl = json!({"case": case.name(), "removed": case.fields["removed"]});
        case.fail(
            Verdict::Fail,
            failure("restart_removed_clean_entry", ctx.module, PART, fl),
        );
    }
    case
}

fn planted(
    hub: &Hub<'_>,
    ctx: &Ctx<'_>,
    (kind, how): (&str, &str),
    store: &Path,
    side: &dyn Fn(&Value) -> Result<Value, String>,
) -> Case {
    let mut case = Case::new(format!("planted:{how}"), Verdict::Pass);
    let doc = fixture();
    let made = match clean(hub, ctx.module, &doc) {
        Ok(c) => c,
        Err(refused) => return broken(&mut case, ctx.module, refused),
    };
    let Some((key, path, bytes)) = made.first() else {
        return broken(&mut case, ctx.module, json!("the fixture names no entry"));
    };
    let ours = digest_of(ctx.module);
    let digest = match how {
        "short" => ours.clone(),
        _ => sha256_hex(format!("a build other than {ours}").as_bytes()),
    };
    let plant = match how {
        "short" => bytes[..bytes.len().saturating_sub(1)].to_vec(),
        _ => bytes.clone(),
    };
    let mark = kept_mark(key, &digest, &sha256_hex(bytes));
    if let Err(e) = planted_at(store, (key.as_str(), path.as_str()), &plant, &mark) {
        return broken(&mut case, ctx.module, json!(e.to_string()));
    }
    let entry = format!("{kind}:{key}");
    case.set("writer_pid", json!(std::process::id()));
    case.set(
        "planted",
        json!({"entry": entry, "kind": kind, "key": key, "path": path, "how": how,
                               "bytes": plant.len(), "source_digest": digest}),
    );
    let reader = match side(&doc) {
        Ok(r) => r,
        Err(what) => return broken(&mut case, ctx.module, json!(what)),
    };
    read_back(&mut case, (ctx.module, kind), &made, &reader);
    let named = |field: &str| {
        case.fields[field]
            .as_array()
            .is_some_and(|l| l.iter().any(|e| e["entry"] == entry))
    };
    if !named("removed") || !named("rebuilt") {
        let fl = json!({"case": case.name(), "entry": entry, "what": "the planted entry was read, not removed and rebuilt"});
        case.fail(
            Verdict::Fail,
            failure("planted_entry_read", ctx.module, PART, fl),
        );
    }
    case
}

pub fn run(hub: &mut Hub<'_>, ctx: &Ctx<'_>) -> Option<PartRun> {
    let kind = kind_of(ctx.module)?;
    let call = ctx.call;
    let named = call
        .parts
        .as_ref()
        .is_some_and(|p| p.iter().any(|x| x == PART));
    if !named
        || call
            .fixtures
            .as_ref()
            .is_some_and(|f| !f.iter().any(|n| n == FIXTURE))
    {
        return None;
    }
    let store = store_of(hub, call);
    let evidence = hub.scenario.evidence.clone();
    let side = |doc: &Value| {
        let kept =
            json!({"call": "kit", "kept": {"module": ctx.module, "document": doc}, "store": store});
        restarted(&evidence, &kept)
    };
    let mut run = PartRun::new(u64::from(call.sequences) + PLANTS.len() as u64);
    for k in 0..u64::from(call.sequences) {
        run.cases.push(sequence(hub, ctx, kind, k, &side));
    }
    for how in PLANTS {
        run.cases
            .push(planted(hub, ctx, (kind, how), &store, &side));
    }
    Some(run)
}
