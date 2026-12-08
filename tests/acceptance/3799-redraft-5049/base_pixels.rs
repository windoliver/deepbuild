#[allow(dead_code)]
#[path = "operator_run.rs"]
mod operator_run;

use deep_canvas_effects::fx;
use operator_run::{
    finite_mask, fnv1a, hash_of_pixels_where, mask_hex, run_operator, seeded_premultiplied_image,
    Seeded,
};
use serde_json::{json, Map, Value};

const BASE: &str = "d80cb44772e1921670629031d2a2628f66139e7d";
const DRAWN_SETS: usize = 16;
const DEFAULTS_SEED: u32 = 7;
const SPLINE_POINTS: u64 = 16;

fn spline_params(graph: &Value) -> Vec<String> {
    graph["steps"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, s)| s["op"] == "spline@1")
        .filter_map(|(_, s)| s["params"]["points"].as_str().map(str::to_string))
        .collect()
}

fn lanes_of(ty: &str) -> (usize, bool) {
    let integer = ty.contains("u32");
    let lanes = match ty {
        t if t.starts_with("mat4x4") => 16,
        t if t.starts_with("vec2") => 2,
        t if t.starts_with("vec3") => 3,
        t if t.starts_with("vec4") => 4,
        _ => 1,
    };
    (lanes, integer)
}

fn draw_in(rng: &mut Seeded, lo: f64, hi: f64, integer: bool) -> Value {
    if integer {
        let (lo, hi) = (lo as u64, hi as u64);
        json!(lo + rng.next_u64() % (hi - lo + 1))
    } else {
        json!(lo + (hi - lo) * rng.unit())
    }
}

fn draw_bounds(rng: &mut Seeded) -> Value {
    let side = |rng: &mut Seeded| 1.0 / 64.0 + (1.0 - 1.0 / 64.0) * rng.unit();
    let (w, h) = (side(rng), side(rng));
    let (x, y) = (rng.unit() * (1.0 - w), rng.unit() * (1.0 - h));
    json!([x, y, w, h])
}

fn draw_rising_points(rng: &mut Seeded, lo: f64, hi: f64) -> Value {
    let count = 2 + (rng.next_u64() % (SPLINE_POINTS - 1)) as usize;
    loop {
        let mut xs: Vec<f64> = (0..count).map(|_| lo + (hi - lo) * rng.unit()).collect();
        xs.sort_by(f64::total_cmp);
        if xs.windows(2).all(|w| w[0] < w[1]) {
            return Value::Array(
                xs.into_iter()
                    .map(|x| json!([x, lo + (hi - lo) * rng.unit()]))
                    .collect(),
            );
        }
    }
}

fn draw_param(rng: &mut Seeded, name: &str, input: &Value, splines: &[String]) -> Value {
    let ty = input["type"].as_str().unwrap_or_default();
    let lo = input["range"][0].as_f64().expect("a declared range");
    let hi = input["range"][1].as_f64().expect("a declared range");
    if name == "bounds" {
        return draw_bounds(rng);
    }
    if splines.iter().any(|s| s == name) {
        return draw_rising_points(rng, lo, hi);
    }
    if let Some(points) = ty
        .strip_prefix("array<vec2<f32>, ")
        .and_then(|n| n.trim_end_matches('>').parse::<usize>().ok())
    {
        return Value::Array(
            (0..points)
                .map(|_| json!([draw_in(rng, lo, hi, false), draw_in(rng, lo, hi, false)]))
                .collect(),
        );
    }
    match lanes_of(ty) {
        (1, integer) => draw_in(rng, lo, hi, integer),
        (lanes, integer) => Value::Array((0..lanes).map(|_| draw_in(rng, lo, hi, integer)).collect()),
    }
}

fn param_inputs(graph: &Value) -> Vec<(String, Value)> {
    graph["inputs"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, i)| Some((i["from"]["param"].as_str()?.to_string(), i.clone())))
        .collect()
}

fn defaults_of(graph: &Value) -> Map<String, Value> {
    param_inputs(graph)
        .into_iter()
        .map(|(name, input)| (name, input["default"].clone()))
        .collect()
}

fn drawn_set(rng: &mut Seeded, graph: &Value) -> Map<String, Value> {
    let splines = spline_params(graph);
    param_inputs(graph)
        .into_iter()
        .map(|(name, input)| {
            let v = draw_param(rng, &name, &input, &splines);
            (name, v)
        })
        .collect()
}

fn main() {
    let src = seeded_premultiplied_image();
    let out = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../tests/acceptance/3799-redraft-5049/base_pixels.json");
    let mut lines = Vec::new();
    for n in fx::library() {
        let mut rng = Seeded::new(fnv1a(n.name.bytes()));
        let mut sets = vec![(defaults_of(&n.graph), DEFAULTS_SEED)];
        for _ in 0..DRAWN_SETS {
            let params = drawn_set(&mut rng, &n.graph);
            sets.push((params, rng.next_u64() as u32));
        }
        let recorded: Vec<Value> = sets
            .into_iter()
            .enumerate()
            .map(|(i, (params, seed))| {
                let img = run_operator(&n.graph, &params, seed, &src)
                    .unwrap_or_else(|e| panic!("{} set {i}: {e}", n.name));
                let mask = finite_mask(&img);
                json!({
                    "params": params,
                    "seed": seed,
                    "finite": mask_hex(&mask),
                    "hash": hash_of_pixels_where(&img, &mask),
                })
            })
            .collect();
        let finite: usize = recorded
            .iter()
            .map(|r| operator_run::mask_from_hex(r["finite"].as_str().unwrap()).iter().filter(|&&f| f).count())
            .sum();
        println!(
            "{} sets {} finite_pixels {} of {}",
            n.name,
            recorded.len(),
            finite,
            recorded.len() * (operator_run::SIDE * operator_run::SIDE) as usize
        );
        lines.push(format!(
            "{}: {}",
            serde_json::to_string(&n.name).unwrap(),
            serde_json::to_string(&recorded).unwrap()
        ));
    }
    let body = format!(
        "{{\"base\": \"{BASE}\", \"operators\": {{\n{}\n}}}}\n",
        lines.join(",\n")
    );
    std::fs::write(&out, body).expect("writes the base pixels");
    println!("recorded {} operators at {BASE}", lines.len());
}
