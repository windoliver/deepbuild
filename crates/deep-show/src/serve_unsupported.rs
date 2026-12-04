use serde_json::json;

pub fn run() -> i32 {
    println!("{}", json!({"ok": false, "code": "unsupported_platform"}));
    0
}
