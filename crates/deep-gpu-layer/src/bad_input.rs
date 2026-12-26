use serde_json::json;

pub(crate) fn bad_input() -> ! {
    println!("{}", json!({"ok": false, "code": "bad_input"}));
    std::process::exit(2);
}
