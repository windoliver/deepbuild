use serde_json::Value;

use super::{refused, Fail};

pub(super) fn launch_flag(args: &Value, name: &str) -> Result<bool, Fail> {
    match &args[name] {
        Value::Null => Ok(false),
        Value::Bool(on) => Ok(*on),
        other => refused(format!("launch.{name} is true or false, not {other}")),
    }
}
