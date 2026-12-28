const SESSION: &str = "sess-alpha";

struct Home {
    path: std::path::PathBuf,
}

impl Home {
    fn new(name: &str) -> Home {
        let path = std::env::temp_dir().join(format!("deep-2658-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(path.join("evidence")).expect("the test's HOME");
        Home { path }
    }

    fn evidence(&self) -> std::path::PathBuf {
        self.path.join("evidence")
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

fn sessions() -> serde_json::Value {
    serde_json::json!({SESSION: {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}})
}

fn count_in(id: &str, reply: &serde_json::Value, name: &str) -> u64 {
    reply[name]
        .as_u64()
        .unwrap_or_else(|| panic!("{id}: the {name} call answers {{\"{name}\": n}}; it answered {}", cut(reply)))
}

fn cut(value: &serde_json::Value) -> String {
    let text = value.to_string();
    match text.char_indices().nth(1200) {
        Some((at, _)) => format!("{}…", &text[..at]),
        None => text,
    }
}
