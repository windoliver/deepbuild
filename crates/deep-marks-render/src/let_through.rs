use serde_json::{json, Value};

pub(crate) fn let_through(planted: Option<&str>) -> Option<fn(&Value) -> bool> {
    Some(match planted? {
        "light_accepts_seventeenth" => |i| {
            i["code"] == "out_of_range"
                && i["path"]
                    .as_str()
                    .is_some_and(|p| p.ends_with("/params/light/lights"))
        },
        "occlude_accepts_open_path" => |i| i["code"] == "occluder_open",
        "occlude_accepts_past_cap" => {
            |i| i["code"] == "out_of_range" && i["actual"]["segments"].is_number()
        }
        "normal_accepts_smaller_page" => |i| i["code"] == "normal_page_size",
        _ => return None,
    })
}

pub(crate) fn accepts(checked: &mut Value, through: fn(&Value) -> bool) {
    if let Some(issues) = checked["issues"].as_array_mut() {
        issues.retain(|i| !through(i));
        let ok = !issues.iter().any(|i| i["severity"] == "error");
        checked["ok"] = json!(ok);
    }
}
