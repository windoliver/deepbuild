use std::path::Path;

use serde_json::{json, Value};

use crate::{canvas_side, evidence, Startup};

const USAGE: &str = "Usage: deep-show replay --crash <hash>";

pub(super) fn run(startup: &'static Startup, args: &[String]) -> i32 {
    let lines = match args {
        [_, flag, hash] if flag == "--crash" => reproducer(hash),
        _ => Err(USAGE.to_string()),
    };
    match lines {
        Ok(lines) => {
            let mut lines = lines.into_iter();
            canvas_side::serve(startup, || lines.next().map(Some));
            0
        }
        Err(problem) => {
            eprintln!("deep-show replay: {problem}");
            2
        }
    }
}

fn reproducer(hash: &str) -> Result<[String; 2], String> {
    let home = std::env::var("HOME").map_err(|_| "HOME is not set".to_string())?;
    let store = Path::new(&home).join(".deepbuild/evidence");
    let kept = evidence::read(&store, hash)
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .filter(|kept| kept["world"].is_object() && kept["call"].is_object())
        .ok_or_else(|| format!("no canvas core reproducer {hash} is in the evidence store"))?;
    let mut world = kept["world"].clone();
    at_home(&mut world, &home);
    Ok([
        json!({"world": world}).to_string(),
        json!({"call": kept["call"]}).to_string(),
    ])
}

fn at_home(value: &mut Value, home: &str) {
    match value {
        Value::String(text) if text.starts_with("~/") => text.replace_range(..1, home),
        Value::Array(list) => list.iter_mut().for_each(|value| at_home(value, home)),
        Value::Object(map) => map.values_mut().for_each(|value| at_home(value, home)),
        _ => {}
    }
}
