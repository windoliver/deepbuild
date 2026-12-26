//! #506: what `view3d` draws an inset's content and an overlay's 2D frame with. Each picture is
//! the content's 2D draw list rastered by Vello CPU, its images read from a store of the call's
//! assets, premultiplied as drawn and converted once to the straight alpha every map holds
//! ([`straight`]); a picture is made again only when its key changes.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use deep_canvas_marks::scene::{self, Palette, Record, Type};
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Scene;
use serde_json::{Map, Value};

use crate::refusal::Refusal;
use crate::refused;
use crate::regions::{Key, Named};
use crate::view3d_args::Args;
use crate::window::{OverlayPicture, RenderImage};

/// The one conversion from the raster's premultiplied render to straight alpha (#506): each
/// pixel's color over its alpha, a transparent one black.
pub fn straight(rgba: &mut [u8]) {
    for p in rgba.as_chunks_mut::<4>().0 {
        let a = u32::from(p[3]);
        if a == 0 {
            p[..3].fill(0);
        } else if a < 255 {
            for c in &mut p[..3] {
                *c = ((u32::from(*c) * 255 + a / 2) / a).min(255) as u8;
            }
        }
    }
}

/// The images a call's assets hold, as the flat store a painter reads (`<64 hex>`): a folder of
/// links, gone with the run.
struct Store(PathBuf);

impl Store {
    fn of(assets: &BTreeMap<String, PathBuf>) -> Option<Store> {
        if assets.is_empty() {
            return None;
        }
        static RUNS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = RUNS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!("deep-gpu-insets-{}-{n}", std::process::id()));
        std::fs::create_dir_all(&root).ok()?;
        let store = Store(root);
        for (sha, path) in assets.iter().filter(|(s, _)| s.len() == 64) {
            if let Ok(path) = std::path::absolute(path) {
                #[cfg(unix)]
                let _ = std::os::unix::fs::symlink(path, store.0.join(sha));
                #[cfg(windows)]
                let _ = std::fs::hard_link(&path, store.0.join(sha))
                    .or_else(|_| std::fs::copy(&path, store.0.join(sha)).map(drop));
            }
        }
        Some(store)
    }
}

impl Drop for Store {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// A run's inset pictures.
pub struct Pictures {
    kept: BTreeMap<String, (Arc<Texels>, bool)>,
    /// Each overlay frame's picture by what it draws, kept between frames.
    frames: std::cell::RefCell<BTreeMap<String, Arc<image::RgbaImage>>>,
    store: Option<Store>,
    looks: BTreeMap<Key, (Palette, Type)>,
    look: Key,
    /// #506 criterion 8's planted wrong program: the premultiplied render sampled as straight.
    as_drawn: bool,
}

impl Pictures {
    pub fn new(
        assets: &BTreeMap<String, PathBuf>,
        own: (Palette, Type),
        as_drawn: bool,
    ) -> Pictures {
        Pictures {
            kept: BTreeMap::new(),
            frames: Default::default(),
            store: Store::of(assets),
            looks: BTreeMap::from([(None, own)]),
            look: None,
            as_drawn,
        }
    }

    pub(crate) fn in_looks(
        args: &Args,
        named: &BTreeMap<String, Named>,
        as_drawn: bool,
    ) -> Pictures {
        let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
        let drawn_with = |(look, json): (&Look3, &Value)| {
            let ty = deep_canvas_marks::look::light_type(json, &bundled);
            (look.roles.clone(), ty.unwrap_or_default())
        };
        let own = drawn_with((&args.look, &args.look_json));
        let mut pictures = Pictures::new(&args.assets, own, as_drawn);
        for (name, n) in named {
            let look = drawn_with((&n.look, &n.json));
            pictures.looks.insert(Some(name.clone()), look);
        }
        pictures
    }

    fn store(&self) -> Option<&Path> {
        self.store.as_ref().map(|s| s.0.as_path())
    }

    /// A 2D document's items at `size` px, premultiplied as the raster draws them.
    pub fn draw(
        &self,
        doc: &Map<String, Value>,
        size: [u32; 2],
    ) -> Result<image::RgbaImage, Value> {
        self.draw_at(doc, size, [0.0; 2])
    }

    /// [`Pictures::draw`], every mark moved by `shift` px (a sub-pixel place).
    fn draw_at(
        &self,
        doc: &Map<String, Value>,
        size: [u32; 2],
        shift: [f64; 2],
    ) -> Result<image::RgbaImage, Value> {
        let empty = Map::new();
        let (palette, ty) = &self.looks[&self.look];
        let items = doc
            .get("items")
            .and_then(Value::as_object)
            .unwrap_or(&empty);
        let frame = scene::frame_planted(
            doc,
            items,
            (palette, ty),
            &Record::default(),
            1.0,
            scene::Planted::None,
        )
        .map_err(|r| refused(r.code, r.path))?;
        let marks: Vec<_> = frame
            .layers
            .iter()
            .flat_map(|l| l.marks.iter().cloned())
            .collect();
        deep_marks_render::layer::premultiplied(&marks, size, shift, self.store())
    }

    /// #506: each overlay frame `doc` shows at t, drawn: its overlay, the whole px its picture's
    /// top left sits at (the frame's corner at its anchor's place), and the picture,
    /// premultiplied.
    #[allow(clippy::type_complexity)]
    pub fn frames(
        &self,
        doc: &Value,
        t: i64,
        overlays: &[deep_canvas_scene3d::scene::Overlay],
    ) -> Result<Vec<(String, [i64; 2], Arc<image::RgbaImage>)>, Value> {
        let mut out = Vec::new();
        let mut kept = self.frames.borrow_mut();
        let mut drawn = BTreeMap::new();
        for f in deep_canvas_scene3d::views::framed(doc) {
            let Some(origin) = overlays
                .iter()
                .find(|o| o.id == f.overlay)
                .and_then(|o| o.origin)
            else {
                continue;
            };
            let Some(frame) = doc
                .pointer(&format!("/items/{}/params/frame", f.overlay))
                .and_then(Value::as_str)
            else {
                continue;
            };
            let b = doc
                .pointer(&format!("/items/{frame}/params/box"))
                .and_then(Value::as_array);
            let wh = [2, 3].map(|k| {
                b.and_then(|b| b.get(k))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0)
            });
            // The picture on a whole pixel, the place's fraction moving the marks inside it, so
            // the frame sits on its anchor's projection to the sub-pixel.
            let place = [0, 1].map(|k| origin[k] - f.corner[k]);
            let at = place.map(|v| v.floor() as i64);
            let phase = [0, 1].map(|k| place[k] - at[k] as f64);
            let canvas = [0, 1].map(|k| (f.corner[k] + wh[k] + 1.0).ceil().max(1.0) as u32);
            let mut part = doc.as_object().cloned().unwrap_or_default();
            part.insert("size".into(), serde_json::json!(canvas));
            if let Some(items) = part.get_mut("items").and_then(Value::as_object_mut) {
                items.retain(|id, _| f.items.contains(id));
                if let Some(copied) = doc
                    .as_object()
                    .and_then(|doc| deep_canvas_marks::copy::apply(doc, items, t))
                {
                    *items = copied;
                }
            }
            let key = format!("{}|{phase:?}|{:?}", Value::Object(part.clone()), self.look);
            let picture = match kept.remove(&key) {
                Some(p) => p,
                None => Arc::new(self.draw_at(&part, canvas, phase)?),
            };
            drawn.insert(key, picture.clone());
            out.push((f.overlay, at, picture));
        }
        *kept = drawn;
        Ok(out)
    }

    /// #506: [`Pictures::frames`] laid over `bgra` (the frame, `size` px, premultiplied BGRA) on
    /// top of the scene.
    pub fn frames_over(
        &self,
        doc: &Value,
        t: i64,
        overlays: &[deep_canvas_scene3d::scene::Overlay],
        bgra: &mut [u8],
        size: [u32; 2],
    ) -> Result<(), Value> {
        for (_, at, picture) in self.frames(doc, t, overlays)? {
            for (x, y, s) in picture.enumerate_pixels() {
                let (dx, dy) = (at[0] + i64::from(x), at[1] + i64::from(y));
                let a = u32::from(s[3]);
                if a == 0
                    || dx < 0
                    || dy < 0
                    || dx >= i64::from(size[0])
                    || dy >= i64::from(size[1])
                {
                    continue;
                }
                let o = ((dy * i64::from(size[0]) + dx) * 4) as usize;
                let d = &mut bgra[o..o + 4];
                let over = |src: u8, dst: u8| {
                    (u32::from(src) + u32::from(dst) * (255 - a) / 255).min(255) as u8
                };
                d[0] = over(s[2], d[0]);
                d[1] = over(s[1], d[1]);
                d[2] = over(s[0], d[2]);
                d[3] = over(s[3], d[3]);
            }
        }
        Ok(())
    }

    /// #2450: each vector item of a picture's document as the items its import draws, its SVG the
    /// one inlined in it (#443) or read from the call's assets.
    fn lower(&self, doc: &mut Map<String, Value>) {
        let Some(Value::Object(items)) = doc.get("items") else {
            return;
        };
        let read = |sha: &str| {
            let inlined = items
                .values()
                .find(|i| i.pointer("/params/src").and_then(Value::as_str) == Some(sha))
                .and_then(|i| i.pointer("/params/outline/svg")?.as_str());
            match (inlined, self.store()) {
                (Some(svg), _) => Ok(svg.as_bytes().to_vec()),
                (None, Some(store)) => {
                    deep_canvas::stored::read(sha, |name| std::fs::read(store.join(name)).ok())
                }
                (None, None) => Err(deep_canvas::stored::Unread::Missing),
            }
        };
        let honest = deep_canvas_vector::svg::Twin::Honest;
        let (_, vectors) = deep_canvas_vector::check(doc, read, honest);
        let lowered = deep_canvas_vector::lower_items(items, &vectors, Default::default());
        doc.insert("items".into(), Value::Object(lowered));
    }

    /// Each picture the scene's insets draw, under its key in the scene's texels.
    pub fn paint(&mut self, look: &Key, scene: &mut Scene) -> Result<(), Value> {
        self.kept.retain(|_, (_, used)| std::mem::take(used));
        self.look.clone_from(look);
        self.paint_in(look, scene)
    }

    pub fn paint_in(&mut self, look: &Key, scene: &mut Scene) -> Result<(), Value> {
        let of_the_frame = std::mem::replace(&mut self.look, look.clone());
        let painted = self.paint_more(scene);
        self.look = of_the_frame;
        painted
    }

    fn paint_more(&mut self, scene: &mut Scene) -> Result<(), Value> {
        for p in &deep_canvas_scene3d::inset::pictures(scene) {
            if !self.kept.contains_key(&p.key) {
                let mut doc = p.document.as_object().cloned().unwrap_or_default();
                self.lower(&mut doc);
                let mut rgba = self.draw(&doc, p.size)?.into_raw();
                if !self.as_drawn {
                    straight(&mut rgba);
                    deep_canvas_scene3d::inset::bleed(&mut rgba, p.size);
                }
                let texels = Texels {
                    format: deep_scene3d_render::inset::FORMAT.into(),
                    size: p.size,
                    mips: 1,
                    data: Arc::new(rgba),
                };
                self.kept.insert(p.key.clone(), (Arc::new(texels), true));
            }
            let (texels, used) = self.kept.get_mut(&p.key).expect("painted above");
            *used = true;
            scene.texels.insert(p.key.clone(), texels.clone());
        }
        Ok(())
    }
}

pub fn overlay_pictures(
    pictures: &Pictures,
    composed: &Value,
    t: i64,
    scene: &Scene,
) -> Result<Vec<OverlayPicture>, Refusal> {
    let mut shown = Vec::new();
    for (_, at, picture) in pictures.frames(composed, t, &scene.overlays)? {
        let (w, h) = picture.dimensions();
        let mut bgra = picture.as_raw().clone();
        crate::insets::straight(&mut bgra);
        for px in bgra.as_chunks_mut::<4>().0 {
            px.swap(0, 2);
        }
        let Some(frame) = image::RgbaImage::from_raw(w, h, bgra) else {
            continue;
        };
        shown.push(OverlayPicture {
            at,
            size: [
                w.min(u32::from(u16::MAX)) as u16,
                h.min(u32::from(u16::MAX)) as u16,
            ],
            image: Arc::new(RenderImage::new([crate::window::frame(frame)])),
        });
    }
    for l in scene.overlays.iter().filter_map(|o| o.leader.as_ref()) {
        shown.extend(
            deep_canvas_scene3d::overlay::leader_picture(l).and_then(|p| {
                let mut bgra = p.rgba;
                for px in bgra.as_chunks_mut::<4>().0 {
                    px.swap(0, 2);
                }
                let (w, h) = (u32::from(p.size[0]), u32::from(p.size[1]));
                let image = image::RgbaImage::from_raw(w, h, bgra)?;
                Some(OverlayPicture {
                    at: p.at,
                    size: p.size,
                    image: Arc::new(RenderImage::new([crate::window::frame(image)])),
                })
            }),
        );
    }
    Ok(shown)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A premultiplied half-white pixel turns white at half alpha; opaque and clear ones keep.
    #[test]
    fn the_conversion_divides_by_alpha_once() {
        let mut px = vec![128, 128, 128, 128, 10, 20, 30, 255, 7, 7, 7, 0];
        straight(&mut px);
        assert_eq!(px, vec![255, 255, 255, 128, 10, 20, 30, 255, 0, 0, 0, 0]);
    }

    #[test]
    fn an_inset_page_is_made_again_only_when_the_insets_content_key_changes() {
        let look = deep_canvas_scene3d::look::Look3::read(
            &json!({"roles": {"ink": "#202020", "accent": "#1aa3c8", "ground": "#000000"}}),
        )
        .expect("a look");
        let roles = (look.roles.clone(), Default::default());
        let mut pictures = Pictures::new(&BTreeMap::new(), roles, false);
        let mut page_of = |doc: &Value| {
            let labels = &mut deep_canvas_scene3d::label::Labels::new();
            let mut scene = deep_canvas_scene3d::scene::evaluate(doc, 0, &look, labels)
                .expect("the screen evaluates");
            (pictures.paint(&None, &mut scene)).expect("the screen paints");
            deep_effects_render::lamps::attach_insets(&mut scene, doc, None).expect("a page");
            scene.distributions[0].clone()
        };
        let mut doc = deep_canvas_scene3d::module::recessed_screen();
        doc["items"]["lamp"] = json!({"id": "lamp", "kind": "light.area@1", "name": "Lamp",
            "order": "a3", "params": {"size": [0.5, 0.3], "emission": "screen"}});
        let first = page_of(&doc);
        let again = page_of(&doc);
        assert!(
            Arc::ptr_eq(&first, &again),
            "the same content key made its page again"
        );
        doc["items"]["screen"]["params"]["content"]["ground"]["params"]["paint"]["fill"]["role"] =
            json!("ink");
        let changed = page_of(&doc);
        assert!(
            !Arc::ptr_eq(&first, &changed),
            "a changed content key kept the old page"
        );
        assert_ne!(first.rgb, changed.rgb, "the new page holds the old content");
    }

    #[test]
    fn inset_text_sets_a_glyph_its_face_lacks_in_the_look_s_fallback_font() {
        let mut def: Value = serde_json::from_str(include_str!(
            "../../deep-canvas-marks/looks/notebook_pencil.json"
        ))
        .expect("the shipped look reads");
        def["fallback"] = serde_json::json!(["body"]);
        let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
        let ty = deep_canvas_marks::look::light_type(&def, &bundled).expect("the look's type");
        let palette = deep_canvas_marks::look::light_roles(&def, &bundled).expect("its roles");
        let pictures = Pictures::new(&BTreeMap::new(), (palette, ty), false);
        let drawn = |text: &str| {
            let doc = serde_json::json!({"format": 1, "profile": "figure", "size": [64, 64],
                "layers": {"inset": {"writer": "inset", "title": "Inset", "order": "a0"}},
                "items": {"t": {"id": "t", "kind": "text@1", "layer": "inset", "order": "a0",
                "params": {"text": text, "font": "serif", "size": 48, "box": {"w": 60, "h": 60},
                    "paint": {"fill": {"role": "ink"}}}}}});
            let doc = doc.as_object().expect("an object");
            pictures.draw(doc, [64, 64]).expect("the picture draws")
        };
        assert_ne!(drawn("\u{209a}"), drawn("\u{e000}"));
    }

    #[test]
    fn an_overlay_frame_shows_the_copy_a_logic_array_picks_at_its_own_time() {
        let tenth = 705_600_000 / 10;
        let def = deep_canvas_marks::look::shipped("clean").expect("the clean look ships");
        let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
        let look = deep_canvas_marks::look::resolve(&def, &bundled).expect("it resolves");
        let pictures = Pictures::new(&BTreeMap::new(), (look.light, look.light_type), false);
        let drawn = |t: i64, text: Value| {
            let doc = serde_json::json!({"format": 1, "profile": "scene", "size": [320, 180],
                "layers": {"main": {"writer": "agent-a", "order": "a0"}},
                "data": {"copy": {"en": {"calls": {"0": "In play", "1": "Goal!"}}}},
                "arrays": {"match.shown": {"type": "i32", "count": 1, "every": tenth, "linear": false, "steps": [
                    {"step": 0, "changed": [[0, 1]], "values": [[0, [0]]]},
                    {"step": 3, "changed": [[0, 1]], "values": [[0, [1]]]}]}},
                "items": {
                    "board": {"id": "board", "kind": "frame@1", "layer": "main", "order": "a0", "params": {"box": [0, 0, 120, 30]}},
                    "call": {"id": "call", "kind": "text@1", "layer": "main", "order": "a1", "parent": "board",
                        "params": {"text": text, "font": "body", "size": 20, "box": {"w": 120, "h": 30}}},
                    "over": {"id": "over", "kind": "overlay.frame@1", "layer": "main", "order": "a2",
                        "params": {"frame": "board", "anchor": "n"}}}});
            let over = deep_canvas_scene3d::scene::Overlay {
                id: "over".into(),
                layer: "main".into(),
                origin: Some([100.0, 0.0]),
                shapes: Vec::new(),
                leader: None,
                edge: None,
            };
            let mut shown = pictures.frames(&doc, t, &[over]).expect("the frame draws");
            shown.remove(0).2
        };
        let picked = || serde_json::json!({"copy": "calls[match.shown]"});
        let (play, goal) = (drawn(0, picked()), drawn(3 * tenth, picked()));
        assert_eq!(play, drawn(0, "In play".into()));
        assert_eq!(goal, drawn(0, "Goal!".into()));
        assert_ne!(play, goal);
    }
}
