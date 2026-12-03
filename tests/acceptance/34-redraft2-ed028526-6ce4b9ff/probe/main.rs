use std::io::Write;
use std::time::Duration;

use deep_app::{hub, record};
use serde_json::{json, Value};

fn shown() -> Value {
    record::with_view(|view| {
        json!({
            "start": view.start,
            "log_pos": view.log_pos,
            "events": view.events.iter().map(|event| event["log_pos"].clone()).collect::<Vec<Value>>(),
            "needs_you": view.needs_you().iter().map(|row| row["ask"].clone()).collect::<Vec<Value>>(),
        })
    })
    .unwrap_or(Value::Null)
}

fn main() {
    record::install(record::RecordReader::unopened_folded(&hub::address()));
    let mut out = std::io::stdout();
    let mut last = Value::Null;
    loop {
        let answered = record::read(Duration::from_millis(50));
        let now = json!({ "connected": answered, "view": shown() });
        if now != last {
            if writeln!(out, "{now}").and_then(|()| out.flush()).is_err() {
                return;
            }
            last = now;
        }
    }
}
