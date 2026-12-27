use std::collections::BTreeMap;

use deep_canvas::certainty;
use deep_canvas_scene3d::disclosure::{part, paved};
use serde_json::{json, Map, Value};

use crate::hub::{Claim, Hub};

pub(crate) const REFERENCE_CHAMFER: &str = "mesh.reference_chamfer";
const ACCURACY_DIFFERS: &str = "certainty.accuracy_differs";
const WITHIN_M: f64 = 0.001;

#[derive(Default)]
pub(crate) struct Marks {
    pub(crate) record: Vec<Value>,
    pub(crate) issues: Vec<Value>,
    pub(crate) blocked: Vec<Value>,
}

enum Run {
    Measured(f64, f64),
    Blocked(Value),
    Refused(Value),
}

impl Hub<'_> {
    pub(crate) fn chamfer_rows(
        &self,
        c: &Claim,
        read: &mut BTreeMap<String, Value>,
    ) -> BTreeMap<String, Value> {
        let mut rows = BTreeMap::new();
        let mut runs = Map::new();
        for r in c
            .requirements
            .iter()
            .filter(|r| r.check["kind"] == REFERENCE_CHAMFER)
        {
            let mut row = json!({"id": r.id, "kind": REFERENCE_CHAMFER, "machines": "any",
                "determinism": "exact", "issues": [], "runs": []});
            let (item, reference) = (r.check["item"].as_str(), r.check["reference"].as_str());
            let (Some(item), Some(reference)) = (item, reference) else {
                row["result"] = json!("INVALID");
                row["blocked"] = json!([{"code": "bad_input", "path": "item | reference"}]);
                rows.insert(r.id.clone(), row);
                continue;
            };
            let (mut blocked, mut refused, mut most) = (Vec::new(), Vec::new(), None::<f64>);
            for doc in &c.deliverables {
                let Some(form) = self.current_of(doc).map(|cur| cur.doc.clone()) else {
                    continue;
                };
                match self.chamfer(&form, item, reference) {
                    Run::Measured(mean, largest) => {
                        most = Some(most.map_or(mean, |m: f64| m.max(mean)));
                        let run =
                            json!({"doc": doc, "item": item, "value": mean, "largest_m": largest});
                        row["runs"].as_array_mut().expect("runs").push(run);
                        let held = runs.entry(doc.clone()).or_insert_with(|| json!({}));
                        held[item] =
                            json!({"value": mean, "reference": reference, "requirement": r.id});
                    }
                    Run::Blocked(b) => blocked.push(
                        json!({"doc": doc, "kind": REFERENCE_CHAMFER, "ids": [item], "reason": b}),
                    ),
                    Run::Refused(f) => {
                        refused.push(json!({"doc": doc, "ids": [item], "reason": f}))
                    }
                }
            }
            row["result"] = json!(if !refused.is_empty() {
                "INVALID"
            } else if !blocked.is_empty() {
                "BLOCKED"
            } else if most.is_some() {
                "PASS"
            } else {
                "INCONCLUSIVE"
            });
            if let Some(v) = most {
                row["value"] = json!(v);
            }
            refused.extend(blocked);
            if !refused.is_empty() {
                row["blocked"] = Value::Array(refused);
            }
            rows.insert(r.id.clone(), row);
        }
        if !runs.is_empty() {
            read.insert(REFERENCE_CHAMFER.into(), Value::Object(runs));
        }
        rows
    }

    fn chamfer(&self, form: &Value, item: &str, reference: &str) -> Run {
        use deep_canvas_scene3d::gltf::mesh;
        let found = form
            .pointer(&format!("/items/{item}"))
            .filter(|i| i["kind"] == "mesh.asset@1");
        let Some((sha, node)) = found.and_then(|i| {
            Some((
                i.pointer("/params/sha256")?.as_str()?,
                i.pointer("/params/node"),
            ))
        }) else {
            return Run::Refused(
                json!({"code": "ref_unresolved", "path": format!("items/{item}/params/sha256")}),
            );
        };
        let node = node.cloned().unwrap_or(json!(0));
        let read = |s: &str| crate::evidence::read(&self.scenario.evidence, s);
        let (Some(rebuilt), Some(against)) = (read(sha), read(reference)) else {
            return Run::Blocked(json!({"code": "asset_missing", "sha256": [sha, reference]}));
        };
        match (mesh(&rebuilt, &node), mesh(&against, &json!(0))) {
            (Ok(a), Ok(b)) => {
                let d = deep_canvas_scene3d::deviation::measure(
                    &a.positions,
                    &a.indices,
                    &b.positions,
                    &b.indices,
                    false,
                );
                Run::Measured(d.mean_m, d.largest_m)
            }
            _ => Run::Refused(json!({"code": "asset_unreadable", "sha256": [sha, reference]})),
        }
    }

    fn job_of(&self, sha: &str) -> Option<Value> {
        self.scenario
            .jobs
            .iter()
            .filter(|j| j["status"] == "done")
            .find(|j| {
                j["outputs"]
                    .as_object()
                    .is_some_and(|o| o.values().any(|out| out["sha256"] == sha))
            })
            .cloned()
    }

    pub(crate) fn certainty_marks(
        &self,
        doc: &str,
        form: &Value,
        read: &BTreeMap<String, Value>,
    ) -> Marks {
        let mut out = Marks::default();
        let jobs = |sha: &str| self.job_of(sha);
        out.issues = certainty::refusals(form, &part, &jobs)
            .iter()
            .map(|i| i.to_json())
            .collect();
        let runs = read.get(REFERENCE_CHAMFER).and_then(|r| r.get(doc));
        let planted = self.scenario.module_planted.as_deref();
        for (id, item) in form["items"].as_object().into_iter().flatten() {
            for (part, kind) in paved(form, id, planted) {
                let from = format!("items/{id}");
                out.record
                    .push(json!({"item": format!("{id}#{part}"), "kind": kind, "from": from}));
            }
            let Some(m) = item["kind"]
                .as_str()
                .filter(|k| part(k))
                .and_then(|_| certainty::mark(form, id))
            else {
                continue;
            };
            let mut entry = json!({"item": id, "kind": m.kind, "from": m.from});
            if let Some(cite) = m.mark.get("cite") {
                entry["cite"] = cite.clone();
            }
            if let Some(accuracy) = m.mark.get("accuracy") {
                let typed = accuracy["value"].as_f64();
                let method = accuracy["method"].as_str().unwrap_or_default();
                let run = runs.and_then(|r| r[id]["value"].as_f64());
                entry["accuracy"] = json!({"value": typed, "method": method});
                if method == "reference_chamfer" {
                    let at = format!("{}/certainty/accuracy/value", m.from);
                    match run {
                        Some(v) => {
                            entry["accuracy"]["value"] = json!(v);
                            if let Some(typed) = typed.filter(|x| (x - v).abs() > WITHIN_M) {
                                out.issues.push(json!({"code": ACCURACY_DIFFERS, "severity": "error", "ids": [id], "path": at,
                                    "actual": {"item": id, "typed": typed, "run": v, "reference": runs.map(|r| r[id]["reference"].clone())},
                                    "what": format!("`{id}`'s typed accuracy {typed} m differs from its reference_chamfer run's {v} m by more than 1 mm"),
                                    "fix": "leave the accuracy to the reference_chamfer run, or measure again"}));
                            }
                        }
                        None => out.blocked.push(json!({"code": "not_run", "kind": REFERENCE_CHAMFER, "ids": [id], "path": at})),
                    }
                }
            }
            out.record.push(entry);
        }
        out
    }
}
