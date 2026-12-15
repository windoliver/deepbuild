//! A frame as the player draws it, as the app's renders draw it: a 2D document's writer layers by
//! Vello CPU over the look's ground (sRGB-encoded RGBA, rows top-down); a 3D document's scene for
//! scene3d's renderer on the GPU, with its 2D writer layers to lay over it. A set without the 3D
//! module (#1490) draws every frame as a 2D one: the export gives it no 3D document.

use std::sync::Arc;

#[cfg(feature = "full")]
use deep_canvas_scene3d::contributed::Fills;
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
/// stage (one of materials shades it in the renderer). The other shipped effects stay off.
#[cfg(feature = "full")]
pub type Light = deep_effects_render::frame::Settings;

/// What a frame draws.
pub enum Frame {
    /// A 2D frame's pixels.
    Pixels(Vec<u8>),
    /// A 3D frame's scene and look, the light its post stage draws, and its 2D writer layers'
    /// straight RGBA with no ground.
    #[cfg(feature = "full")]
    Scene(Box<Scene>, Box<Look3>, Box<Light>, Vec<u8>),
}

/// The player's painter and the store its pictures come from: the bundle, held in memory.
pub struct Draw {
    renderer: Renderer,
    store: Arc<deep_images::Store>,
    #[cfg(feature = "full")]
    labels: Labels,
    #[cfg(feature = "full")]
    pub look: Look3,
}

impl Draw {
    pub fn new(store: Arc<deep_images::Store>) -> Draw {
        #[cfg(feature = "full")]
        {
            let held = store.clone();
            deep_canvas_scene3d::terrain::set_reader(Box::new(move |sha: &str| {
                held.read(&deep_images::hash_of(sha)?).ok()
            }));
        }
        Draw {
            renderer: Renderer::new(),
            store,
            #[cfg(feature = "full")]
            labels: Labels::new(),
            #[cfg(feature = "full")]
            look: Look3::from_roles(Default::default()),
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
        if has_3d(p.document()) {
            return self
                .scene(p, px, maps, viewed, &|| fill([0, 0, 0, 0]))
                .unwrap_or_else(|| Frame::Pixels(fill([r, g, b, 255])));
        }
        Frame::Pixels(
            self.layers(p, px, Some(p.ground), viewed)
                .unwrap_or_else(|| fill([r, g, b, 255])),
        )
    }

    /// The session's 2D writer layers at `px`, over `ground` when given.
    fn layers(
        &mut self,
        p: &Played,
        px: [u16; 2],
        ground: Option<[u8; 3]>,
        viewed: Option<&deep_canvas::camera::Pose>,
    ) -> Option<Vec<u8>> {
        let mut painted = p.painted()?;
        let own = painted.camera.is_some() || p.document().get("camera").is_none();
        if let Some(pose) = viewed.filter(|_| own) {
            let [w, h] = painted.size;
            painted.camera = Some(deep_canvas_marks::drawn::View {
                target: [pose.target[0], pose.target[1]],
                k: w / pose.view_width,
                center: [w / 2.0, h / 2.0],
            });
        }
        let drawn = self.renderer.prepare_drawing(&painted, &self.store).ok()?;
        Some(self.renderer.raster(&drawn, px, ground))
    }

    #[cfg(feature = "full")]
    pub fn evaluated(
        &mut self,
        p: &Played,
        doc: &serde_json::Value,
        px: [u16; 2],
    ) -> Option<(Scene, Look3)> {
        let store = self.store.clone();
        let read = move |sha: &str| store.read(&deep_images::hash_of(sha)?).ok();
        let fills = Fills {
            outlines: &p.sealed.outlines,
            module: &p.sealed.fills,
            planted: None,
            memo: None,
            clock_ms: None,
            logic: None,
        };
        deep_play::scene::evaluate_in(
            doc,
            p.t(),
            self.look.clone(),
            px,
            &mut self.labels,
            &read,
            fills,
        )
        .ok()
    }

    /// A 3D frame: the scene evaluated at the session's time, with its 2D writer layers to lay
    /// over it (`clear`'s where it has none); none when the scene is refused.
    #[cfg(feature = "full")]
    fn scene(
        &mut self,
        p: &Played,
        px: [u16; 2],
        maps: &Maps,
        viewed: Option<&deep_canvas::camera::Pose>,
        clear: &dyn Fn() -> Vec<u8>,
    ) -> Option<Frame> {
        let shown = p.shown();
        let posed = viewed.map(|pose| {
            let mut doc = shown.clone().into_owned();
            deep_canvas_scene3d::follow::posed(&mut doc, pose);
            doc
        });
        let (mut scene, look) = self.evaluated(p, posed.as_ref().unwrap_or(&shown), px)?;
        for (map, of) in map_uses(&scene) {
            // A mode the document's own material doesn't name draws the image's own chain.
            if let Some(t) = maps.get(&map).or_else(|| maps.get(&of.sha)) {
                scene.texels.insert(map, t.clone());
            }
        }
        let seconds = p.t() as f64 / crate::play::FLICKS as f64;
        let seed = deep_canvas::document::seed(p.document());
        let all = deep_effects_render::scene::settings(
            &scene,
            &serde_json::Value::Null,
            &look,
            &[],
            seconds,
            seed,
            deep_effects_render::scene::Seeding::Item,
        );
        let light = Light {
            shadow: all.shadow,
            t: all.t,
            ..Light::default()
        };
        let over = self.layers(p, px, None, None).unwrap_or_else(clear);
        Some(Frame::Scene(
            Box::new(scene),
            Box::new(look),
            Box::new(light),
            over,
        ))
    }
}

#[cfg(all(test, feature = "full"))]
mod tests;
