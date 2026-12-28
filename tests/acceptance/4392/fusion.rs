use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_effects::check::{read_and_check, Checked};
use deep_canvas_effects::fusion;
use deep_canvas_effects::interp::{self, Env, Image};
use deep_canvas_effects::values::{self, Verdict};
use deep_effects_render::compile;
use serde_json::{json, Value};

const MODES: [&str; 4] = ["over", "add", "multiply", "screen"];

fn frame_color() -> Value {
    json!({"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}})
}

fn pixel_pass(id: &str, body: Value, blend: &str) -> Value {
    let mut steps = json!({
        "px": {"op": "pixel@1", "args": {}},
        "c": {"op": "load@1", "args": {"tex": "src", "ixy": "px"}},
        "rgb_r": {"op": "split@1", "args": {"x": "c", "pick": "x"}},
        "rgb_g": {"op": "split@1", "args": {"x": "c", "pick": "y"}},
        "rgb_b": {"op": "split@1", "args": {"x": "c", "pick": "z"}},
        "rgb": {"op": "compose@1", "args": {"x": "rgb_r", "y": "rgb_g", "z": "rgb_b"}},
        "ca": {"op": "split@1", "args": {"x": "c", "pick": "w"}},
        "o_r": {"op": "split@1", "args": {"x": "res", "pick": "x"}},
        "o_g": {"op": "split@1", "args": {"x": "res", "pick": "y"}},
        "o_b": {"op": "split@1", "args": {"x": "res", "pick": "z"}},
        "out": {"op": "compose@1", "args": {"x": "o_r", "y": "o_g", "z": "o_b", "w": "oa"}},
    });
    for (k, v) in body.as_object().expect("a body is an object") {
        steps[k] = v.clone();
    }
    json!({
        "id": id, "kind": "pass", "origin": "composed",
        "about": "A #4392 acceptance fixture: a pixel-wise pass over the frame's color.",
        "inputs": {"src": frame_color()},
        "steps": steps,
        "outputs": {"color": "out", "blend": blend},
        "cost": {"ns_per_px": 0.1}, "resolution": "full", "chain": "effects", "order": "a0", "fallback": "look",
    })
}

fn tint_pass(id: &str, blend: &str) -> Value {
    pixel_pass(
        id,
        json!({
            "ha": {"op": "mul@1", "args": {"a": "ca", "b": 0.5}},
            "oa": {"op": "add@1", "args": {"a": "ha", "b": 0.25}},
            "g": {"op": "mul@1", "args": {"a": "rgb", "b": 0.8}},
            "g2": {"op": "add@1", "args": {"a": "g", "b": 0.1}},
            "res": {"op": "mul@1", "args": {"a": "g2", "b": "oa"}},
        }),
        blend,
    )
}

fn grade_pass(id: &str) -> Value {
    pixel_pass(
        id,
        json!({
            "sq": {"op": "mul@1", "args": {"a": "rgb", "b": "rgb"}},
            "s2": {"op": "mul@1", "args": {"a": "sq", "b": 0.9}},
            "res": {"op": "add@1", "args": {"a": "s2", "b": 0.05}},
            "oa": {"op": "add@1", "args": {"a": "ca", "b": 0.0}},
        }),
        "replace",
    )
}

fn frame() -> Image {
    let colors: [[f64; 4]; 6] = [
        [0.2, 0.4, 0.6, 1.0],
        [0.9, 0.05, 0.3, 1.0],
        [0.3, 0.12, 0.45, 0.6],
        [0.05, 0.25, 0.1, 0.3],
        [0.0, 0.0, 0.0, 0.0],
        [0.7, 0.7, 0.7, 0.85],
    ];
    let mut img = Image::new(3, 2);
    img.px = colors.to_vec();
    img
}

fn checked(g: &Value, what: &str) -> Checked {
    read_and_check(g).unwrap_or_else(|issues| panic!("{what} passes the check: {issues:?}"))
}

fn run_pass(c: &Checked, src: &Image) -> Image {
    let textures: BTreeMap<String, &Image> = c.textures.iter().map(|n| (n.clone(), src)).collect();
    let env = Env {
        t: 0.0,
        seed: 7,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs: interp::inputs(c, &BTreeMap::new(), &BTreeMap::new()),
        textures,
        normals: [[0.0; 3]; 3],
    };
    interp::pass(c, &env, [src.w, src.h]).expect("the CPU reference runs the pass")
}

fn hardware_blend(mode: &str, s: [f64; 4], d: [f64; 4]) -> [f64; 4] {
    let mut out = [0.0; 4];
    for i in 0..4 {
        out[i] = match mode {
            "replace" => s[i],
            "over" => s[i] + d[i] * (1.0 - s[3]),
            "add" => s[i] + d[i],
            "multiply" => s[i] * d[i] + d[i] * (1.0 - s[3]),
            "screen" => s[i] + d[i] * (1.0 - s[i]),
            other => panic!("{other} is no blend"),
        };
    }
    out
}

fn written(mode: &str, pass_out: &Image, under: &Image) -> Image {
    let mut img = Image::new(under.w, under.h);
    img.px = pass_out
        .px
        .iter()
        .zip(&under.px)
        .map(|(s, d)| hardware_blend(mode, *s, *d))
        .collect();
    img
}

fn blend_of(g: &Value) -> String {
    g["outputs"]["blend"].as_str().unwrap_or("replace").to_string()
}

fn members(graphs: &[Value]) -> Vec<(String, Value)> {
    graphs
        .iter()
        .map(|g| (g["id"].as_str().expect("an id").to_string(), g.clone()))
        .collect()
}

fn fused(graphs: &[Value], what: &str) -> Value {
    fusion::fuse(&members(graphs)).unwrap_or_else(|| panic!("fusion::fuse gives one graph for {what}"))
}

fn within_one_ulp(got: f64, want: f64) -> bool {
    (got - want).abs() <= f64::from(f32::EPSILON) * want.abs().max(1.0)
}

#[test]
fn ac1_the_chain_over_add_multiply_screen_replace_fuses_into_one_run() {
    let chain: Vec<Value> = MODES
        .iter()
        .enumerate()
        .map(|(k, m)| tint_pass(&format!("p{k}_{m}"), m))
        .chain(std::iter::once(grade_pass("p4_replace")))
        .collect();
    let blends: Vec<String> = chain.iter().map(blend_of).collect();
    let runs = fusion::runs(&members(&chain), &BTreeSet::new());
    assert_eq!(
        runs,
        vec![vec![0, 1, 2, 3, 4]],
        "fusion::runs over the chain of blends {blends:?} is one run of all five passes"
    );
    let g = fused(&chain, "the chain");
    checked(&g, "the fused chain");
}

#[test]
fn ac4_each_non_replace_pass_followed_by_a_pixel_wise_pass_fuses_into_one_run() {
    let mut split = Vec::new();
    for m in MODES {
        let pair = [tint_pass("first", m), grade_pass("second")];
        let runs = fusion::runs(&members(&pair), &BTreeSet::new());
        if runs != vec![vec![0, 1]] {
            split.push(format!("{m} then replace: {runs:?}"));
        }
    }
    assert!(
        split.is_empty(),
        "fusion::runs keeps each pair in one run, but splits {}",
        split.join("; ")
    );
}

#[test]
fn ac2_each_blend_then_a_second_pass_fused_matches_the_two_passes_unfused_on_the_cpu_reference() {
    let src = frame();
    let second = grade_pass("second");
    let second_c = checked(&second, "the second pass");
    let mut off = Vec::new();
    for m in MODES {
        let first = tint_pass("first", m);
        let first_out = run_pass(&checked(&first, m), &src);
        let between = written(m, &first_out, &src);
        let want = written("replace", &run_pass(&second_c, &between), &between);
        let g = fused(&[first.clone(), second.clone()], &format!("{m} then replace"));
        let got = written(&blend_of(&g), &run_pass(&checked(&g, m), &src), &src);
        for (k, (p, q)) in got.px.iter().zip(&want.px).enumerate() {
            for i in 0..4 {
                if !within_one_ulp(p[i], q[i]) {
                    off.push(format!(
                        "{m}: pixel {k} channel {i}: fused {} vs unfused {} (source {:?})",
                        p[i], q[i], src.px[k]
                    ));
                }
            }
        }
    }
    assert!(
        off.is_empty(),
        "fused within 1 f32 ULP of unfused:\n{}",
        off.join("\n")
    );
}

#[test]
fn ac3_every_fused_graph_of_non_replace_passes_is_finite_and_compiles() {
    let mut chains: Vec<(String, Vec<Value>)> = Vec::new();
    for a in MODES {
        chains.push((format!("{a} then replace"), vec![tint_pass("first", a), grade_pass("second")]));
        for b in MODES {
            chains.push((format!("{a} then {b}"), vec![tint_pass("first", a), tint_pass("second", b)]));
        }
    }
    chains.push((
        "over, add, multiply, screen, replace".into(),
        MODES
            .iter()
            .enumerate()
            .map(|(k, m)| tint_pass(&format!("p{k}"), m))
            .chain(std::iter::once(grade_pass("p4")))
            .collect(),
    ));
    let mut bad = Vec::new();
    for (what, graphs) in &chains {
        let Some(g) = fusion::fuse(&members(graphs)) else {
            bad.push(format!("{what}: fusion::fuse gives no graph"));
            continue;
        };
        match values::verdict(&g) {
            Ok(Verdict::Proven) => {}
            Ok(Verdict::Unproven(issues)) => bad.push(format!("{what}: values.rs leaves it unproven: {issues:?}")),
            Err(issues) => bad.push(format!("{what}: the check refuses it: {issues:?}")),
        }
        if let Err(issues) = compile::compile(&g) {
            bad.push(format!("{what}: emit.rs and naga refuse it: {issues:?}"));
        }
    }
    assert!(bad.is_empty(), "{} of {} fused graphs fail:\n{}", bad.len(), chains.len(), bad.join("\n"));
}
