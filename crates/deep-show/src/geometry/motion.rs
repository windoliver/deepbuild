use std::collections::BTreeMap;
use std::time::Instant;

use deep_canvas_motion::motion_readings::{self, KIND};
use serde_json::{json, Map, Value};

use crate::hub::{Claim, Hub};

impl Hub<'_> {
    pub(crate) fn film_motion_runs(&mut self, c: &Claim) -> BTreeMap<String, Value> {
        let mut out = BTreeMap::new();
        if self.startup.sealed.check_kind(KIND).is_none() {
            return out;
        }
        let planted = self.scenario.module_planted.clone();
        for r in c.requirements.iter().filter(|r| r.check["kind"] == KIND) {
            let (mut issues, mut results, mut refused) = (Vec::new(), Vec::new(), Vec::new());
            let (mut unknown, mut ms) = (false, 0.0);
            let several = c.deliverables.len() > 1;
            for doc in &c.deliverables {
                let Some(rev) = self.query_revision(doc, None) else {
                    continue;
                };
                let in_doc = |mut v: Value| {
                    v["doc"] = json!(doc);
                    v
                };
                let form = self.with_outputs(doc, &rev.drawn);
                let session = self.evaluated(&form, 0);
                let Some(program) = crate::film::program_of(&self.sched, &session) else {
                    refused.push(in_doc(
                        json!({"code": "module_missing", "path": "", "why": "no motion program"}),
                    ));
                    continue;
                };
                let start = Instant::now();
                match motion_readings::read(&form, &program, &r.check, planted.as_deref()) {
                    Err(why) => refused.push(in_doc(why)),
                    Ok(read) => {
                        unknown |= read.unknown;
                        issues.extend(read.issues.into_iter().map(in_doc));
                        results.extend(read.results.into_iter().map(|v| {
                            if several {
                                in_doc(v)
                            } else {
                                v
                            }
                        }));
                    }
                }
                ms += start.elapsed().as_secs_f64() * 1e3;
            }
            let result = if !refused.is_empty() {
                "INVALID"
            } else if !issues.is_empty() {
                "FAIL"
            } else if unknown {
                "INCONCLUSIVE"
            } else {
                "PASS"
            };
            let mut row = Map::new();
            row.insert("id".into(), json!(r.id));
            row.insert("kind".into(), json!(KIND));
            row.insert("machines".into(), json!("any"));
            row.insert("determinism".into(), json!("exact"));
            row.insert("issues".into(), Value::Array(issues));
            row.insert("results".into(), Value::Array(results));
            row.insert("timing".into(), json!({"check_ms": ms}));
            row.insert("result".into(), json!(result));
            if !refused.is_empty() {
                row.insert("blocked".into(), Value::Array(refused));
            }
            out.insert(r.id.clone(), Value::Object(row));
        }
        out
    }
}
