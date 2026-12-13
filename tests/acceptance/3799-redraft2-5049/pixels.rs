mod fixture;

use deep_canvas_effects::fx::library;
use serde_json::{Map, Value};

const BASE_PIXELS: &str = include_str!("base_pixels.json");

#[test]
fn every_fx_operator_gives_the_base_commits_pixels_bit_for_bit_wherever_the_base_was_finite() {
    let base: Value = serde_json::from_str(BASE_PIXELS).expect("the base's pixels are JSON");
    let src = fixture::premultiplied_image();
    let all = vec![true; src.px.len()];
    assert_eq!(
        fixture::bits_hash_where(&src, &all),
        base["head"]["image"].as_str().unwrap_or_default(),
        "the seeded 16 x 16 premultiplied image differs from the one the base's pixels were drawn over"
    );
    let operators = base["operators"].as_object().expect("the base's operators");
    let head = library();
    let mut differing: Vec<String> = Vec::new();
    let (mut runs, mut compared, mut skipped) = (0usize, 0usize, 0usize);
    for (name, sets) in operators {
        let Some(n) = head.iter().find(|n| &n.name == name) else {
            println!("PROOF #3799.302154ad {name}: missing from fx@1");
            differing.push(format!("{name}: missing from fx@1"));
            continue;
        };
        let sets = sets.as_array().expect("an operator's sets");
        let mut wrong = Vec::new();
        let (mut finite, mut equal_sets) = (0usize, 0usize);
        for (k, set) in sets.iter().enumerate() {
            runs += 1;
            let params: Map<String, Value> = set["params"].as_object().cloned().unwrap_or_default();
            let frame_seed = set["frame_seed"].as_u64().expect("a frame seed") as u32;
            let mask = fixture::mask_from_hex(set["finite"].as_str().expect("a finite mask"));
            let base_finite = mask.iter().filter(|b| **b).count();
            finite += base_finite;
            skipped += mask.len() - base_finite;
            match fixture::run_operator(n, &params, frame_seed, &src) {
                Ok(out) => {
                    let still_finite = fixture::finite_mask(&out)
                        .iter()
                        .zip(&mask)
                        .filter(|(now, was)| **now && **was)
                        .count();
                    if fixture::bits_hash_where(&out, &mask) == set["bits"].as_str().unwrap_or_default() {
                        equal_sets += 1;
                    } else {
                        wrong.push(format!(
                            "set {k} ({}): pixels differ from the base's, {still_finite} of {base_finite} base-finite pixels still finite",
                            if k == 0 { "defaults" } else { "seeded" }
                        ));
                    }
                }
                Err(e) => wrong.push(format!("set {k}: {e}")),
            }
        }
        compared += finite;
        println!(
            "PROOF #3799.302154ad {name}: {equal_sets} of {} sets (defaults + {} seeded) equal bit for bit over {finite} base-finite pixels",
            sets.len(),
            sets.len().saturating_sub(1)
        );
        if !wrong.is_empty() {
            differing.push(format!("{name}: {}", wrong.join("; ")));
        }
    }
    for n in head.iter().filter(|n| !operators.contains_key(&n.name)) {
        println!("PROOF #3799.302154ad {}: not in the base's fx@1, no base pixels", n.name);
    }
    println!(
        "PROOF #3799.302154ad CPU reference against {}: {} operators, {runs} runs, {compared} base-finite pixels compared, {skipped} base non-finite pixels left out, {} operators differ",
        base["head"]["base"].as_str().unwrap_or_default(),
        operators.len(),
        differing.len()
    );
    assert!(
        differing.is_empty(),
        "fx@1 operators whose CPU reference pixels differ from the base's:\n{}",
        differing.join("\n")
    );
}
