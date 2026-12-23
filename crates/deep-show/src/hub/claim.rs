use serde_json::{json, Map, Value};

use crate::call_fields::strings;
use crate::optional;

#[derive(Clone)]
pub struct Claim {
    pub session: String,
    pub deliverables: Vec<String>,
    pub requirements: Vec<Requirement>,
    pub brief: Option<Value>,
    pub repo: Option<String>,
    pub commit: Option<String>,
}

#[derive(Clone)]
pub struct Requirement {
    pub id: String,
    pub check: Value,
}

impl Claim {
    pub(crate) fn parse(c: &Map<String, Value>) -> Option<Claim> {
        let session = c.get("session")?.as_str()?.to_string();
        let requirements = crate::listed(c.get("requirements"), |r| {
            let check = r.get("check")?;
            check.as_object()?.get("kind")?.as_str()?;
            Some(Requirement {
                id: r.get("id")?.as_str()?.to_string(),
                check: check.clone(),
            })
        })?;
        let text = |k: &str| optional(c.get(k), |v| v.as_str().map(str::to_string));
        Some(Claim {
            session,
            deliverables: strings(c.get("deliverables"))?,
            requirements,
            brief: optional(c.get("brief"), |b| b.as_object().map(|_| b.clone()))?,
            repo: text("repo")?,
            commit: text("commit")?,
        })
    }

    pub(crate) fn provenance_of(&self, r: Requirement) -> Requirement {
        let mut check = r.check;
        if check["kind"] == deep_logic::provenance::KIND {
            check["claim"] = json!({"repo": self.repo, "commit": self.commit});
        }
        Requirement { id: r.id, check }
    }
}
