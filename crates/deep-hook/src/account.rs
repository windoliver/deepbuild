use std::env;
use std::fs;
use std::path::PathBuf;

use deep_contracts::{parse, Value};

use crate::member;

pub(crate) fn account() -> Option<String> {
    let text = fs::read_to_string(PathBuf::from(env::var_os("HOME")?).join(".claude.json")).ok()?;
    match member(member(&parse(&text).ok()?, "oauthAccount")?, "accountUuid")? {
        Value::String(id) if !id.is_empty() => Some(id.clone()),
        _ => None,
    }
}
