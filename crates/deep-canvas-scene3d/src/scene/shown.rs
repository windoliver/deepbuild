use serde_json::Value;

use super::Items;

pub(super) fn shown(items: &Items<'_>, id: &str) -> bool {
    let mut at = Some(id);
    let mut seen = 0;
    while let Some(i) = at {
        let Some(item) = items.get(i) else {
            return true;
        };
        if item.get("visible") == Some(&Value::Bool(false)) {
            return false;
        }
        at = item.get("parent").and_then(Value::as_str);
        seen += 1;
        if seen > 64 {
            return true;
        }
    }
    true
}
