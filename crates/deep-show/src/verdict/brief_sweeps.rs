use serde_json::Value;

use crate::hub::Requirement;

pub(super) fn with_brief_sweeps(r: &Requirement, brief: Option<&Value>) -> Requirement {
    let mut check = r.check.clone();
    if check["kind"] == deep_canvas_loop::framing::KIND
        && check.get("sweeps").is_none_or(|s| s == "from_brief")
    {
        if let Some(m) = check.as_object_mut() {
            match brief
                .and_then(|b| b.get("sweeps"))
                .filter(|s| s.is_object())
            {
                Some(s) => m.insert("sweeps".into(), s.clone()),
                None => m.remove("sweeps"),
            };
        }
    }
    Requirement {
        id: r.id.clone(),
        check,
    }
}
