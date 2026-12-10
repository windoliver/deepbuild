use std::io::BufRead;

use deep_codecs::{run, Caps, Planted};
use serde_json::{json, Value};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let planted = match args.as_slice() {
        [flag, name] if flag == "--planted" => Planted::one(name),
        _ => Planted::default(),
    };
    for line in std::io::stdin().lock().lines() {
        let line = line.expect("a job line");
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(Value::Object(job)) => run(&job, &Caps::default(), &planted).0,
            _ => json!({"error": "unreadable job"}),
        };
        println!("{reply}");
    }
}
