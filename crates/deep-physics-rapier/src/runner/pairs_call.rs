use deep_canvas_physics::doc::Refusal;
use deep_canvas_physics::pairs::{pairs, Brief};
use deep_canvas_physics::roles;
use serde_json::{json, Value};

use super::{issue, Run};

impl Run {
    pub(super) fn pairs(&self, world: &Value, brief: &Value) -> Option<Value> {
        let locks = |k: &str| -> Option<Vec<[String; 2]>> {
            brief.get(k).map_or(Some(Vec::new()), |v| {
                v.as_array()?
                    .iter()
                    .map(|p| match p.as_array()?.as_slice() {
                        [a, b] => Some([a.as_str()?.to_string(), b.as_str()?.to_string()]),
                        _ => None,
                    })
                    .collect()
            })
        };
        let brief = Brief {
            touch: locks("touch")?,
            never: locks("never")?,
        };
        let refused = |e: Vec<Refusal>| json!({"ok": false, "issues": e.iter().map(issue).collect::<Vec<_>>()});
        let expanded = match roles::expand(world, self.table) {
            Ok(x) => x,
            Err(e) => return Some(refused(e)),
        };
        Some(match self.build(world) {
            Ok((w, _)) => pairs(&w, &expanded.assumptions, &brief),
            Err(e) => e,
        })
    }
}
