use serde_json::Value;

use super::{refused, Fail};

pub(super) fn launch_flag(args: &Value, name: &str) -> Result<bool, Fail> {
    match &args[name] {
        Value::Null => Ok(false),
        Value::Bool(on) => Ok(*on),
        other => refused(format!("launch.{name} is true or false, not {other}")),
    }
}

pub(super) fn locale(args: &Value) -> Result<String, Fail> {
    match &args["locale"] {
        Value::Null => Ok("en-US".to_owned()),
        Value::String(tag)
            if tag.split('-').enumerate().all(|(i, part)| {
                let n = part.len();
                part.chars().all(|c| c.is_ascii_alphanumeric())
                    && if i == 0 {
                        (2..=3).contains(&n) && part.chars().all(|c| c.is_ascii_alphabetic())
                    } else {
                        (2..=8).contains(&n)
                    }
            }) =>
        {
            Ok(tag.clone())
        }
        other => refused(format!(
            "launch.locale is a language tag such as en-US, not {other}"
        )),
    }
}
