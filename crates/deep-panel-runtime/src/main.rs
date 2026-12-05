use std::time::Instant;

use deep_panel_runtime::{find_rows, Limits, Node, Panel, Rows};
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

fn recorded_quotes() -> Value {
    let raw: Value = serde_json::from_str(include_str!("../../deep-app/fixtures/quotes.json"))
        .expect("the recorded quotes are valid JSON");
    let mut symbols: Vec<Value> = Vec::new();
    for row in raw["quotes"].as_array().into_iter().flatten() {
        let symbol = &row["symbol"];
        match symbols.iter_mut().find(|stock| &stock["symbol"] == symbol) {
            Some(stock) => stock["prices"].as_array_mut().expect("prices").push(row["price"].clone()),
            None => symbols.push(json!({ "symbol": symbol, "name": row.get("name").unwrap_or(symbol), "prices": [row["price"]] })),
        }
    }
    json!({ "interval_s": raw["interval_s"], "symbols": symbols })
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
    let fed = json!({ "data": { "quotes": recorded_quotes() } });
    for panel in &mut loaded {
        panel.ask(&fed).map_err(|e| e.to_string())?;
        for _ in 0..warmup {
            panel.render().map_err(|e| e.to_string())?;
        }
    }
    let first = &mut loaded[0];
    let rules = args.iter().any(|a| a == "--rules");
    let mut update_ns = Vec::with_capacity(updates);
    let mut rules_ns = Vec::with_capacity(updates);
    let mut tree = None;
    for _ in 0..updates {
        let started = Instant::now();
        let held = first.render().map_err(|e| e.to_string())?;
        update_ns.push((started.elapsed().as_nanos() as u64).max(1));
        if rules {
            let started = Instant::now();
            std::hint::black_box(deep_panel_runtime::rules::findings(&held));
            rules_ns.push((started.elapsed().as_nanos() as u64).max(1));
        }
        tree = Some(held);
    }
    let tree = tree.expect("one update");
    let mut report = json!({
        "updateNs": update_ns,
        "nodes": tree.count(),
        "treeBytes": first.bytes.len(),
        "tree": shape(&tree),
    });
    if rules && flag(args, "--planted").as_deref() != Some("rules-unreported") {
        report["rulesNs"] = json!(rules_ns);
    }
    std::fs::write(&out, report.to_string()).map_err(|e| format!("{out}: {e}"))
}

fn scroll(args: &[String]) -> Result<(), String> {
    let dir = flag(args, "--panel").ok_or("--panel DIR, holding main.js")?;
    let data = flag(args, "--data").ok_or("--data FILE, {columns: {name: [values]}}")?;
    let frames = count(args, "--frames")?;
    let step: f64 = flag(args, "--step")
        .and_then(|n| n.parse().ok())
        .filter(|n: &f64| n.is_finite())
        .ok_or("--step POINTS")?;
    let out = flag(args, "--out").ok_or("--out FILE")?;
    let source = std::fs::read_to_string(std::path::Path::new(&dir).join("main.js"))
        .map_err(|e| format!("{dir}/main.js: {e}"))?;
    let data: Value =
        serde_json::from_slice(&std::fs::read(&data).map_err(|e| format!("{data}: {e}"))?)
            .map_err(|e| format!("{data}: {e}"))?;
    let mut panel = Panel::load(&source, Limits::default()).map_err(|e| e.to_string())?;
    let tree = panel.render().map_err(|e| e.to_string())?;
    let node = find_rows(&tree).ok_or("the panel's tree has no List or DataTable")?;
    let rows = Rows::of(node)?.expect("a List or DataTable");
    let columns = rows
        .columns
        .iter()
        .map(|name| {
            data["columns"][name]
                .as_array()
                .ok_or_else(|| format!("the data has no column {name}"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let count = columns.iter().map(|c| c.len()).min().unwrap_or(0);
    let mut shown = Vec::with_capacity(frames);
    for frame in 0..frames {
        let calls = panel.calls();
        let started = Instant::now();
        let window = rows.window(count, (frame + 1) as f64 * step);
        let built: Vec<Value> = (window.first..window.end)
            .map(|index| {
                json!({
                    "index": index,
                    "top": window.top + (index - window.first) as f64 * rows.row_height,
                    "cells": columns.iter().map(|c| c[index].clone()).collect::<Vec<_>>(),
                })
            })
            .collect();
        let frame_ns = (started.elapsed().as_nanos() as u64).max(1);
        shown.push(json!({
            "firstRow": window.first,
            "rows": built,
            "scriptCalls": panel.calls() - calls,
            "frameNs": frame_ns,
        }));
    }
    let report = json!({ "rowCount": count, "frames": shown });
    std::fs::write(&out, report.to_string()).map_err(|e| format!("{out}: {e}"))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        Some("bench") => bench(&args[1..]),
        Some("scroll") => scroll(&args[1..]),
        _ => Err(
            "deep-panel-runtime bench --panel DIR --panels K --warmup W --updates U --out FILE\ndeep-panel-runtime scroll --panel DIR --data FILE --frames N --step POINTS --out FILE"
                .into(),
        ),
    };
    if let Err(reason) = result {
        eprintln!("{reason}");
        std::process::exit(1);
    }
}
