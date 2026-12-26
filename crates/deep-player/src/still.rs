use std::sync::{Arc, OnceLock};

use deep_canvas::registry::Sealed;
use deep_canvas_marks::look::{self, Look};
use deep_canvas_scene3d::light::{material_maps, Texels};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::has_3d;
use deep_codecs::maps::{ready, Blocks, Role};
use deep_effects_render::frame::Effects;
use deep_gpu::device::Gpu;
use deep_scene3d_render::{draw_offscreen, Post, Renderer};
use serde_json::Value;

use crate::draw::{drawn_of, has_effects, look_asset, straight_over, Draw, Frame, Maps};
use crate::play::Played;
use crate::worn::{look_def, of_shots};

type Read<'a> = &'a dyn Fn(&str) -> Option<Vec<u8>>;

pub struct Still {
    pub rgba: Vec<u8>,
    pub on_gpu: bool,
}

fn sealed() -> Result<&'static Sealed, String> {
    // fixed: the player's sealed module set, built on first use
    static SEALED: OnceLock<Result<Sealed, String>> = OnceLock::new();
    let sealed = SEALED.get_or_init(crate::seal::sealed);
    sealed.as_ref().map_err(Clone::clone)
}

fn looks(doc: &Value, read: Read<'_>) -> Result<(Look, Look3), String> {
    let faces: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let bindings = doc.get("status_bindings").and_then(Value::as_object);
    let distance = match bindings.is_some_and(|b| !b.is_empty()) {
        true => look::Distance::Everywhere,
        false => look::Distance::WhereStatusShows,
    };
    let unfit = |code: &str| format!("{code}: look/asset");
    let name = doc.pointer("/look/asset").and_then(Value::as_str);
    let def = look_def(doc, name.unwrap_or_default(), read);
    let own = (def.as_ref().ok()).and_then(|d| look::resolve_in(d, &faces, distance).ok());
    let flat = own.unwrap_or_else(deep_canvas_marks::modules::clean);
    if !has_3d(doc) || doc.pointer("/look/asset").is_none() {
        let deep = Look3::from_roles(flat.palette("light").into_owned());
        return Ok((flat, deep));
    }
    let dressed = def.and_then(|def| deep_canvas_scene3d::dress::dress(doc, def, &faces, read));
    let dressed = dressed.map_err(unfit)?;
    Ok((flat, dressed.look))
}

fn hold_named(value: &Value, read: Read<'_>, store: &deep_images::Store) {
    match value {
        Value::String(name) if deep_images::hash_of(name).is_some() => {
            if let Some(bytes) = read(name) {
                store.hold(bytes);
            }
        }
        Value::Array(all) => all.iter().for_each(|v| hold_named(v, read, store)),
        Value::Object(all) => all.values().for_each(|v| hold_named(v, read, store)),
        _ => {}
    }
}

fn pictures(doc: &Value, read: Read<'_>) -> deep_images::Store {
    let store = deep_images::Store::memory();
    hold_named(doc, read, &store);
    store
}

fn maps(played: &Played, read: Read<'_>) -> Result<Maps, String> {
    let made = material_maps(played.document()).into_iter();
    made.map(|(map, of)| {
        let bytes = read(&of.sha).ok_or_else(|| format!("asset_missing: {map}"))?;
        let role = Role::read(of.role()).unwrap_or(Role::Data);
        let map_ready = ready(&bytes, role, of.cutoff, Blocks::None, false)
            .map_err(|e| format!("unreadable_image: {map}: {e}"))?;
        let texels = Texels {
            format: map_ready.format.into(),
            size: map_ready.size,
            mips: map_ready.mips,
            data: Arc::new(map_ready.data),
        };
        Ok((map, Arc::new(texels)))
    })
    .collect()
}

pub fn still(
    doc: &Value,
    track: &[Value],
    t: i64,
    size: [u32; 2],
    read: Read<'_>,
    gpu: fn() -> Result<Arc<Gpu>, String>,
) -> Result<Still, String> {
    let (flat, deep) = looks(doc, read)?;
    let mut played = Played::new(sealed()?, doc, track, read, flat)?;
    played.frame(t);
    if played.painted().is_none_or(|p| p.drawing.is_none()) {
        return Err(format!("the canvas refuses its marks: {}", played.issues()));
    }
    let mut draw = Draw::new(Arc::new(pictures(doc, read)));
    draw.drawn = drawn_of(look_asset(doc).and_then(read), doc);
    draw.look = Some(deep);
    draw.shots = of_shots(doc, read)?;
    let px = size.map(|v| v.clamp(1, 8192) as u16);
    if !has_3d(played.document()) && !deep_play::popup::has_spreads(played.document()) {
        let rgba = (draw.layers(&played, px, Some(played.ground), None))
            .ok_or("the canvas refuses its 2D layers")?;
        return Ok(Still {
            rgba,
            on_gpu: false,
        });
    }
    let clear = || vec![0; usize::from(px[0]) * usize::from(px[1]) * 4];
    let maps = maps(&played, read)?;
    let Some(Frame::Scene(scene, look, light, over)) = draw.scene(&played, px, &maps, None, &clear)
    else {
        return Err("the canvas refuses its 3D scene".into());
    };
    let gpu = gpu()?;
    let device = gpu.device();
    let mut renderer = Renderer::new(&device, Default::default());
    let mut effects = Effects::new(*light, Default::default());
    let post = has_effects(&effects.settings).then_some(&mut effects as &mut dyn Post);
    let mut rgba = draw_offscreen(&device, &mut renderer, &scene, &look, post)
        .ok_or("the GPU gives no frame back")?;
    deep_gpu::surface::swap_red_blue(&mut rgba);
    straight_over(&mut rgba, &over);
    for view in draw.laid {
        let mut renderer = Renderer::new(&device, Default::default());
        let mut effects = Effects::new(view.light, Default::default());
        let post = has_effects(&effects.settings).then_some(&mut effects as &mut dyn Post);
        let mut picture = draw_offscreen(&device, &mut renderer, &view.scene, &view.look, post)
            .ok_or("the GPU gives no frame back")?;
        deep_gpu::surface::swap_red_blue(&mut picture);
        let [r, g, b] = view.at.border;
        deep_canvas_scene3d::views::lay(&view.at, &picture, &mut rgba, size, [r, g, b, 255]);
    }
    Ok(Still { rgba, on_gpu: true })
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_gpu::device::Backend;
    use serde_json::json;

    #[test]
    fn a_still_of_a_notebook_page_is_ruled_and_its_strokes_are_drawn_by_hand() {
        let notebook = include_bytes!("../../deep-canvas-marks/looks/notebook_pencil.json");
        let notebook: Value = serde_json::from_slice(notebook).expect("the shipped look parses");
        let mut exact = notebook.clone();
        exact["lines"]["line"]["kind"] = json!("exact");
        let time = exact["time"].as_object_mut().expect("the look's time");
        time.remove("boil").expect("the shipped look boils");
        let sha = "c".repeat(64);
        let page = json!({"format": 1, "profile": "figure", "title": "Page",
            "description": "A stroke on a notebook page.", "size": [320, 180],
            "requires": {"modules": {"marks2d": "^1"}},
            "look": {"asset": "notebook_pencil@1"},
            "assets": {"notebook_pencil": {"sha256": sha, "license": "Apache-2.0"}},
            "layers": {"main": {"order": "a0", "writer": "author", "title": "Main"}},
            "items": {"line": {"id": "line", "kind": "path@1", "name": "Line", "order": "a1", "layer": "main",
                "params": {"d": "M 80 90 L 300 110", "paint": {"stroke": {"role": "ink", "width": 6}}}}}});
        let drawn = |look: &Value| {
            let read = |s: &str| (s == sha).then(|| look.to_string().into_bytes());
            let still = still(&page, &[], 0, [320, 180], &read, || {
                Err("a page without a 3D scene needs no GPU".into())
            });
            still.map_or_else(|why| panic!("the still is drawn: {why}"), |s| s.rgba)
        };
        let [by_hand, exact] = [&notebook, &exact].map(drawn);
        let ruled = |page: &[u8]| {
            let [rule, above] = [48, 47].map(|y| &page[(y * 320 + 200) * 4..][..4]);
            rule != above
        };
        let seen = [ruled(&by_hand), ruled(&exact), by_hand != exact];
        assert_eq!(seen, [true; 3], "a rule at 48 px on both, and a hand");
    }

    fn night_with_its_own_view_on_the_lower_half(holding: Value) -> Value {
        let mut items = json!({
            "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5],
                "target": [0, 0, 0], "view_width": 1.1, "near": 0.05, "far": 100}},
            "night": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
                "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
            "lower_half": {"kind": "overlay.view@1", "params": {"camera": "cam", "size": [1, 0.5], "anchor": "s"}}
        });
        let all = items.as_object_mut().expect("items");
        all.extend(holding.as_object().expect("items").clone());
        for (id, item) in all {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(id);
            item["layer"] = json!("main");
        }
        json!({"format": 1, "profile": "scene", "size": [64, 64], "safe": 0, "camera": "cam",
            "transport": {"span": "2s"}, "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
            "layers": {"main": {"order": "a0", "writer": "author", "title": "Main"}}, "items": items})
    }

    fn drawn_at(doc: &Value, t: i64, read: Read<'_>) -> Vec<u8> {
        let still = still(doc, &[], t, [64, 64], read, || Gpu::open(Backend::Gpu));
        still.map_or_else(|why| panic!("the still is drawn: {why}"), |s| s.rgba)
    }

    #[test]
    fn a_still_and_the_view_laid_on_it_show_particles_though_nothing_casts_a_shadow() {
        let night = |mut holding: Value| {
            holding["dark_box"] =
                json!({"kind": "mark.box@1", "params": {"size": [0.1, 0.1, 0.1]}});
            let doc = night_with_its_own_view_on_the_lower_half(holding);
            drawn_at(&doc, crate::play::FLICKS, &|_: &str| None)
        };
        let emit = json!({"count": 256, "life": 2, "emit": {"rate": 100}, "size": 6,
            "motion": {"ballistic": {"v0": [0.1, 0.5], "gravity": [0, 0, 0]}}});
        let embers = night(json!({"embers": {"kind": "particles@1", "params": emit}}));
        let empty = night(json!({}));
        let mut lit = [0; 2];
        for (i, px) in embers.as_chunks::<4>().0.iter().enumerate() {
            lit[i / 64 / 32] += usize::from(*px != empty.as_chunks::<4>().0[i]);
        }
        assert!(
            lit.iter().all(|n| *n > 50),
            "pixels lit in each half: {lit:?}"
        );
    }

    #[test]
    fn a_still_and_the_view_laid_on_it_show_the_light_of_a_lamp_whose_picture_only_the_lamp_names()
    {
        let bright_right_half = include_bytes!("../fixtures/clear-right-half-4x4.png");
        let picture = crate::play::sha256_hex(bright_right_half);
        let lit_by = |shape: Value| {
            let mut lamp = json!({"power": 2, "size": [0.6, 0.6]});
            let fields = lamp.as_object_mut().expect("params");
            fields.extend(shape.as_object().expect("fields").clone());
            night_with_its_own_view_on_the_lower_half(json!({
                "chalk": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1}},
                "wall": {"kind": "mark.box@1", "params": {"size": [2, 2, 0.02]}, "at": {"pos": [0, 0, -0.01]},
                    "material": "chalk"},
                "lamp": {"kind": "light.area@1", "params": lamp, "at": {"pos": [0, 0, 0.4]}}
            }))
        };
        let read = |sha: &str| (sha == picture).then(|| bright_right_half.to_vec());
        let halves = |doc: Value| {
            let mut above_and_in_the_view = [[0.0; 2]; 2];
            for (i, px) in drawn_at(&doc, 0, &read)
                .as_chunks::<4>()
                .0
                .iter()
                .enumerate()
            {
                above_and_in_the_view[i / 64 / 32][i % 64 / 32] += f64::from(px[1]);
            }
            above_and_in_the_view
        };
        for [left, right] in halves(lit_by(json!({}))) {
            assert!((left / right - 1.0).abs() < 0.02, "{left} {right}");
        }
        for [left, right] in halves(lit_by(json!({"emission": picture}))) {
            assert!(
                right * 1.2 < left,
                "a picture whose right half shines lights the left of the wall: {left} {right}"
            );
        }
    }
}
