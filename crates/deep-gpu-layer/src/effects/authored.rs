use std::collections::BTreeSet;
use std::path::Path;
use std::sync::Mutex;

use deep_canvas_effects::source;
use deep_canvas_effects::table::{self as optable, Override};
use deep_canvas_scene3d::gpu::GROUP_KIND;
use deep_effects_render::docops::{DocOps, Drew};

use super::*;

#[derive(Clone, Debug)]
struct Record {
    version: String,
    table: Option<Override>,
    graphs: BTreeMap<String, (Option<f64>, f64)>,
}

#[derive(Default)]
struct State {
    records: BTreeMap<(String, PathBuf), Record>,
    packs: Vec<Value>,
    notices: Vec<Value>,
    frames: Vec<Value>,
    keys: BTreeSet<String>,
    assets: BTreeMap<String, PathBuf>,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

fn with<R>(f: impl FnOnce(&mut State) -> R) -> R {
    let mut g = STATE.lock().unwrap_or_else(|e| e.into_inner());
    f(g.get_or_insert_with(State::default))
}

pub(crate) fn assets_of(call: &Value) -> BTreeMap<String, PathBuf> {
    call["assets"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| Some((k.clone(), PathBuf::from(v.as_str()?))))
        .collect()
}

fn declared(op: &Value) -> f64 {
    op["cost"]["ns_per_px"]
        .as_f64()
        .or_else(|| op["cost"]["ns_per_element"].as_f64())
        .unwrap_or(0.0)
}

fn graph_of(
    name: &str,
    g: &Value,
    dir: &Path,
    manifest: &Value,
    functions: &graph::Functions,
) -> Result<Value, Value> {
    let mut op = g.clone();
    if let Some(o) = op.as_object_mut() {
        o.remove("grow");
        o.insert("id".into(), json!(name));
    }
    if let Some((_, id)) = source::asset(&op) {
        let file = manifest["assets"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|a| a["sha256"] == id || a["path"] == id)
            .and_then(|a| a["path"].as_str())
            .map(|p| dir.join(p));
        let text = file
            .and_then(|p| std::fs::read_to_string(p).ok())
            .ok_or_else(|| refused("asset_missing", format!("operators/{name}/source")))?;
        op = deep_effects_source::lower(&op, &text, &Default::default())
            .map_err(|i| json!({"code": "refused", "issues": i.iter().map(graph::Issue::to_json).collect::<Vec<_>>()}))?
            .op;
    }
    graph::inline_functions(&op, functions, true)
        .map_err(|i| json!({"code": "refused", "issues": i.iter().map(graph::Issue::to_json).collect::<Vec<_>>()}))
}

fn estimate(op: &Value) -> Option<f64> {
    check::read_and_check_with(op, deep_effects_source::checking())
        .ok()
        .map(|c| c.estimate)
        .or_else(|| {
            let mut loose = op.clone();
            loose["cost"] = json!({"ns_per_px": 1e9});
            check::read_and_check_with(&loose, deep_effects_source::checking())
                .ok()
                .map(|c| c.estimate)
        })
}

pub fn admitting(
    id: &str,
    dir: &Path,
    admit: impl FnOnce() -> Result<(), Value>,
) -> Result<(), Value> {
    let recorded = with(|s| {
        s.records
            .get(&(id.to_string(), dir.to_path_buf()))
            .map(|r| r.table.clone())
    });
    let now = deep_effects_source::op_table().cloned();
    let published = matches!(&recorded, Some(t) if *t != now) && !reestimates();
    if published {
        deep_effects_source::set_op_table(recorded.flatten());
    }
    let r = admit();
    if published {
        deep_effects_source::set_op_table(now);
    }
    r
}

fn reestimates() -> bool {
    with(|s| s.packs.iter().any(|p| p["reestimates"] == true))
}

pub fn assets(call: &Value) {
    let held = assets_of(call);
    let heightmaps = held.clone();
    with(|s| s.assets = held.clone());
    deep_effects_source::set_reader(Box::new(move |sha: &str| {
        held.get(sha).and_then(|p| std::fs::read_to_string(p).ok())
    }));
    deep_canvas_scene3d::terrain::set_reader(Box::new(move |sha: &str| {
        heightmaps.get(sha).and_then(|p| std::fs::read(p).ok())
    }));
}

pub(crate) fn asset(sha: &str) -> Option<Vec<u8>> {
    std::fs::read(with(|s| s.assets.get(sha).cloned())?).ok()
}

pub fn expand(call: &Value, planted: Option<Planted>, doc: &mut Value) -> Result<(), Value> {
    let checks = operator_plants(planted).1;
    let plants = checks.source;
    assets(call);
    deep_effects_source::set_op_table(call.get("op_table").and_then(Override::read));
    let now = optable::version(deep_effects_source::op_table());
    with(|s| {
        s.packs.clear();
        s.notices.clear();
        s.frames.clear();
        s.keys.clear();
        if plants.reestimates {
            s.packs.push(json!({"reestimates": true}));
        }
    });
    let mut graphs: BTreeMap<String, (String, Value)> = BTreeMap::new();
    for p in call["packs"].as_array().into_iter().flatten() {
        let (Some(id), Some(dir)) = (p["id"].as_str(), p["dir"].as_str()) else {
            continue;
        };
        let dir = PathBuf::from(dir);
        let Ok(text) = std::fs::read_to_string(dir.join("pack.json")) else {
            continue;
        };
        let Ok(manifest) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let functions = pack_functions(&json!([{"id": id, "dir": dir.to_string_lossy()}]))?;
        let key = (id.to_string(), dir.clone());
        let known = with(|s| s.records.get(&key).cloned());
        let record = match known {
            Some(r) => r,
            None => {
                let mut graphs = BTreeMap::new();
                for (name, g) in manifest["operators"].as_object().into_iter().flatten() {
                    if g.get("graph").is_some() {
                        continue;
                    }
                    if let Ok(op) = graph_of(name, g, &dir, &manifest, &functions) {
                        graphs.insert(name.clone(), (estimate(&op), declared(&op)));
                    }
                }
                let r = Record {
                    version: manifest["version"].as_str().unwrap_or_default().to_string(),
                    table: deep_effects_source::op_table().cloned(),
                    graphs,
                };
                with(|s| s.records.insert(key, r.clone()));
                r
            }
        };
        let checked_on = record
            .table
            .as_ref()
            .map_or(optable::VERSION, |t| t.version);
        let rows: Map<String, Value> = record
            .graphs
            .iter()
            .map(|(n, (e, d))| (n.clone(), json!({"estimate_ns": e, "declared_ns": d})))
            .collect();
        with(|s| {
            s.packs.push(json!({"id": id, "version": record.version, "op_table": checked_on, "graphs": rows}))
        });
        for (name, g) in manifest["operators"].as_object().into_iter().flatten() {
            if g.get("graph").is_some() {
                continue;
            }
            let mut op = graph_of(name, g, &dir, &manifest, &functions)?;
            if checked_on != now && !plants.reestimates {
                if let Some(e) = estimate(&op).filter(|e| *e > declared(&op) * 1.25) {
                    with(|s| {
                        s.notices.push(json!({
                        "code": "cost_understated", "severity": "notice", "graph": name,
                        "versions": [checked_on, now], "estimate_ns": e, "declared_ns": declared(&op),
                        "message": format!("{name} estimates {e:.2} ns under op table {now}, more than 25% over its declared {} ns; its pack version was checked under op table {checked_on}, so the meter's step-down governs", declared(&op)),
                    }))
                    });
                    let field = if op["cost"].get("ns_per_element").is_some() {
                        "ns_per_element"
                    } else {
                        "ns_per_px"
                    };
                    op["cost"] = json!({field: e});
                }
            }
            graphs.insert(name.clone(), (id.to_string(), op));
        }
    }
    let assets = assets_of(call);
    let mut functions = pack_functions(&call["packs"])?;
    let Some(items) = doc.get_mut("items").and_then(Value::as_object_mut) else {
        return Ok(());
    };
    let groups: BTreeSet<String> = items
        .iter()
        .filter(|(_, item)| item["kind"] == GROUP_KIND)
        .map(|(id, _)| id.clone())
        .collect();
    for id in &groups {
        functions.insert(id.clone(), items[id]["params"].clone());
    }
    for (id, item) in items.iter_mut() {
        let Some(kind) = item["kind"]
            .as_str()
            .map(|k| if k == GROUP_KIND { "gpu.material@1" } else { k })
            .and_then(|k| k.strip_prefix("gpu."))
            .and_then(|k| k.strip_suffix("@1"))
        else {
            continue;
        };
        let kind = kind.to_string();
        let named = item["params"]["op"]
            .as_str()
            .and_then(|n| graphs.get(n))
            .cloned();
        if let Some((_, g)) = named {
            let mut params = g.as_object().cloned().unwrap_or_default();
            params.remove("id");
            params.remove("kind");
            for (k, v) in item["params"].as_object().cloned().unwrap_or_default() {
                if k != "op" {
                    params.insert(k, v);
                }
            }
            item["params"] = Value::Object(params);
            continue;
        }
        let issues = |i: Vec<graph::Issue>| {
            json!({"code": "refused", "issues": i.iter().map(|x| {
                let mut j = x.to_json();
                j["item"] = json!(id);
                j
            }).collect::<Vec<_>>()})
        };
        let mut op = item["params"].clone();
        op["id"] = json!(id);
        op["kind"] = json!(kind);
        let calls = |op: &Value| {
            deep_canvas_scene3d::gpu::called(&op["steps"])
                .iter()
                .any(|name| !groups.contains(*name))
        };
        if source::asset(&op).is_none() && !calls(&op) {
            continue;
        }
        if let Some((_, sha)) = source::asset(&op) {
            let text = assets
                .get(sha)
                .and_then(|p| std::fs::read_to_string(p).ok())
                .ok_or_else(|| refused("asset_missing", format!("items/{id}/params/source")))?;
            op = deep_effects_source::lower(&op, &text, &plants)
                .map_err(issues)?
                .op;
        }
        if calls(&op) {
            op = graph::inline_functions(&op, &functions, !checks.no_divergence_rule)
                .map_err(issues)?;
        }
        let mut params = op;
        if let Some(o) = params.as_object_mut() {
            o.remove("id");
            o.remove("kind");
        }
        item["params"] = params;
    }
    Ok(())
}

pub fn seen(ops: &DocOps) -> (Value, bool) {
    let mut rows = Vec::new();
    let mut keys = Vec::new();
    for op in &ops.ops {
        let drew = if op.failed.is_some() || op.class == graph::Class::LiveOnly {
            Drew::Fallback
        } else {
            Drew::Operator
        };
        keys.push(format!("{:032x}", op.key));
        for (item, _) in &op.members {
            rows.push(json!({"item": item, "operator": item, "drew": drew.name()}));
        }
    }
    with(|s| {
        s.frames.push(Value::Array(rows));
        s.keys.extend(keys);
    });
    (ops.carried(), ops.settling())
}

pub fn report(doc: &Value, reply: &mut Value) {
    crate::particles::stepped::report(doc, reply);
    with(|s| {
        if let Some(frames) = reply["frames"].as_array_mut() {
            for (f, rows) in frames.iter_mut().zip(&s.frames) {
                let mut rows = rows.as_array().cloned().unwrap_or_default();
                for (id, item) in doc["items"].as_object().into_iter().flatten() {
                    if item["kind"] == "gpu.material@1" {
                        rows.push(
                            json!({"item": id, "operator": id, "drew": Drew::Operator.name()}),
                        );
                    }
                }
                f["operators"] = Value::Array(rows);
            }
        }
        reply["operator_pipelines"] = json!(s.keys.iter().collect::<Vec<_>>());
        reply["packs"] = Value::Array(
            s.packs
                .iter()
                .filter(|p| p.get("id").is_some())
                .cloned()
                .collect(),
        );
        reply["notices"] = json!(s.notices);
    });
}
