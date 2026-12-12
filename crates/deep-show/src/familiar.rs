//! Issue #433's planted wrong programs: twins of the first-party familiar@1 pack, each one of its
//! stated conversions rewritten as the criterion's wrong program writes it, applied to the pack's
//! manifest as the store reads it, and reachable only through the scenario's `planted`. #2054's
//! twins rewrite the light recipes of a familiar-names pack that take a range and a falloff word.

use serde_json::{json, Value};

/// The pack the twins rewrite.
const FAMILIAR: &str = "deepbuild/familiar";

/// The scenario `planted` values that name a twin of familiar@1.
pub const PLANTED: &[&str] = &[
    "familiar_copies_angles",
    "familiar_copies_position",
    "familiar_widens_portrait",
    "familiar_looks_plus_z",
    "familiar_copies_spot_power",
    RANGE_DROPPED,
    FALLOFF_DRAWN,
    SPOT_INNER_SHRUNK,
    SPOT_POWER_RAW_OUTER,
    SUN_AXIS_REVERSED,
    SUN_DIAMETER_HALVED,
    SUN_LUX_AS_LUMENS,
    SUN_SOFT_ANGLE_DROPPED,
    OLD_PIN_REWRITTEN,
];

const LIGHTS_CM: &str = "deepbuild/lights_cm";
const SUN_AXIS_REVERSED: &str = "sun_axis_reversed";
const SUN_DIAMETER_HALVED: &str = "sun_diameter_halved";
const SUN_LUX_AS_LUMENS: &str = "sun_lux_as_lumens";
const SUN_SOFT_ANGLE_DROPPED: &str = "sun_soft_angle_dropped";
const OLD_PIN_REWRITTEN: &str = "old_pin_rewritten";
const SPOT_INNER_SHRUNK: &str = "spot_inner_shrunk";
const SPOT_POWER_RAW_OUTER: &str = "spot_power_raw_outer";

/// #2054: the range word accepted and passed on to nothing, so the light takes the automatic range.
const RANGE_DROPPED: &str = "range_word_dropped";
/// #2054: any falloff exponent accepted and drawn as the inverse square.
const FALLOFF_DRAWN: &str = "falloff_one_drawn";

/// `manifest` (pack `id`, its recipes inlined) rewritten as the twin `planted` names, when it is
/// familiar@1's: each recipe's lets of those names given the wrong program's expressions.
pub fn twin(planted: &str, id: &str, manifest: &mut Value) {
    if planted == RANGE_DROPPED || planted == FALLOFF_DRAWN {
        return light_twin(planted, manifest);
    }
    if planted == SPOT_INNER_SHRUNK || planted == SPOT_POWER_RAW_OUTER {
        if id == LIGHTS_CM {
            spot_cone_twin(planted, manifest);
        }
        return;
    }
    if id == LIGHTS_CM {
        return sun_twin(planted, manifest);
    }
    if id != FAMILIAR {
        return;
    }
    let lets: &[(&str, &str)] = match planted {
        // Copies the angles as written into ours, in our order.
        "familiar_copies_angles" => &[
            ("rx", "rotation[0]"),
            ("ry", "rotation[1]"),
            ("rz", "rotation[2]"),
        ],
        // Copies the position, leaving out the pivot, so the pivot lands at the position.
        "familiar_copies_position" => &[
            ("px", "position[0]"),
            ("py", "position[1]"),
            ("pz", "position[2]"),
        ],
        // Widens every camera's vertical fov by its aspect, portrait or not.
        "familiar_widens_portrait" => &[("wide", "2 * deg(atan(tan(rad(fov) / 2) * aspect))")],
        // Aims a camera along its local +Z.
        "familiar_looks_plus_z" => &[("f0", "m02"), ("f1", "m12"), ("f2", "m22")],
        // Copies a spot's power as the library counts it.
        "familiar_copies_spot_power" => &[("lm", "power >= 0 ? power : 4 * pi * intensity")],
        _ => return,
    };
    let Some(recipes) = manifest.get_mut("recipes").and_then(Value::as_object_mut) else {
        return;
    };
    for recipe in recipes.values_mut() {
        if planted == "familiar_copies_spot_power"
            && recipe.get("id").and_then(Value::as_str) != Some("familiar.spot_light")
        {
            continue;
        }
        let Some(map) = recipe.get_mut("let").and_then(Value::as_object_mut) else {
            continue;
        };
        for (name, expr) in lets {
            if let Some(v) = map.get_mut(*name) {
                *v = Value::String((*expr).to_string());
            }
        }
    }
}

/// #2054's twins, over each recipe of `manifest` with a step that makes a light: under
/// [`RANGE_DROPPED`] its steps write no `range`; under [`FALLOFF_DRAWN`] each `<word>_attenuation`
/// input takes any value, which no step reads.
fn light_twin(planted: &str, manifest: &mut Value) {
    let Some(recipes) = manifest.get_mut("recipes").and_then(Value::as_object_mut) else {
        return;
    };
    for recipe in recipes.values_mut() {
        let lights = |r: &Value| -> bool {
            r.get("steps")
                .and_then(Value::as_object)
                .is_some_and(|steps| {
                    steps
                        .values()
                        .any(|s| s["kind"].as_str().is_some_and(|k| k.starts_with("light.")))
                })
        };
        if !lights(recipe) {
            continue;
        }
        if planted == RANGE_DROPPED {
            for step in recipe["steps"]
                .as_object_mut()
                .into_iter()
                .flat_map(|s| s.values_mut())
            {
                if let Some(params) = step.get_mut("params").and_then(Value::as_object_mut) {
                    params.remove("range");
                }
            }
        } else if let Some(inputs) = recipe.get_mut("inputs").and_then(Value::as_object_mut) {
            for (_, input) in inputs
                .iter_mut()
                .filter(|(k, _)| k.ends_with("_attenuation"))
            {
                if let Some(input) = input.as_object_mut() {
                    input.remove("min");
                    input.remove("max");
                }
            }
        }
    }
}

fn spot_cone_twin(planted: &str, manifest: &mut Value) {
    let Some(recipes) = manifest.get_mut("recipes").and_then(Value::as_object_mut) else {
        return;
    };
    for recipe in recipes
        .values_mut()
        .filter(|r| r.get("let").and_then(|l| l.get("outer")).is_some())
    {
        if planted == SPOT_INNER_SHRUNK {
            recipe["let"]["outer"] = Value::String("OuterConeAngle".into());
            for step in recipe["steps"]
                .as_object_mut()
                .into_iter()
                .flat_map(|s| s.values_mut())
            {
                if let Some(inner) = step.get_mut("params").and_then(|p| p.get_mut("inner")) {
                    *inner = Value::String("min(InnerConeAngle, OuterConeAngle)".into());
                }
            }
        } else if let Some(lm) = recipe["let"].get_mut("lm") {
            let raw = lm
                .as_str()
                .unwrap_or("")
                .replace("rad(outer)", "rad(OuterConeAngle)");
            *lm = Value::String(raw);
        }
    }
}

fn sun_twin(planted: &str, manifest: &mut Value) {
    let published = manifest["version"] == "1.0.0";
    let Some(recipes) = manifest.get_mut("recipes").and_then(Value::as_object_mut) else {
        return;
    };
    for recipe in recipes.values_mut() {
        match (planted, recipe["id"].as_str()) {
            (OLD_PIN_REWRITTEN, Some("lights_cm.point_light")) if published => {
                recipe["steps"]["light"]["at"]["pos"][0] = json!("Location[1] / 100");
            }
            (SUN_SOFT_ANGLE_DROPPED, Some("lights_cm.directional_light")) => {
                recipe["inputs"]["LightSourceSoftAngle"] = json!({"type": "number", "default": 0});
                if let Some(refuses) = recipe.get_mut("refuses").and_then(Value::as_object_mut) {
                    refuses.remove("LightSourceSoftAngle");
                }
            }
            (_, Some("lights_cm.directional_light")) => {
                let lets: &[(&str, &str)] = match planted {
                    SUN_AXIS_REVERSED => &[("f0", "cp * sy"), ("f1", "-sp"), ("f2", "-cp * cy")],
                    SUN_DIAMETER_HALVED => &[("diameter", "LightSourceAngle / 2")],
                    SUN_LUX_AS_LUMENS => &[("lx", "Intensity * 4 * pi")],
                    _ => &[],
                };
                for (name, expr) in lets {
                    recipe["let"][*name] = json!(expr);
                }
            }
            _ => {}
        }
    }
}
