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

use crate::draw::{straight_over, Draw, Frame, Maps};
use crate::play::Played;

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

fn look_def(doc: &Value, read: Read<'_>) -> Result<Value, String> {
    let name = doc.pointer("/look/asset").and_then(Value::as_str);
    let id = name.and_then(|n| n.split('@').next()).unwrap_or_default();
    let sha = doc.pointer(&format!("/assets/{id}/sha256"));
    let bytes = (sha.and_then(Value::as_str).and_then(read)).ok_or("asset_missing: look/asset")?;
    serde_json::from_slice(&bytes).map_err(|_| "bad_look: look/asset".into())
}

fn looks(doc: &Value, read: Read<'_>) -> Result<(Look, Look3), String> {
    let faces: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let bindings = doc.get("status_bindings").and_then(Value::as_object);
    let distance = match bindings.is_some_and(|b| !b.is_empty()) {
        true => look::Distance::Everywhere,
        false => look::Distance::WhereStatusShows,
    };
    let def = look_def(doc, read);
    let own = (def.as_ref().ok()).and_then(|d| look::resolve_in(d, &faces, distance).ok());
    let flat = own.unwrap_or_else(deep_canvas_marks::modules::clean);
    if !has_3d(doc) || doc.pointer("/look/asset").is_none() {
        let deep = Look3::from_roles(flat.light.clone());
        return Ok((flat, deep));
    }
    let dressed = deep_canvas_scene3d::dress::dress(doc, def?, &faces, read)
        .map_err(|code| format!("{code}: look/asset"))?;
    Ok((flat, dressed.look))
}

fn pictures(doc: &Value, read: Read<'_>) -> deep_images::Store {
    let store = deep_images::Store::memory();
    let assets = doc.get("assets").and_then(Value::as_object);
    let hashes = assets.into_iter().flatten();
    for bytes in hashes.filter_map(|(_, a)| a["sha256"].as_str().and_then(read)) {
        store.hold(bytes);
    }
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
    draw.look = Some(deep);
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
    let casts = effects.settings.shadow.is_some();
    let post = casts.then_some(&mut effects as &mut dyn Post);
    let mut rgba = draw_offscreen(&device, &mut renderer, &scene, &look, post)
        .ok_or("the GPU gives no frame back")?;
    deep_gpu::surface::swap_red_blue(&mut rgba);
    straight_over(&mut rgba, &over);
    for view in draw.laid {
        let mut renderer = Renderer::new(&device, Default::default());
        let casts = view.light.shadow.is_some();
        let mut effects = Effects::new(view.light, Default::default());
        let post = casts.then_some(&mut effects as &mut dyn Post);
        let mut picture = draw_offscreen(&device, &mut renderer, &view.scene, &view.look, post)
            .ok_or("the GPU gives no frame back")?;
        deep_gpu::surface::swap_red_blue(&mut picture);
        let [r, g, b] = view.at.border;
        deep_canvas_scene3d::views::lay(&view.at, &picture, &mut rgba, size, [r, g, b, 255]);
    }
    Ok(Still { rgba, on_gpu: true })
}
