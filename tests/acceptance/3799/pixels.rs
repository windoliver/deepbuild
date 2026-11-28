mod common;
mod draws;

use common::{fx_names, none};
use deep_canvas_effects::fx;
use draws::{declared_scope, hash_where, mask_of_hex, param_set, pixels, premultiplied_image, Scope, SEEDED_SETS};
use serde_json::Value;

const BASE: &str = include_str!("base-pixels.json");

#[test]
fn ac3_302154ad_every_fx_operator_gives_the_base_pixels_bit_for_bit_where_finite_at_its_defaults_and_16_seeded_sets() {
    let base: Value = serde_json::from_str(BASE).expect("the base's pixels are JSON");
    let base = base.as_object().cloned().unwrap_or_default();
    let img = premultiplied_image();
    let library = fx::library();
    let mut failures = Vec::new();
    let mut outside = Vec::new();
    let (mut sets_compared, mut pixels_compared) = (0usize, 0usize);

    for name in fx_names() {
        if !base.contains_key(&name) {
            failures.push(format!("{name} is an fx@1 operator with no base pixels to compare"));
        }
    }
    for (name, entry) in &base {
        let Some(n) = library.iter().find(|n| &n.name == name) else {
            failures.push(format!("{name} had base pixels and is no fx@1 operator now"));
            continue;
        };
        let records = entry["pixels"].as_array().cloned().unwrap_or_default();
        if records.len() as u64 != SEEDED_SETS + 1 {
            failures.push(format!("{name}'s base pixels hold {} sets, not {}", records.len(), SEEDED_SETS + 1));
            continue;
        }
        let mut compared = 0;
        for set in 0..=SEEDED_SETS {
            let params = param_set(name, entry, set);
            let shown = Value::Object(params.clone());
            match declared_scope(&n.graph, &params) {
                Scope::Inside => {}
                Scope::Outside(why) => {
                    outside.push(format!("{name} set {set}: {why}"));
                    continue;
                }
                Scope::Gone(why) => {
                    failures.push(format!("{name} set {set}: {why}"));
                    continue;
                }
            }
            let Some((mask, hash)) = records[set as usize].as_str().and_then(|r| r.split_once(':')) else {
                failures.push(format!("{name} set {set}: the base record is unreadable"));
                continue;
            };
            let mask = mask_of_hex(mask);
            match pixels(&n.graph, &params, &img) {
                Err(e) => failures.push(format!("{name} set {set} ({shown}): {e}")),
                Ok(px) => {
                    let finite = mask.iter().filter(|k| **k).count();
                    if hash_where(&px, &mask) == hash {
                        compared += 1;
                        sets_compared += 1;
                        pixels_compared += finite;
                    } else {
                        failures.push(format!(
                            "{name} set {set} ({shown}) differs from the base's pixels over the {finite} pixels the base gave finite"
                        ));
                    }
                }
            }
        }
        if compared == 0 && !failures.iter().any(|f| f.starts_with(name.as_str())) {
            failures.push(format!("{name}: no set lies inside its declared ranges now, so nothing was compared"));
        }
    }
    println!(
        "PROOF #3799.302154ad: {} operators, {sets_compared} param sets equal to the base bit for bit over {pixels_compared} finite pixels; {} sets outside today's declared ranges not compared",
        base.len(),
        outside.len()
    );
    for o in &outside {
        println!("PROOF #3799.302154ad not compared: {o}");
    }
    none(&failures, "#3799.302154ad");
}
