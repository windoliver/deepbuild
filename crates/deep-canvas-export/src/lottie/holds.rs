//! What Lottie 1.0.1 can't hold, item by item (Export: Lottie): each is listed in the receipt's
//! warnings as `lottie.cant_hold`, naming the item and what, never dropped silently.

use deep_canvas::document::{elements_in, entries_in, keyed_by_placements};
use deep_canvas::scope::flat_camera;
use deep_canvas_marks::drawn::is_page;
use serde_json::{Map, Value};

use super::Warning;

/// The item kinds the writer draws: 2D items, groups, masks, mattes and text as glyph outlines.
pub const DRAWN: [&str; 4] = ["rect@1", "circle@1", "path@1", "star@1"];
pub const HELD: [&str; 6] = [
    "group@1", "mask@1", "matte@1", "text@1", "image@1", "frame@1",
];

/// Lottie's blend modes by our name: its sixteen (0 to 15) and add (16), and hard mix (17).
pub fn blend_mode(name: &str) -> Option<u8> {
    let mut lottie = deep_canvas::blend::MODES[..17].iter().chain(&["hard_mix"]);
    lottie.position(|n| *n == name).map(|i| i as u8)
}

/// Every item a frame shows and every document part that the writer can't hold, once each.
pub fn listed(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    unseen: impl Fn(&str) -> bool,
) -> Vec<Warning> {
    let mut out = Vec::new();
    // Sound: strips, emitters, sounds, buses and their processors.
    for key in ["strips", "emitters", "sounds", "buses", "spawns"] {
        if let Some(Value::Object(m)) = doc.get(key) {
            for id in m.keys() {
                out.push(Warning::cant_hold(
                    id,
                    format!("sound: Lottie holds no {}", key.trim_end_matches('s')),
                    format!("{key}/{id}"),
                ));
            }
        }
    }
    // A drawn look draws every mark through its drawn pass.
    if super::pointer(doc, "/look/drawn").is_some_and(|v| !v.is_null()) {
        out.push(Warning::cant_hold(
            "look",
            "a drawn look: Lottie draws no drawn pass".into(),
            "look/drawn".into(),
        ));
    }
    for (id, item) in items {
        if unseen(id) {
            continue;
        }
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
        let mut cant = |what: &str, at: &str| {
            out.push(Warning::cant_hold(
                id,
                what.into(),
                format!("items/{id}/{at}"),
            ));
        };
        // A composed pass draws nothing itself: the group that runs it is listed, naming it.
        if kind.ends_with(".pass@1") || kind == "pass@1" {
            continue;
        }
        if kind == "camera@1" {
            if !frames_document(doc, items, id) {
                cant(
                    "a camera that moves, turns or zooms: Lottie draws the frame as it is",
                    "params",
                );
            }
            continue;
        }
        if !DRAWN.contains(&kind) && !HELD.contains(&kind) {
            let what = if kind.starts_with("mark.")
                || kind.starts_with("mesh")
                || kind.starts_with("instance")
            {
                format!("3D: a {kind} item; Lottie holds 2D shapes, groups and glyph outlines only")
            } else {
                format!("a {kind} item: Lottie holds 2D shapes, groups and glyph outlines only")
            };
            cant(&what, "kind");
            continue;
        }
        let p = item.get("params").and_then(Value::as_object);
        let Some(p) = p else { continue };
        // 3D: a turn about x or y, or a depth.
        if let Some(at) = item.get("at") {
            let rot = at.get("rot").and_then(Value::as_array);
            let tilted = rot.is_some_and(|r| {
                r.len() >= 2 && r[..2].iter().any(|v| v.as_f64().unwrap_or(0.0) != 0.0)
            });
            if tilted {
                cant("3D: a turn about x or y", "at/rot");
            }
        }
        // Passes and backdrops on a group; operators anywhere.
        if let Some(passes) = p
            .get("passes")
            .and_then(Value::as_array)
            .filter(|a| !a.is_empty())
        {
            let ops: Vec<String> = passes
                .iter()
                .map(|x| {
                    let op = x.get("op").and_then(Value::as_str).unwrap_or("pass");
                    // A pass named by a composed pass item names that item's kind too.
                    match items
                        .get(op)
                        .and_then(|i| i.get("kind"))
                        .and_then(Value::as_str)
                    {
                        Some(k) => format!("{op} ({k}, the {op}@1 pass)"),
                        None => op.to_string(),
                    }
                })
                .collect();
            cant(
                &format!("passes: {}; Lottie draws no pass", ops.join(", ")),
                "params/passes",
            );
        }
        if p.get("backdrop")
            .is_some_and(|v| !v.is_null() && v != &Value::Bool(false))
        {
            cant("a backdrop pass: Lottie draws no pass", "params/backdrop");
        }
        if p.get("operators").is_some() {
            cant("operators: Lottie holds no operator", "params/operators");
        }
        if p.get("inset").is_some() || p.get("insets").is_some() {
            cant("an inset: Lottie holds no inset", "params/inset");
        }
        if let Some(b) = p.get("blend").and_then(Value::as_str) {
            if blend_mode(b).is_none() {
                cant(
                    &format!("blend mode {b}: past Lottie's sixteen and add"),
                    "params/blend",
                );
            }
        }
        match kind {
            "mask@1" => mask(p, &mut cant),
            "matte@1" => {
                let luma = matches!(
                    p.get("mode").and_then(Value::as_str),
                    Some("luma" | "luma_inverted")
                );
                if luma && p.get("luma").and_then(Value::as_str) != Some("encoded") {
                    cant("a luma matte taken in linear light: Lottie players take luma on encoded values", "params/luma");
                }
                if p.get("resolution")
                    .and_then(Value::as_str)
                    .is_some_and(|r| r != "full")
                {
                    cant("a half-resolution matte", "params/resolution");
                }
            }
            _ => {}
        }
        if let Some(Value::Object(paint)) = p.get("paint") {
            paints(paint, &mut cant);
        }
        for (k, h) in elements_in(p.get("halo")).enumerate() {
            if h.get("blur").and_then(Value::as_f64).unwrap_or(0.0) > 0.0 {
                cant(
                    "a blurred halo: Lottie draws no blur",
                    &format!("params/halo/{k}/blur"),
                );
            }
        }
    }
    out
}

fn mask(p: &Map<String, Value>, cant: &mut dyn FnMut(&str, &str)) {
    if p.get("combine").and_then(Value::as_str) == Some("difference") {
        cant("a difference mask", "params/combine");
    }
    if p.get("feather").and_then(Value::as_f64).unwrap_or(0.0) != 0.0 {
        cant("a feathered mask", "params/feather");
    }
    if p.get("expand").and_then(Value::as_f64).unwrap_or(0.0) != 0.0 {
        cant("an expanded mask", "params/expand");
    }
    if matches!(
        p.get("mode").and_then(Value::as_str),
        Some("alpha" | "luminance")
    ) {
        cant("a mask that takes coverage from its paint", "params/mode");
    }
}

fn paints(paint: &Map<String, Value>, cant: &mut dyn FnMut(&str, &str)) {
    for (key, what) in [("glow", "a glow"), ("bevel", "a bevel"), ("satin", "satin")] {
        if paint.get(key).is_some_and(|v| !v.is_null()) {
            cant(
                &format!("{what}: Lottie draws no blur or lighting"),
                &format!("params/paint/{key}"),
            );
        }
    }
    if let Some(s) = paint.get("shade").and_then(Value::as_object) {
        let what = if s.get("kind").and_then(Value::as_str) == Some("inner") {
            "an inner shade"
        } else {
            "a shade"
        };
        cant(
            &format!("{what}: Lottie draws no lighting"),
            "params/paint/shade",
        );
    }
    if let Some(d) = paint.get("drop").and_then(Value::as_object) {
        if d.get("blur").and_then(Value::as_f64).unwrap_or(0.0) > 0.0 {
            cant(
                "a blurred drop: Lottie draws no blur",
                "params/paint/drop/blur",
            );
        }
    }
    for slot in ["fill", "stroke"] {
        let Some(Value::Object(s)) = paint.get(slot) else {
            continue;
        };
        if s.contains_key("noise") || s.contains_key("dither") {
            cant(
                &format!("a noise {slot}: Lottie fills with colors and gradients only"),
                &format!("params/paint/{slot}"),
            );
        }
        if let Some(g) = s.get("gradient").and_then(Value::as_object) {
            let kind = g.get("kind").and_then(Value::as_str).unwrap_or("linear");
            if !matches!(kind, "linear" | "radial") {
                cant(
                    &format!("a {kind} gradient: Lottie has linear and radial"),
                    &format!("params/paint/{slot}/gradient"),
                );
            }
        }
        if s.contains_key("dash") {
            cant(
                &format!(
                    "fitted dashes on a {slot}: Lottie's dashes don't fit a count to each sub-path"
                ),
                &format!("params/paint/{slot}/dash"),
            );
        }
        for shape in ["taper", "wave"] {
            if s.contains_key(shape) {
                cant(
                    &format!("a stroke {shape}: Lottie strokes have one width"),
                    &format!("params/paint/{slot}/{shape}"),
                );
            }
        }
    }
}

/// Whether a camera only frames the document: it gives a flat page no view, or is orthographic,
/// aimed at its centre, as wide as it is and unkeyed, so the file's frame is what it shows.
fn frames_document(doc: &Map<String, Value>, items: &Map<String, Value>, id: &str) -> bool {
    let Some(p) = items.get(id).and_then(|c| c.get("params")?.as_object()) else {
        return false;
    };
    if is_page(items) && flat_camera(p).is_none() {
        return !can_get_a_flat_view(doc, id, p);
    }
    let size: Vec<f64> = elements_in(doc.get("size"))
        .filter_map(Value::as_f64)
        .collect();
    let [w, h] = size[..] else { return false };
    let target: Vec<f64> = elements_in(p.get("target"))
        .filter_map(Value::as_f64)
        .collect();
    let keyed = doc
        .get("channels")
        .and_then(Value::as_object)
        .is_some_and(|c| {
            c.values().any(|ch| {
                ch.get("target")
                    .and_then(Value::as_str)
                    .is_some_and(|t| t.starts_with(&format!("items/{id}/")))
            })
        });
    p.get("projection")
        .and_then(Value::as_str)
        .is_some_and(|x| x == "orthographic")
        && target.len() >= 2
        && (target[0] - w / 2.0).abs() < 1e-9
        && (target[1] - h / 2.0).abs() < 1e-9
        && p.get("view_width")
            .and_then(Value::as_f64)
            .is_none_or(|v| (v - w).abs() < 1e-9)
        && !keyed
}

const WRITERS: [&str; 4] = ["channels", "controls", "drivers", "shots"];

fn can_get_a_flat_view(doc: &Map<String, Value>, id: &str, params: &Map<String, Value>) -> bool {
    let placed = keyed_by_placements(doc.get("clips"), doc.get("placements"));
    ["projection", "target", "view_width"].iter().all(|field| {
        let held = params.get(*field);
        let suits = match *field {
            "projection" => held.is_some_and(|p| p == "orthographic"),
            "view_width" => held.and_then(Value::as_f64).is_some_and(|w| w > 0.0),
            _ => held.is_some(),
        };
        let path = format!("items/{id}/params/{field}");
        let writes = |text: &str| {
            let part = text.trim_start_matches('/').strip_prefix(&path);
            part.is_some_and(|part| part.is_empty() || part.starts_with('/'))
        };
        let written = || {
            WRITERS.iter().any(|section| {
                let by_id = *section == "shots" && *field != "projection";
                let named = |text: &str| writes(text) || (by_id && text == id);
                doc.get(*section).is_some_and(|held| names(held, &named))
            })
        };
        suits || placed.contains(&[id, "params", *field]) || written() || patched(doc, id, &writes)
    })
}

fn patched(doc: &Map<String, Value>, id: &str, writes: &dyn Fn(&str) -> bool) -> bool {
    let sets = entries_in(doc.get("variants"));
    let options = sets.flat_map(|(_, set)| elements_in(set.get("options")));
    let mut ops = options.flat_map(|option| elements_in(option.get("patch")));
    ops.any(|op| {
        let path = op.get("path").and_then(Value::as_str);
        let created = op.pointer("/item/id").and_then(Value::as_str);
        path.is_some_and(writes) || created == Some(id)
    })
}

fn names(held: &Value, named: &dyn Fn(&str) -> bool) -> bool {
    match held {
        Value::String(text) => named(text),
        Value::Array(list) => list.iter().any(|held| names(held, named)),
        Value::Object(fields) => fields.iter().any(|(k, held)| named(k) || names(held, named)),
        _ => false,
    }
}
