use std::time::Instant;

use deep_panel_runtime::{Limits, Node, Panel};
use serde_json::{json, Value};

fn flag(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn count(args: &[String], name: &str) -> Result<usize, String> {
    flag(args, name)
        .and_then(|n| n.parse().ok())
        .ok_or_else(|| format!("{name} N"))
}

fn shape(node: &Node) -> Value {
    match &node.text {
        Some(text) => json!({ "kind": node.kind, "text": text, "children": [] }),
        None => {
            json!({ "kind": node.kind, "children": node.children.iter().map(shape).collect::<Vec<_>>() })
        }
    }
}

fn bench(args: &[String]) -> Result<(), String> {
    let dir = flag(args, "--panel").ok_or("--panel DIR, holding main.js")?;
    let panels = count(args, "--panels")?.max(1);
    let warmup = count(args, "--warmup")?;
    let updates = count(args, "--updates")?.max(1);
    let out = flag(args, "--out").ok_or("--out FILE")?;
    let source = std::fs::read_to_string(std::path::Path::new(&dir).join("main.js"))
        .map_err(|e| format!("{dir}/main.js: {e}"))?;
    let mut loaded = (0..panels)
        .map(|_| Panel::load(&source, Limits::default()))
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    for panel in &mut loaded {
        for _ in 0..warmup {
            panel.render().map_err(|e| e.to_string())?;
        }
    }
    let first = &mut loaded[0];
    let mut update_ns = Vec::with_capacity(updates);
    let mut tree = None;
    for _ in 0..updates {
        let started = Instant::now();
        let held = first.render().map_err(|e| e.to_string())?;
        update_ns.push((started.elapsed().as_nanos() as u64).max(1));
        tree = Some(held);
    }
    let tree = tree.expect("one update");
    let report = json!({
        "updateNs": update_ns,
        "nodes": tree.count(),
        "treeBytes": first.bytes.len(),
        "tree": shape(&tree),
    });
    std::fs::write(&out, report.to_string()).map_err(|e| format!("{out}: {e}"))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        Some("bench") => bench(&args[1..]),
        _ => Err(
            "deep-panel-runtime bench --panel DIR --panels K --warmup W --updates U --out FILE"
                .into(),
        ),
    };
    if let Err(reason) = result {
        eprintln!("{reason}");
        std::process::exit(1);
    }
}
