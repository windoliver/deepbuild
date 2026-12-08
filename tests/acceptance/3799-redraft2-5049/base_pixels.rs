mod fixture;

use deep_canvas_effects::fx::{library, Named};
use fixture::Draws;
use serde_json::{json, Map, Value};

const BASE: &str = "d80cb44772e1921670629031d2a2628f66139e7d";
const SETS_SEED: u64 = 0x3799_5049_0000_0002;
const SEEDED_SETS: usize = 16;
const DEFAULTS_FRAME_SEED: u32 = 7;
const RANGE_PAIRS: &[(&str, &str)] = &[
    ("fx.slice_shift@1", "count"),
    ("fx.slice_shift@1", "height"),
    ("fx.slice_shift@1", "shift"),
];

fn f32_in(draws: &mut Draws, lo: f64, hi: f64) -> f64 {
    loop {
        let v = f64::from((lo + draws.unit() * (hi - lo)) as f32);
        if (lo..=hi).contains(&v) {
            return v;
        }
    }
}

fn u32_in(draws: &mut Draws, lo: f64, hi: f64) -> f64 {
    let (lo, hi) = (lo as u64, hi as u64);
    (lo + draws.next_u64() % (hi - lo + 1)) as f64
}

fn lanes_in(draws: &mut Draws, count: usize, integer: bool, lo: f64, hi: f64) -> Vec<f64> {
    (0..count)
        .map(|_| match integer {
            true => u32_in(draws, lo, hi),
            false => f32_in(draws, lo, hi),
        })
        .collect()
}

fn rising_points(draws: &mut Draws, most: usize, lo: f64, hi: f64) -> Value {
    loop {
        let count = 2 + (draws.next_u64() % (most as u64 - 1)) as usize;
        let mut xs = lanes_in(draws, count, false, lo, hi);
        xs.sort_by(f64::total_cmp);
        xs.dedup();
        if xs.len() >= 2 {
            return Value::Array(
                xs.into_iter()
                    .map(|x| json!([x, f32_in(draws, lo, hi)]))
                    .collect(),
            );
        }
    }
}

fn is_spline_points(n: &Named, input: &str) -> bool {
    n.graph["steps"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, s)| s.get("params").and_then(Value::as_object))
        .flat_map(|p| p.values())
        .any(|v| v == input)
}

fn array_length(ty: &str) -> usize {
    ty.rsplit(", ")
        .next()
        .and_then(|t| t.trim_end_matches('>').parse().ok())
        .unwrap_or_else(|| panic!("{ty} names its length"))
}

fn draw_param(draws: &mut Draws, n: &Named, name: &str, input: &Value) -> Value {
    let ty = input["type"].as_str().expect("an input's type");
    let range = &input["range"];
    let (lo, hi) = (
        range[0].as_f64().expect("a range's low end"),
        range[1].as_f64().expect("a range's high end"),
    );
    if name == "bounds" {
        let place = lanes_in(draws, 2, false, lo.max(-1.0), hi.min(1.0));
        let extent = lanes_in(draws, 2, false, 1.0 / 64.0, 1.0);
        return json!([place[0], place[1], extent[0], extent[1]]);
    }
    let mut lanes = match ty {
        "f32" => lanes_in(draws, 1, false, lo, hi),
        "u32" => lanes_in(draws, 1, true, lo, hi),
        "vec2<f32>" => lanes_in(draws, 2, false, lo, hi),
        "vec3<f32>" => lanes_in(draws, 3, false, lo, hi),
        "vec4<f32>" => lanes_in(draws, 4, false, lo, hi),
        "vec2<u32>" => lanes_in(draws, 2, true, lo, hi),
        "mat4x4<f32>" => lanes_in(draws, 16, false, lo, hi),
        t if t.starts_with("array<vec2<f32>") && is_spline_points(n, name) => {
            return rising_points(draws, array_length(t), lo, hi);
        }
        t if t.starts_with("array<vec2<f32>") => {
            return Value::Array(
                (0..array_length(t))
                    .map(|_| json!(lanes_in(draws, 2, false, lo, hi)))
                    .collect(),
            );
        }
        other => panic!("{}: {name} has a type this draw doesn't know: {other}", n.name),
    };
    if RANGE_PAIRS.contains(&(n.name.as_str(), name)) {
        lanes.sort_by(f64::total_cmp);
    }
    match lanes.as_slice() {
        [one] if ty == "u32" => json!(*one as u64),
        [one] => json!(one),
        many if ty.contains("u32") => json!(many.iter().map(|v| *v as u64).collect::<Vec<_>>()),
        many => json!(many),
    }
}

fn draw_params(draws: &mut Draws, n: &Named) -> Map<String, Value> {
    n.graph["inputs"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, input)| input["from"]["param"].is_string())
        .map(|(name, input)| (name.clone(), draw_param(draws, n, name, input)))
        .collect()
}

fn mask_hex(mask: &[bool]) -> String {
    mask.chunks(4)
        .map(|c| {
            let nibble = c
                .iter()
                .enumerate()
                .fold(0u8, |acc, (i, b)| acc | (u8::from(*b) << i));
            format!("{nibble:x}")
        })
        .collect()
}

fn main() {
    let src = fixture::premultiplied_image();
    let all = vec![true; src.px.len()];
    let mut draws = Draws::new(SETS_SEED);
    let mut lines = Vec::new();
    for n in library() {
        let mut sets = vec![(Map::new(), DEFAULTS_FRAME_SEED)];
        for _ in 0..SEEDED_SETS {
            let params = draw_params(&mut draws, &n);
            sets.push((params, draws.next_u64() as u32));
        }
        let records: Vec<Value> = sets
            .into_iter()
            .map(|(params, frame_seed)| {
                let out = fixture::run_operator(&n, &params, frame_seed, &src)
                    .unwrap_or_else(|e| panic!("{} at the base: {e}", n.name));
                let mask = fixture::finite_mask(&out);
                json!({
                    "frame_seed": frame_seed,
                    "params": params,
                    "finite": mask_hex(&mask),
                    "bits": fixture::bits_hash_where(&out, &mask),
                })
            })
            .collect();
        let finite: usize = records
            .iter()
            .map(|r| {
                fixture::mask_from_hex(r["finite"].as_str().unwrap_or_default())
                    .iter()
                    .filter(|b| **b)
                    .count()
            })
            .sum();
        println!(
            "{}: {} sets, {finite} of {} pixels finite",
            n.name,
            records.len(),
            records.len() * src.px.len()
        );
        lines.push(format!(
            "{}: {}",
            json!(n.name),
            serde_json::to_string(&records).expect("records serialize")
        ));
    }
    let head = json!({
        "base": BASE,
        "side": fixture::SIDE,
        "image": fixture::bits_hash_where(&src, &all),
    });
    let text = format!(
        "{{\"head\": {head},\n\"operators\": {{\n{}\n}}}}\n",
        lines.join(",\n")
    );
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../tests/acceptance/3799-redraft2-5049/base_pixels.json"
    );
    std::fs::write(path, text).expect("writes the base's pixels");
    println!("wrote {} operators' pixels at {BASE}", lines.len());
}
