#[allow(dead_code)]
#[path = "operator_run.rs"]
mod operator_run;

use deep_canvas_effects::fx;
use operator_run::{hash_of_pixels_where, mask_from_hex, run_operator, seeded_premultiplied_image};
use serde_json::Value;

const PROOF: &str = "PROOF #3799.302154ad";

#[test]
fn every_fx_operator_gives_the_base_commits_pixels_bit_for_bit_where_the_base_pixel_is_finite() {
    let base: Value = serde_json::from_str(include_str!("base_pixels.json")).expect("base pixels");
    let recorded = base["operators"].as_object().expect("operators by name");
    let src = seeded_premultiplied_image();
    let library = fx::library();
    let mut differing = Vec::new();
    for n in &library {
        let Some(sets) = recorded.get(&n.name).and_then(Value::as_array) else {
            differing.push(format!("{}: no base pixels recorded", n.name));
            continue;
        };
        let (mut matched, mut finite) = (0, 0);
        for (i, set) in sets.iter().enumerate() {
            let mask = mask_from_hex(set["finite"].as_str().expect("finite mask"));
            finite += mask.iter().filter(|&&on| on).count();
            let params = set["params"].as_object().expect("params");
            let seed = set["seed"].as_u64().expect("seed") as u32;
            match run_operator(&n.graph, params, seed, &src) {
                Ok(img) if hash_of_pixels_where(&img, &mask) == set["hash"] => matched += 1,
                Ok(_) => differing.push(format!("{} set {i}: pixels differ from the base's", n.name)),
                Err(e) => differing.push(format!("{} set {i}: {e}", n.name)),
            }
        }
        println!(
            "{PROOF} {} sets {} matched {} base_finite_pixels {}",
            n.name,
            sets.len(),
            matched,
            finite
        );
    }
    for name in recorded.keys() {
        if !library.iter().any(|n| &n.name == name) {
            differing.push(format!("{name}: in the base's fx@1, not in this one"));
        }
    }
    println!(
        "{PROOF} base {} operators {} differing {}",
        base["base"].as_str().unwrap_or_default(),
        library.len(),
        differing.len()
    );
    assert!(differing.is_empty(), "{}", differing.join("\n"));
}
