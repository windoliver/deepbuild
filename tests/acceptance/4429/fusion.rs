use std::collections::BTreeSet;

use deep_canvas_effects::check::read_and_check;
use deep_canvas_effects::fusion;
use deep_effects_render::compile;
use serde_json::{json, Value};

const AC3: &str = "AC3 #4429.9ed70f0e";
const CHAIN: &str = include_str!("chain.json");

fn post_chain() -> Vec<(String, Value)> {
    let chain: Value = serde_json::from_str(CHAIN).expect("chain.json reads");
    let passes = chain["passes"].as_array().expect("chain.json lists its passes");
    passes
        .iter()
        .enumerate()
        .map(|(k, p)| {
            let id = p["id"].as_str().expect("a pass has an id").to_string();
            let mut steps = chain["frame"].clone();
            for (name, step) in p["steps"].as_object().expect("a pass has steps") {
                steps[name] = step.clone();
            }
            let mut inputs = json!({"src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}}});
            if p["depth"] == true {
                inputs["depth"] = json!({"type": "depth", "from": {"texture": {"target": {"op": "core", "output": "depth"}}}});
            }
            let graph = json!({
                "id": id, "kind": "pass", "origin": "composed",
                "about": format!("The #4429 post chain's {id}."),
                "inputs": inputs, "steps": steps,
                "outputs": {"color": "out", "blend": p["blend"].clone()},
                "cost": {"ns_per_px": 0.1}, "resolution": "full", "chain": "effects", "order": format!("a{k}"), "fallback": "look",
            });
            (id, graph)
        })
        .collect()
}

#[test]
fn ac3_the_five_operator_post_chain_fuses_into_at_most_two_runs_whose_fused_graphs_check_and_compile() {
    let chain = post_chain();
    let names: Vec<&str> = chain.iter().map(|(id, _)| id.as_str()).collect();
    assert_eq!(names, ["grade", "film_grain", "vignette", "bloom_composite", "depth_ink_outline"], "{AC3}: the chain's five operators in order");
    for (id, g) in &chain {
        read_and_check(g).unwrap_or_else(|issues| panic!("{AC3}: {id} alone passes the check: {issues:?}"));
        compile::compile(g).unwrap_or_else(|issues| panic!("{AC3}: {id} alone compiles: {issues:?}"));
    }
    let runs = fusion::runs(&chain, &BTreeSet::new());
    let named: Vec<Vec<&str>> = runs.iter().map(|r| r.iter().map(|&k| names[k]).collect()).collect();
    assert!(runs.len() <= 2, "{AC3}: fusion::runs gives {} full-screen passes, more than 2: {named:?}", runs.len());
    let mut bad = Vec::new();
    for run in runs.iter().filter(|r| r.len() > 1) {
        let members: Vec<(String, Value)> = run.iter().map(|&k| chain[k].clone()).collect();
        let what: Vec<&str> = run.iter().map(|&k| names[k]).collect();
        let Some(g) = fusion::fuse(&members) else {
            bad.push(format!("{what:?}: fusion::fuse gives no graph for a run fusion::runs made"));
            continue;
        };
        if let Err(issues) = read_and_check(&g) {
            bad.push(format!("{what:?}: the fused graph fails the check: {issues:?}"));
        }
        if let Err(issues) = compile::compile(&g) {
            bad.push(format!("{what:?}: the fused graph doesn't compile: {issues:?}"));
        }
    }
    assert!(bad.is_empty(), "{AC3}: runs {named:?}:\n  {}", bad.join("\n  "));
}
