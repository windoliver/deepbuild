//! A frame as the player draws it, as the app's renders draw it: a 2D document's writer layers by
//! Vello CPU over the look's ground (sRGB-encoded RGBA, rows top-down); a 3D document's scene for
//! scene3d's renderer on the GPU, with its 2D writer layers to lay over it. A set without the 3D
//! module (#1490) draws every frame as a 2D one: the export gives it no 3D document.

use std::sync::Arc;

use deep_canvas_marks::hand;
#[cfg(feature = "full")]
use deep_canvas_motion::looks::Worn;
#[cfg(feature = "full")]
use deep_canvas_scene3d::contributed::Fills;
#[cfg(feature = "full")]
use deep_canvas_scene3d::dress::Dressed;
#[cfg(feature = "full")]
use deep_canvas_scene3d::light::{map_uses, Texels};
#[cfg(feature = "full")]
use deep_canvas_scene3d::look::Look3;
#[cfg(feature = "full")]
use deep_canvas_scene3d::scene::{has_3d, Labels, Scene};
use deep_marks_raster::Renderer;

use crate::play::Played;

/// The texture maps made ready at load, by key (the 3D module's; a set without it has none).
#[cfg(feature = "full")]
pub type Maps = std::collections::BTreeMap<String, Arc<Texels>>;
#[cfg(not(feature = "full"))]
pub type Maps = ();

/// #1042: the light a 3D frame's post stage draws, as the app's frames draw it: the effects'
/// settings holding the key sun's shadow, which a scene of painted solids casts through that
/// stage (one of materials shades it in the renderer), and the particles. Others stay off.
#[cfg(feature = "full")]
pub type Light = deep_effects_render::frame::Settings;

#[cfg(feature = "full")]
use deep_effects_render::particles;

/// What a frame draws.
pub enum Frame {
    /// A 2D frame's pixels.
    Pixels(Vec<u8>),
    /// A 3D frame's scene and look, the light its post stage draws, and its 2D writer layers'
    /// straight RGBA with no ground.
    #[cfg(feature = "full")]
    Scene(Box<Scene>, Box<Look3>, Box<Light>, Arc<Vec<u8>>),
}

#[cfg(feature = "full")]
pub struct Laid {
    pub at: deep_canvas_scene3d::views::Placed,
    pub scene: Scene,
    pub look: Look3,
    pub light: Light,
}

#[cfg(feature = "full")]
struct Kept {
    labels: Labels,
    pictures: Maps,
    memo: std::cell::RefCell<deep_canvas_scene3d::contributed::Memo>,
}

#[cfg(feature = "full")]
struct Overlay {
    size: [u16; 2],
    camera: Option<deep_canvas_marks::drawn::View>,
    marks_and_places: Vec<u8>,
    pixels: Arc<Vec<u8>>,
}

/// The player's painter and the store its pictures come from: the bundle, held in memory.
pub struct Draw {
    renderer: Renderer,
    store: Arc<deep_images::Store>,
    pub drawn: Option<Arc<hand::Look>>,
    #[cfg(feature = "full")]
    labels: Labels,
    #[cfg(feature = "full")]
    pictures: Maps,
    #[cfg(feature = "full")]
    images: Maps,
    #[cfg(feature = "full")]
    overlay: Option<Overlay>,
    #[cfg(feature = "full")]
    memo: std::cell::RefCell<deep_canvas_scene3d::contributed::Memo>,
    #[cfg(feature = "full")]
    pub look: Option<Look3>,
    #[cfg(feature = "full")]
    pub laid: Vec<Laid>,
    #[cfg(feature = "full")]
    viewed: std::collections::BTreeMap<String, Kept>,
    #[cfg(feature = "full")]
    pub shots: Option<Worn<Dressed>>,
}

#[cfg(feature = "full")]
thread_local! {
    static TERRAIN_STORE: std::cell::RefCell<std::sync::Weak<deep_images::Store>> =
        const { std::cell::RefCell::new(std::sync::Weak::new()) };
}

pub fn look_asset(doc: &serde_json::Value) -> Option<&str> {
    let name = doc.pointer("/look/asset")?.as_str()?;
    let id = name.split('@').next()?;
    doc.pointer(&format!("/assets/{id}/sha256"))?.as_str()
}

pub fn drawn_of(look: Option<Vec<u8>>, doc: &serde_json::Value) -> Option<Arc<hand::Look>> {
    let def: serde_json::Value = serde_json::from_slice(&look?).ok()?;
    let size = [0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(0.0));
    deep_canvas_marks::drawn::read_look(&def, size).ok()?
}

impl Draw {
    pub fn new(store: Arc<deep_images::Store>) -> Draw {
        #[cfg(feature = "full")]
        {
            TERRAIN_STORE.replace(Arc::downgrade(&store));
            deep_canvas_scene3d::terrain::set_reader(Box::new(|sha| {
                let hash = deep_images::hash_of(sha)?;
                TERRAIN_STORE.with_borrow(|store| store.upgrade()?.read(&hash).ok())
            }));
        }
        Draw {
            renderer: Renderer::new(),
            store,
            drawn: None,
            #[cfg(feature = "full")]
            labels: Labels::new(),
            #[cfg(feature = "full")]
            pictures: Maps::new(),
            #[cfg(feature = "full")]
            images: Maps::new(),
            #[cfg(feature = "full")]
            overlay: None,
            #[cfg(feature = "full")]
            memo: Default::default(),
            #[cfg(feature = "full")]
            look: None,
            #[cfg(feature = "full")]
            laid: Vec::new(),
            #[cfg(feature = "full")]
            viewed: Default::default(),
            #[cfg(feature = "full")]
            shots: None,
        }
    }

    /// The frame the session last evaluated, at `size` pixels, a 3D frame's maps from `maps` (by
    /// their keys, as the player made them ready at load).
    pub fn frame(
        &mut self,
        p: &Played,
        size: [u32; 2],
        #[cfg_attr(not(feature = "full"), allow(unused_variables))] maps: &Maps,
        viewed: Option<&deep_canvas::camera::Pose>,
    ) -> Frame {
        let px = size.map(|v| v.clamp(1, 8192) as u16);
        let fill = |rgba: [u8; 4]| rgba.repeat((size[0] * size[1]) as usize);
        let [r, g, b] = p.ground;
        #[cfg(feature = "full")]
        if has_3d(p.document()) || deep_play::popup::has_spreads(p.document()) {
            return self
                .scene(p, px, maps, viewed, &|| fill([0, 0, 0, 0]))
                .unwrap_or_else(|| Frame::Pixels(fill([r, g, b, 255])));
        }
        Frame::Pixels(
            self.layers(p, px, Some(p.ground), viewed)
                .unwrap_or_else(|| fill([r, g, b, 255])),
        )
    }

    fn shapes(&self, doc: &serde_json::Value) -> Option<()> {
        let read = |sha: &str| self.store.read(&deep_images::hash_of(sha)?).ok();
        let items = deep_canvas_marks::scene::object_or_empty(doc.get("items"));
        deep_canvas_marks::data::geo::load(items, &read).ok()
    }

    fn painted(&self, p: &Played) -> Option<deep_marks_raster::Painted> {
        let mut painted = p.painted()?;
        if let (Some(look), Some(d)) = (&self.drawn, painted.drawing.as_mut()) {
            let boil = hand::boil_of(look, deep_canvas::document::seed(p.document()));
            let boil = boil.map(|boil| (boil, boil.drawing(p.t(), false)));
            *d = Arc::new(hand::still(d, look, p.document(), boil));
        }
        Some(painted)
    }

    /// The session's 2D writer layers at `px`, over `ground` when given.
    pub(crate) fn layers(
        &mut self,
        p: &Played,
        px: [u16; 2],
        ground: Option<[u8; 3]>,
        viewed: Option<&deep_canvas::camera::Pose>,
    ) -> Option<Vec<u8>> {
        self.shapes(p.document())?;
        let mut painted = self.painted(p)?;
        let own = painted.camera.is_some() || p.document().get("camera").is_none();
        if let Some(pose) = viewed.filter(|_| own) {
            let [w, h] = painted.size;
            painted.camera = Some(deep_canvas_marks::drawn::View {
                target: [pose.target[0], pose.target[1]],
                k: w / pose.view_width,
                center: [w / 2.0, h / 2.0],
            });
        }
        let mut drawn = self.renderer.prepare_drawing(&painted, &self.store).ok()?;
        if let (Some(look), Some(_)) = (&self.drawn, ground) {
            let camera = painted.camera.as_ref();
            let paper = hand::paper(look, &p.look.light, camera, painted.size).ok()?;
            if let Some(paper) = paper {
                drawn = drawn.over(hand::unseen(paper, camera));
            }
        }
        Some(self.renderer.raster(&drawn, px, ground))
    }

    #[cfg(feature = "full")]
    pub fn evaluated(
        &mut self,
        p: &Played,
        doc: &serde_json::Value,
        px: [u16; 2],
    ) -> Option<(Scene, Look3)> {
        self.evaluate(p, doc, px, None)
    }

    #[cfg(feature = "full")]
    fn evaluate(
        &mut self,
        p: &Played,
        doc: &serde_json::Value,
        px: [u16; 2],
        motion: Option<&deep_canvas_motion::program::Program>,
    ) -> Option<(Scene, Look3)> {
        self.shapes(doc)?;
        let store = self.store.clone();
        TERRAIN_STORE.replace(Arc::downgrade(&store));
        let read = move |sha: &str| store.read(&deep_images::hash_of(sha)?).ok();
        let fills = Fills {
            memo: Some(&self.memo),
            ..Fills::of(p.sealed, None)
        };
        let stood = deep_play::popup::lowered(doc, p.t());
        let own = self.shots.as_ref().and_then(|shots| shots.at(p.t()));
        let look = (own.map(|own| own.look.clone()))
            .or_else(|| self.look.clone())
            .unwrap_or_else(|| Look3::from_roles(p.look.palette("light").into_owned()));
        let result = match motion {
            Some(program)
                if stood.is_none()
                    && doc.get("size") == Some(&serde_json::json!(px))
                    && !deep_canvas_physics::written::writes(doc) =>
            {
                let look = deep_play::scene::exposed(doc, look);
                deep_canvas_scene3d::scene::evaluate_posed(
                    doc,
                    program,
                    p.t(),
                    &look,
                    &mut self.labels,
                    &read,
                    fills,
                )
                .map(|scene| (scene, look))
            }
            _ => {
                let doc = stood.as_ref().unwrap_or(doc);
                deep_play::scene::evaluate_held(
                    doc,
                    p.t(),
                    look,
                    px,
                    &mut self.labels,
                    &read,
                    fills,
                    p.program_at(doc, px).as_deref(),
                )
            }
        }
        .ok();
        self.memo.get_mut().take_mapped();
        result
    }

    #[cfg(feature = "full")]
    fn paint_pictures(&mut self, p: &Played, scene: &mut Scene) -> Option<()> {
        let shown = deep_canvas_scene3d::inset::pictures(scene);
        (self.pictures).retain(|key, _| shown.iter().any(|pic| pic.key == *key));
        let own = self.shots.as_ref().and_then(|shots| shots.at(p.t()));
        let flat = p.look.palette("light");
        let (roles, ty) = own.map_or((&*flat, &p.look.light_type), |d| (&d.look.roles, &d.ty));
        for pic in &shown {
            let slot = self.pictures.entry(pic.key.clone());
            let texels = match slot {
                std::collections::btree_map::Entry::Occupied(entry) => entry.into_mut(),
                std::collections::btree_map::Entry::Vacant(entry) => {
                    let mut form = (*pic.document).clone();
                    for item in form["items"].as_object_mut()?.values_mut() {
                        let kind = item["kind"].as_str()?;
                        if let (Some(core), Some(draw)) =
                            (p.sealed.draws_as(kind), p.sealed.draw_of(kind))
                        {
                            item["params"] = draw(&item["params"]);
                            item["kind"] = serde_json::json!(core);
                        }
                    }
                    let drawing = self
                        .renderer
                        .prepare_typed(
                            form.as_object()?,
                            0,
                            (roles, ty),
                            None,
                            &deep_canvas_marks::scene::Record::default(),
                            &self.store,
                        )
                        .ok()?;
                    let px = pic.size.map(|n| n.min(u32::from(u16::MAX)) as u16);
                    let mut rgba = self.renderer.raster(&drawing, px, None);
                    deep_canvas_scene3d::inset::bleed(&mut rgba, pic.size);
                    entry.insert(Arc::new(Texels {
                        format: deep_scene3d_render::inset::FORMAT.into(),
                        size: pic.size,
                        mips: 1,
                        data: Arc::new(rgba),
                    }))
                }
            };
            scene.texels.insert(pic.key.clone(), texels.clone());
        }
        Some(())
    }

    #[cfg(feature = "full")]
    fn ready_images(&mut self, scene: &Scene) {
        use deep_codecs::maps::{ready, Blocks, Role};
        for image in scene.every_layer().flat_map(|l| &l.images) {
            if image.asset.is_empty() || self.images.contains_key(&image.asset) {
                continue;
            }
            let read = deep_images::hash_of(&image.asset).and_then(|h| self.store.read(&h).ok());
            let Some(made) =
                read.and_then(|bytes| ready(&bytes, Role::Color, None, Blocks::None, false).ok())
            else {
                continue;
            };
            let texels = Texels {
                format: made.format.into(),
                size: made.size,
                mips: made.mips,
                data: Arc::new(made.data),
            };
            self.images.insert(image.asset.clone(), Arc::new(texels));
        }
    }

    #[cfg(feature = "full")]
    fn overlay(
        &mut self,
        p: &Played,
        doc: &serde_json::Value,
        scene: &Scene,
        size: [u16; 2],
    ) -> Option<Arc<Vec<u8>>> {
        use deep_canvas::schedule::Canonical;
        let painting = self.painted(p)?;
        let framed = deep_canvas_scene3d::views::framed(doc);
        let placed: Vec<_> = framed
            .iter()
            .filter_map(|f| {
                let overlay = scene.overlays.iter().find(|o| o.id == f.overlay)?;
                Some((f, overlay.origin?))
            })
            .collect();
        let key = painting
            .drawing
            .as_ref()
            .filter(|drawing| {
                drawing
                    .frame
                    .layers
                    .iter()
                    .all(|layer| layer.key.0 != [0; 16])
            })
            .map(|drawing| {
                let mut marks = drawing.canonical_bytes();
                if let Some(status) = &painting.status {
                    status.encode(&mut marks);
                }
                for (f, origin) in &placed {
                    marks.extend(f.overlay.bytes().chain([0]));
                    marks.extend(origin.iter().flat_map(|v| v.to_le_bytes()));
                }
                marks
            });
        if let Some(previous) = &self.overlay {
            if previous.size == size
                && previous.camera == painting.camera
                && key.as_ref() == Some(&previous.marks_and_places)
            {
                return Some(previous.pixels.clone());
            }
        }
        let mut drawn = self.renderer.prepare_drawing(&painting, &self.store).ok()?;
        for layer in &mut drawn.frame.layers {
            let unpinned = (layer.marks.iter())
                .filter(|m| !framed.iter().any(|f| f.items.contains(item_of(m))));
            layer.marks = unpinned.cloned().collect();
        }
        let mut pixels = self.renderer.raster(&drawn, size, None);
        let scale = drawn.scale(size);
        for (f, origin) in &placed {
            let at_anchor = deep_marks_raster::Painted {
                drawing: painting.drawing.clone(),
                boxes: Vec::new(),
                status: None,
                size: painting.size,
                camera: Some(deep_canvas_marks::drawn::View {
                    target: f.corner,
                    k: 1.0 / scale,
                    center: origin.map(|v| v / scale),
                }),
                evaluated: painting.evaluated.clone(),
            };
            let mut part = self
                .renderer
                .prepare_drawing(&at_anchor, &self.store)
                .ok()?;
            for layer in &mut part.frame.layers {
                let pinned = layer.marks.iter().filter(|m| f.items.contains(item_of(m)));
                layer.marks = pinned.cloned().collect();
            }
            straight_over(&mut pixels, &self.renderer.raster(&part, size, None));
        }
        let pixels = Arc::new(pixels);
        self.overlay = key.map(|marks_and_places| Overlay {
            size,
            camera: painting.camera,
            marks_and_places,
            pixels: pixels.clone(),
        });
        Some(pixels)
    }

    /// A 3D frame: the scene evaluated at the session's time, with its 2D writer layers to lay
    /// over it (`clear`'s where it has none); none when the scene is refused.
    #[cfg(feature = "full")]
    pub(crate) fn scene(
        &mut self,
        p: &Played,
        px: [u16; 2],
        maps: &Maps,
        viewed: Option<&deep_canvas::camera::Pose>,
        clear: &dyn Fn() -> Vec<u8>,
    ) -> Option<Frame> {
        let shown = p.shown();
        let mut posed = p.posed(&shown);
        if let Some(pose) = viewed {
            let mut doc = posed.map_or_else(|| shown.clone().into_owned(), |(doc, _)| doc);
            deep_canvas_scene3d::follow::posed(&mut doc, pose);
            posed = Some((doc, None));
        }
        let (scene, look, doc) = match posed {
            Some((doc, motion)) => {
                let (scene, look) = self.evaluate(p, &doc, px, motion)?;
                (scene, look, std::borrow::Cow::Owned(doc))
            }
            None => {
                let (scene, look) = self.evaluated(p, &shown, px)?;
                (scene, look, std::borrow::Cow::Borrowed(&*shown))
            }
        };
        let (scene, light) = self.ready(p, scene, &look, maps, &doc, px)?;
        self.laid = self.laid_views(p, &shown, px, &look, maps);
        let over = self
            .overlay(p, &shown, &scene, px)
            .unwrap_or_else(|| Arc::new(clear()));
        Some(Frame::Scene(
            Box::new(scene),
            Box::new(look),
            Box::new(light),
            over,
        ))
    }

    #[cfg(feature = "full")]
    fn laid_views(
        &mut self,
        p: &Played,
        doc: &serde_json::Value,
        px: [u16; 2],
        look: &Look3,
        maps: &Maps,
    ) -> Vec<Laid> {
        use deep_canvas_scene3d::views;
        let placed = views::placed(doc, px.map(u32::from), Some(look)).unwrap_or_default();
        self.viewed
            .retain(|id, _| placed.iter().any(|at| at.id == *id));
        let drawn = |at: views::Placed| {
            let size = [at.rect[2], at.rect[3]].map(|side| side.clamp(1, 8192) as u16);
            let mut own = views::document(doc, &at);
            own["size"] = serde_json::json!(size);
            let mut kept = self.viewed.remove(&at.id).unwrap_or_else(|| Kept {
                labels: self.labels.twin(),
                pictures: Maps::new(),
                memo: Default::default(),
            });
            self.swap(&mut kept);
            let evaluated = self.evaluated(p, &own, size);
            let drawn = evaluated.and_then(|(scene, look)| {
                let (scene, light) = self.ready(p, scene, &look, maps, &own, size)?;
                Some((scene, look, light))
            });
            self.swap(&mut kept);
            self.viewed.insert(at.id.clone(), kept);
            let (scene, look, light) = drawn?;
            Some(Laid {
                at,
                scene,
                look,
                light,
            })
        };
        placed.into_iter().filter_map(drawn).collect()
    }

    #[cfg(feature = "full")]
    fn swap(&mut self, kept: &mut Kept) {
        std::mem::swap(&mut self.labels, &mut kept.labels);
        std::mem::swap(&mut self.pictures, &mut kept.pictures);
        std::mem::swap(&mut self.memo, &mut kept.memo);
    }

    #[cfg(feature = "full")]
    fn ready(
        &mut self,
        p: &Played,
        mut scene: Scene,
        look: &Look3,
        maps: &Maps,
        doc: &serde_json::Value,
        px: [u16; 2],
    ) -> Option<(Scene, Light)> {
        let seconds = p.t() as f64 / crate::play::FLICKS as f64;
        if let Some(fed) = particles::meshes(doc, &scene, seconds, Default::default()).ok()? {
            scene = self.evaluate(p, &fed, px, None)?.0;
        }
        self.paint_pictures(p, &mut scene)?;
        let read = |sha: &str| self.store.read(&deep_images::hash_of(sha)?).ok();
        deep_effects_render::lamps::shape(&mut scene, doc, p.t(), &read).ok()?;
        self.ready_images(&scene);
        for (map, of) in map_uses(&scene) {
            // A mode the document's own material doesn't name draws the image's own chain.
            let held = maps.get(&map).or_else(|| maps.get(&of.sha));
            if let Some(t) = held.or_else(|| self.images.get(&map)) {
                scene.texels.insert(map, t.clone());
            }
        }
        let seed = deep_canvas::document::seed(p.document());
        let mut all = deep_effects_render::scene::settings(
            &scene,
            &serde_json::Value::Null,
            look,
            &[],
            seconds,
            seed,
            deep_effects_render::scene::Seeding::Item,
        );
        particles::frame(&mut all, doc, &scene, seconds, &mut particles::Plain).ok()?;
        let light = Light {
            shadow: all.shadow,
            sparks: all.sparks,
            t: all.t,
            ..Light::default()
        };
        Some((scene, light))
    }
}

#[cfg(feature = "game2d")]
pub fn straight_over(base: &mut [u8], top: &[u8]) {
    for (b, t) in (base.as_chunks_mut::<4>().0.iter_mut()).zip(top.as_chunks::<4>().0) {
        let (ta, ba) = (u32::from(t[3]), u32::from(b[3]));
        if ta == 0 {
            continue;
        }
        let under = ba * (255 - ta);
        let whole = ta * 255 + under;
        for c in 0..3 {
            let mixed = u32::from(t[c]) * ta * 255 + u32::from(b[c]) * under;
            b[c] = ((mixed + whole / 2) / whole) as u8;
        }
        b[3] = ((whole + 127) / 255) as u8;
    }
}

#[cfg(feature = "full")]
fn item_of(mark: &deep_canvas_marks::scene::Drawn) -> &str {
    let id = mark.mark.item();
    id.split('#').next().unwrap_or(id)
}

#[cfg(feature = "full")]
pub fn has_effects(light: &Light) -> bool {
    light.shadow.is_some() || !light.sparks.is_empty()
}

#[cfg(test)]
#[cfg(feature = "full")]
mod lesson_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_static_overlay_keeps_its_pixels_until_a_mark_moves_or_the_canvas_resizes() {
        let sealed = Box::leak(Box::new(crate::seal::sealed().expect("sealed set")));
        let bundled: Vec<_> = deep_text::FACES.iter().map(|f| f.file).collect();
        let clean = deep_canvas_marks::look::shipped("clean").expect("clean look");
        let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("resolved look");
        let doc = json!({
            "format":1, "profile":"scene", "size":[160,120], "camera":"cam",
            "transport":{"span":"2s","frame_rate":[60,1]},
            "requires":{"modules":{"marks2d":"^1","motion":"^1","scene3d":"^1"}},
            "layers":{"main":{"order":"a0","writer":"author","title":"Main"}},
            "items":{
                "cam":{"id":"cam","kind":"camera@1","layer":"main","order":"a0","params":{
                    "projection":"perspective","position":[0,0,8],"target":[0,0,0],"fov":40}},
                "card":{"id":"card","kind":"mark.box@1","layer":"main","order":"a1","params":{
                    "size":[1.2,0.1,0.9],"paint":{"fill":{"role":"ground"}}}},
                "bar":{"id":"bar","kind":"rect@1","layer":"main","order":"b0","at":{"pos":[0,0,0]},
                    "params":{"box":[10,20,40,12],"paint":{"fill":{"role":"ink"}}}}
            },
            "channels":{"move":{"type":"f32","target":"items/bar/at/pos/0","keys":{
                "a":{"t":"0s","value":0,"interp":"hold"},"b":{"t":"1s","value":55}}}}
        });
        let mut played = Played::new(sealed, &doc, &[], &|_| None, look).expect("played");
        let mut draw = Draw::new(Arc::new(deep_images::Store::memory()));
        let mut frame = |t, size| {
            played.frame(t);
            let Frame::Scene(_, _, _, pixels) = draw.frame(&played, size, &Maps::new(), None)
            else {
                panic!("expected a 3D scene");
            };
            pixels
        };
        let first = frame(0, [160, 120]);
        let same = frame(crate::play::FLICKS / 2, [160, 120]);
        let moved = frame(crate::play::FLICKS, [160, 120]);
        let larger = frame(crate::play::FLICKS, [320, 240]);
        assert!(first.as_chunks::<4>().0.iter().any(|p| p[3] > 0));
        assert_ne!(first, moved);
        assert_eq!(larger.len(), 320 * 240 * 4);
        assert_eq!(first.as_ptr(), same.as_ptr());
    }

    #[test]
    fn a_piece_that_ends_with_its_clip_holds_the_picture_of_its_last_flick() {
        let doc = json!({
            "format":1, "profile":"scene", "size":[160,120], "camera":"cam",
            "transport":{"span":"1s","frame_rate":[60,1]},
            "layers":{"main":{"order":"a0","writer":"author","title":"Main"}},
            "items":{
                "cam":{"id":"cam","kind":"camera@1","layer":"main","order":"a0","params":{
                    "projection":"perspective","position":[0,0,8],"target":[0,0,0],"fov":40}},
                "card":{"id":"card","kind":"mark.box@1","layer":"main","order":"a1","at":{"pos":[-2,0,0]},
                    "params":{"size":[1,1,1],"paint":{"fill":{"role":"ink"}}}}
            },
            "clips":{"slide":{"slots":{"target":{"type":"mark.box@1","required":true}},"span":"1s",
                "channels":{"x":{"target":"slot:target/at/pos/0","type":"f32","keys":{
                    "k0":{"t":"0s","value":-2,"interp":"linear"},"k1":{"t":"1s","value":2,"interp":"linear"}}}}}},
            "placements":{"p":{"clip":"slide","slots":{"target":"card"},"start":"0s"}}
        });
        let mut played = board(&doc, &[]);
        let mut draw = Draw::new(Arc::new(deep_images::Store::memory()));
        let mut frame = |t| {
            played.frame(t);
            let Frame::Scene(scene, _, _, _) = draw.frame(&played, [160, 120], &Maps::new(), None)
            else {
                panic!("expected a 3D scene");
            };
            scene.layers.clone()
        };
        let start = frame(0);
        let last = frame(crate::play::FLICKS - 1);
        let end = frame(crate::play::FLICKS);
        assert!(start != last, "the clip slides the box");
        assert!(end == last, "at the span the box is back at its own place");
    }

    fn board(doc: &serde_json::Value, track: &[serde_json::Value]) -> Played {
        let sealed = Box::leak(Box::new(crate::seal::sealed().expect("sealed set")));
        let bundled: Vec<_> = deep_text::FACES.iter().map(|f| f.file).collect();
        let clean = deep_canvas_marks::look::shipped("clean").expect("clean look");
        let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("resolved look");
        Played::new(sealed, doc, track, &|_| None, look).expect("played")
    }

    fn pixels(draw: &mut Draw, played: &Played) -> Vec<u8> {
        let Frame::Pixels(pixels) = draw.frame(played, [160, 90], &Maps::new(), None) else {
            panic!("expected a 2D frame");
        };
        pixels
    }

    fn layers(draw: &mut Draw, played: &Played) -> impl PartialEq {
        let Frame::Scene(scene, _, _, _) = draw.frame(played, [160, 120], &Maps::new(), None)
        else {
            panic!("expected a 3D scene");
        };
        scene.layers.clone()
    }

    #[test]
    fn a_control_used_after_a_piece_ended_moves_what_it_drives() {
        let doc = json!({
            "format":1, "profile":"scene", "size":[160,120], "camera":"cam",
            "transport":{"span":"1s","frame_rate":[60,1]},
            "layers":{"main":{"order":"a0","writer":"author","title":"Main"}},
            "controls":{"push":{"kind":"toggle","class":"document","default":false,
                "role":"switch","label":"Push the box"}},
            "items":{
                "cam":{"id":"cam","kind":"camera@1","layer":"main","order":"a0","params":{
                    "projection":"perspective","position":[0,0,8],"target":[0,0,0],"fov":40}},
                "card":{"id":"card","kind":"mark.box@1","layer":"main","order":"a1","at":{"pos":[0,0,0]},
                    "params":{"size":[1,1,1],"paint":{"fill":{"role":"ink"}}}}
            },
            "drivers":{"x":{"target":"items/card/at/pos/0","expr":"2*v",
                "vars":{"v":"controls/push/value"}}}
        });
        let mut played = board(&doc, &[]);
        let mut draw = Draw::new(Arc::new(deep_images::Store::memory()));
        played.frame(crate::play::FLICKS);
        let ended = layers(&mut draw, &played);
        let sealed = played.sealed;
        played
            .enter(sealed, "push", json!(true), &|_| None)
            .expect("the control is used");
        let moved = layers(&mut draw, &played);
        assert!(moved != ended, "the box stays where it was");
    }

    #[test]
    fn a_reading_that_came_at_the_span_shows_there_and_not_a_flick_before() {
        const READING: &str = "reading:01JB6220R00000000000000001";
        let doc = json!({
            "format":1, "profile":"board", "title":"Gauge",
            "description":"A number that follows a source.", "size":[160,90],
            "transport":{"span":"1s","frame_rate":[60,1]},
            "layers":{"main":{"order":"a0","writer":"author","title":"Main"}},
            "items":{"n":{"id":"n","kind":"text@1","name":"N","layer":"main","order":"a1",
                "at":{"pos":[16,16,0]},
                "params":{"text":{"counter":{"source":"v"}},"size":13,"box":{"w":100,"h":20},
                    "widest":"88"}}},
            "bound_values":{"v":{"target":"items/n/params/text","source":READING}}
        });
        let at_the_span = json!({"t":crate::play::FLICKS,"seq":0,"reading":READING,"value":20,
            "as_of":2_000_000,"writer":"you","player":1});
        let mut played = board(&doc, &[at_the_span]);
        played.set_recorded([(READING.into(), json!({"value":10,"as_of":1000}))].into());
        let mut draw = Draw::new(Arc::new(deep_images::Store::memory()));
        let mut frame = |t| {
            played.frame(t);
            pixels(&mut draw, &played)
        };
        let before = frame(crate::play::FLICKS - 1);
        let ended = frame(crate::play::FLICKS);
        let back = frame(crate::play::FLICKS - 1);
        let ground = &before[..4];
        assert!(
            before.chunks(4).any(|p| p != ground),
            "the number draws: {}",
            played.issues()
        );
        assert!(ended != before, "the span still shows the recorded number");
        assert!(back == before, "the number stays after a seek back");
    }

    #[test]
    fn a_driven_hinge_reports_its_angle_when_open_and_after_seeking_back() {
        let sealed = Box::leak(Box::new(crate::seal::sealed().expect("sealed set")));
        let bundled: Vec<_> = deep_text::FACES.iter().map(|f| f.file).collect();
        let clean = deep_canvas_marks::look::shipped("clean").expect("clean look");
        let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("resolved look");
        let doc = json!({
            "format":1, "profile":"scene", "size":[160,120], "items":{},
            "transport":{"span":"2s","frame_rate":[60,1]},
            "controls":{"lift":{"kind":"toggle","class":"document","default":false,
                "role":"switch","label":"Lift the flap"}},
            "assemblies":{"flap":{"value":0,"motion":{"kind":"turn",
                "axis":[1,0,0],"range":[0,180]}}},
            "drivers":{"angle":{"target":"assemblies/flap/value","expr":"178*v",
                "vars":{"v":"controls/lift/value"},"range":[0,178]}}
        });
        let mut played = Played::new(sealed, &doc, &[], &|_| None, look).expect("played");
        played.frame(crate::play::FLICKS);
        played
            .enter(sealed, "lift", json!(true), &|_| None)
            .expect("lift");
        let angles = [3, 1, 3].map(|half| {
            played.frame(half * crate::play::FLICKS / 2);
            played.probe()["values"]["assemblies/flap/value"].as_f64()
        });
        assert_eq!(angles, [Some(178.0), Some(0.0), Some(178.0)]);
    }

    #[test]
    fn a_shot_frames_the_printed_face_of_a_card() {
        let sealed = Box::leak(Box::new(crate::seal::sealed().expect("sealed set")));
        let bundled: Vec<_> = deep_text::FACES.iter().map(|f| f.file).collect();
        let clean = deep_canvas_marks::look::shipped("clean").expect("clean look");
        let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("resolved look");
        let doc = json!({
            "format":1, "profile":"scene", "size":[160,120], "camera":"cam",
            "transport":{"span":"2s","frame_rate":[60,1]},
            "shots":{"close":{"camera":"cam","start":"0s","end":"2s","move":"hold",
                "target":[0,0,0],"orbit":{"azimuth":-25,"elevation":42,"distance":3}}},
            "items":{
                "cam":{"id":"cam","kind":"camera@1","order":"a0","params":{
                    "projection":"perspective","position":[0,0,8],"target":[0,0,0],"fov":40}},
                "card":{"id":"card","kind":"mark.box@1","order":"a1","params":{
                    "size":[1.2,0.1,0.9],"paint":{"fill":{"role":"ground"}}}},
                "art":{"id":"art","kind":"inset@1","order":"a2","params":{
                    "face":"card#top","size":[1.2,0.9],"px_per_unit":100,
                    "content":{"t":{"kind":"text@1","order":"a0","at":{"pos":[20,5,0]},
                        "params":{"font":"serif","size":60,"box":{"w":110,"h":80},
                        "text":"A","paint":{"fill":{"role":"ink"}}}}}}}
            }
        });
        let mut played = Played::new(sealed, &doc, &[], &|_| None, look).expect("played");
        played.frame(crate::play::FLICKS);
        let mut draw = Draw::new(Arc::new(deep_images::Store::memory()));
        let Frame::Scene(scene, _, _, _) = draw.frame(&played, [160, 120], &Maps::new(), None)
        else {
            panic!("expected a 3D scene");
        };
        let distance = deep_canvas::camera::length(scene.camera.eye);
        let printed = scene.pictures.iter().any(|p| {
            scene
                .texels
                .get(&p.key)
                .is_some_and(|t| t.data.as_chunks::<4>().0.iter().any(|rgba| rgba[3] > 0))
        });
        assert!(
            (distance - 3.0).abs() < 1e-6 && printed,
            "distance {distance}, printed {printed}"
        );
    }
}
#[cfg(all(test, feature = "full"))]
mod tests;
