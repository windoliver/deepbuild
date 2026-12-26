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
    RANGE_AS_METRES,
    RANGE_AS_RADIUS,
    SPOT_INNER_SHRUNK,
    SPOT_POWER_RAW_OUTER,
    SUN_AXIS_REVERSED,
    SUN_DIAMETER_HALVED,
    SUN_LUX_AS_LUMENS,
    SUN_SOFT_ANGLE_DROPPED,
    OLD_PIN_REWRITTEN,
    "optics_fov_across_fitted_side",
    "optics_shift_y_by_height",
    "optics_shift_sign_reversed",
    "optics_rolled_shift_drawn",
    CAMERA_TWINS[0],
    CAMERA_TWINS[1],
    CAMERA_TWINS[2],
    CAMERA_TWINS[3],
    SCENE2D_TWINS[0],
    SCENE2D_TWINS[1],
    SCENE2D_TWINS[2],
    SCENE2D_TWINS[3],
    SCENE2D_TWINS[4],
    SCENE2D_TWINS[5],
    SCENE2D_TWINS[6],
];

const SCENE2D_TWINS: [&str; 7] = [
    "scene2d_angle_as_written",
    "scene2d_top_left_at_position",
    "scene2d_expand_dropped",
    "scene2d_full_rect_fixed",
    "scene2d_timer_target_removed",
    "scene2d_mainloop_target_removed",
    "scene2d_alias_dropped",
];

const SCENE_M: &str = "deepbuild/scene_m";
const CAMERA: &str = "scene_m.camera_3d";
const CAMERA_TWINS: [&str; 4] = [
    "camera_fov_across_wider",
    "camera_position_dropped",
    "camera_planes_auto",
    "camera_offset_dropped",
];

const LIGHTS_CM: &str = "deepbuild/lights_cm";
const SPOT_INNER_SHRUNK: &str = "spot_inner_shrunk";
const SPOT_POWER_RAW_OUTER: &str = "spot_power_raw_outer";
const SUN_RECIPE: &str = "lights_cm.directional_light";
const SUN_AXIS_REVERSED: &str = "sun_axis_reversed";
const SUN_DIAMETER_HALVED: &str = "sun_diameter_halved";
const SUN_LUX_AS_LUMENS: &str = "sun_lux_as_lumens";
const SUN_SOFT_ANGLE_DROPPED: &str = "sun_soft_angle_dropped";
const OLD_PIN_REWRITTEN: &str = "old_pin_rewritten";

/// #2054: the range word accepted and passed on to nothing, so the light takes the automatic range.
const RANGE_DROPPED: &str = "range_word_dropped";
/// #2054: any falloff exponent accepted and drawn as the inverse square.
const FALLOFF_DRAWN: &str = "falloff_one_drawn";
const RANGE_AS_METRES: &str = "attenuation_radius_copied_as_metres";
const RANGE_AS_RADIUS: &str = "attenuation_radius_in_source_radius";

/// `manifest` (pack `id`, its recipes inlined) rewritten as the twin `planted` names, when it is
/// familiar@1's: each recipe's lets of those names given the wrong program's expressions.
pub fn twin(planted: &str, id: &str, manifest: &mut Value) {
    if SCENE2D_TWINS.contains(&planted) {
        if id == SCENE_M && manifest["version"] == "1.3.0" {
            scene2d_twin(planted, manifest);
        }
        return;
    }
    if CAMERA_TWINS.contains(&planted) {
        if id == SCENE_M {
            camera_twin(planted, manifest);
        }
        return;
    }
    if [
        RANGE_DROPPED,
        FALLOFF_DRAWN,
        RANGE_AS_METRES,
        RANGE_AS_RADIUS,
    ]
    .contains(&planted)
    {
        return light_twin(planted, manifest);
    }
    if planted == SPOT_INNER_SHRUNK || planted == SPOT_POWER_RAW_OUTER {
        if id == LIGHTS_CM {
            spot_cone_twin(planted, manifest);
        }
        return;
    }
    if planted.starts_with("optics_") {
        return optics_twin(planted, id, manifest);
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

/// #2054's and #5528's twins, over each recipe of `manifest` with a step that makes a light: its
/// steps' `range` dropped, scaled by 100 or written as `radius`; under [`FALLOFF_DRAWN`] each
/// `<word>_attenuation` input takes any value, which no step reads.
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
        if planted != FALLOFF_DRAWN {
            for step in recipe["steps"]
                .as_object_mut()
                .into_iter()
                .flat_map(|s| s.values_mut())
            {
                let Some(params) = step.get_mut("params").and_then(Value::as_object_mut) else {
                    continue;
                };
                let Some(range) = params.remove("range") else {
                    continue;
                };
                match planted {
                    RANGE_AS_METRES => {
                        let scaled = format!("({}) * 100", range.as_str().unwrap_or_default());
                        params.insert("range".into(), Value::String(scaled));
                    }
                    RANGE_AS_RADIUS => {
                        params.insert("radius".into(), range);
                    }
                    _ => {}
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

fn optics_twin(planted: &str, id: &str, manifest: &mut Value) {
    if id != "deepbuild/optics" || manifest["version"] != "1.1.0" {
        return;
    }
    let lets: &[(&str, &str)] = match planted {
        "optics_fov_across_fitted_side" => &[("wide", "deg(across)")],
        "optics_shift_y_by_height" => &[("shift_down", "shift_y")],
        "optics_shift_sign_reversed" => &[
            ("shift_right", "fits_width ? shift_x : shift_x / aspect"),
            ("shift_down", "-(fits_width ? shift_y * aspect : shift_y)"),
        ],
        _ => &[("rotation_euler", "rotation_euler")],
    };
    let Some(map) = manifest
        .pointer_mut("/recipes/optics.camera@1/let")
        .and_then(Value::as_object_mut)
    else {
        return;
    };
    for (name, expr) in lets {
        map.insert((*name).to_string(), Value::String((*expr).to_string()));
    }
}

fn camera_twin(planted: &str, manifest: &mut Value) {
    let opened: &[&str] = match planted {
        "camera_fov_across_wider" => &["keep_aspect"],
        "camera_position_dropped" => &["position"],
        "camera_planes_auto" => &["near", "far"],
        _ => &[],
    };
    let rows = manifest
        .pointer_mut("/census/params")
        .and_then(Value::as_array_mut);
    for row in rows.into_iter().flatten() {
        let param = row["param"].as_str().unwrap_or_default().to_string();
        if row["name"] == "Camera3D" && opened.contains(&param.as_str()) {
            *row = json!({"name": "Camera3D", "param": param, "state": "open"});
        }
    }
    let Some(recipes) = manifest.get_mut("recipes").and_then(Value::as_object_mut) else {
        return;
    };
    for recipe in recipes.values_mut().filter(|r| r["id"] == CAMERA) {
        match planted {
            "camera_fov_across_wider" => recipe["let"]["wide"] = json!("fov"),
            "camera_position_dropped" => {
                let params = &mut recipe["steps"]["camera"]["params"];
                params["position"] = json!([0, 0, 0]);
                params["target"] = json!([0, 0, -1]);
            }
            "camera_planes_auto" => {
                if let Some(params) = recipe["steps"]["camera"]["params"].as_object_mut() {
                    params.remove("near");
                    params.remove("far");
                }
            }
            _ => {
                if let Some(input) = recipe["inputs"]["h_offset"].as_object_mut() {
                    input.remove("min");
                    input.remove("max");
                }
            }
        }
    }
}

fn sun_twin(planted: &str, manifest: &mut Value) {
    let Some(recipes) = manifest.get_mut("recipes").and_then(Value::as_object_mut) else {
        return;
    };
    let published = !recipes.values().any(|r| r["id"] == SUN_RECIPE);
    for recipe in recipes.values_mut() {
        match (planted, recipe["id"].as_str()) {
            (OLD_PIN_REWRITTEN, Some("lights_cm.point_light")) if published => {
                recipe["steps"]["light"]["at"]["pos"][0] = json!("Location[1] / 100");
            }
            (SUN_SOFT_ANGLE_DROPPED, Some(SUN_RECIPE)) => {
                recipe["inputs"]["LightSourceSoftAngle"] = json!({"type": "number", "default": 0});
                if let Some(refuses) = recipe.get_mut("refuses").and_then(Value::as_object_mut) {
                    refuses.remove("LightSourceSoftAngle");
                }
            }
            (_, Some(SUN_RECIPE)) => {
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

fn scene2d_twin(planted: &str, manifest: &mut Value) {
    let lets: &[(&str, &str)] = match planted {
        "scene2d_angle_as_written" => &[("turn", "rotation")],
        "scene2d_top_left_at_position" => &[("x0", "offset[0]"), ("y0", "offset[1]")],
        "scene2d_expand_dropped" => &[("wide", "held_w"), ("tall", "held_h")],
        "scene2d_full_rect_fixed" => &[
            ("bw", "anchor == 1 ? 1280 : size[0]"),
            ("bh", "anchor == 1 ? 720 : size[1]"),
            ("placed", "flow"),
            ("kept", "start"),
        ],
        _ => &[],
    };
    for recipe in manifest["recipes"]
        .as_object_mut()
        .into_iter()
        .flat_map(|r| r.values_mut())
    {
        for (name, expr) in lets {
            if let Some(v) = recipe.get_mut("let").and_then(|l| l.get_mut(*name)) {
                *v = json!(expr);
            }
        }
    }
    let opened: &[&str] = match planted {
        "scene2d_expand_dropped" => &["size_flags_horizontal", "size_flags_vertical"],
        "scene2d_top_left_at_position" => &["centered"],
        _ => &[],
    };
    let params = manifest
        .pointer_mut("/census/params")
        .and_then(Value::as_array_mut);
    for row in params.into_iter().flatten() {
        if row["param"].as_str().is_some_and(|p| opened.contains(&p)) {
            if let Some(r) = row.as_object_mut() {
                r.insert("state".into(), json!("open"));
                r.remove("target");
            }
        }
    }
    let word = match planted {
        "scene2d_timer_target_removed" => "Timer",
        "scene2d_mainloop_target_removed" => "MainLoop",
        "scene2d_alias_dropped" => "GridContainer",
        _ => return,
    };
    if planted == "scene2d_alias_dropped" {
        if let Some(aliases) = manifest["aliases"].as_object_mut() {
            aliases.shift_remove(word);
        }
    }
    for table in ["names", "params"] {
        let rows = manifest["census"][table].as_array_mut();
        for row in rows.into_iter().flatten().filter(|r| r["name"] == word) {
            if planted == "scene2d_alias_dropped" {
                if let Some(r) = row.as_object_mut() {
                    r.insert("state".into(), json!("open"));
                    r.remove("target");
                }
            } else if table == "names" {
                if let Some(r) = row.as_object_mut() {
                    r.remove("target");
                }
            }
        }
    }
}
