use serde_json::{json, Map, Value};

use super::{done, Current};
use crate::hub::{Hub, Requirement};

const MATERIAL_PLAUSIBLE: &str = "material.plausible";
const PLUGIN: &str = "deepbuild/asset-tools";

impl Hub<'_> {
    pub(super) fn material_plausible(
        &self,
        r: &Requirement,
        docs: &[(String, Current)],
        row: &Map<String, Value>,
    ) -> Option<Value> {
        if r.check["kind"] != MATERIAL_PLAUSIBLE {
            return None;
        }
        let mut row = row.clone();
        let stylized = self.stylized(docs);
        if stylized.is_empty() {
            let b = json!({"code": "module_missing", "kind": MATERIAL_PLAUSIBLE, "ids": [], "plugin": PLUGIN});
            return Some(done(row, "BLOCKED", vec![b]));
        }
        let id = format!("{}/{MATERIAL_PLAUSIBLE}:stylized", r.id);
        let ask = json!({"kind": "approval", "id": id, "requirement": r.id, "docs": stylized, "items": r.check["items"],
            "why": "the look declares pbr: stylized, so material.plausible reads these materials and fails none: are the stylized materials what you want for this requirement?"});
        row.insert("asks".into(), json!([ask]));
        row.insert("pending".into(), json!([id]));
        Some(done(row, "INCONCLUSIVE", Vec::new()))
    }

    fn stylized(&self, docs: &[(String, Current)]) -> Vec<String> {
        let look = |doc: &Value| -> Option<Value> {
            let id = doc.pointer("/look/asset")?.as_str()?.split('@').next()?;
            let sha = doc.pointer(&format!("/assets/{id}/sha256"))?.as_str()?;
            serde_json::from_slice(&crate::evidence::read(&self.scenario.evidence, sha)?).ok()
        };
        docs.iter()
            .filter(|(_, cur)| look(cur.doc).is_some_and(|l| l["pbr"] == "stylized"))
            .map(|(d, _)| d.clone())
            .collect()
    }

    pub(super) fn ask_stylized_once(&mut self, rows: &mut [Value]) {
        for row in rows.iter_mut().filter(|r| r["kind"] == MATERIAL_PLAUSIBLE) {
            let Some(id) = row["pending"][0].as_str().map(str::to_string) else {
                continue;
            };
            if self.audit_asks.contains_key(&id) {
                if let Some(m) = row.as_object_mut() {
                    m.remove("asks");
                }
            } else {
                self.audit_asks.insert(id, None);
            }
        }
    }
}
