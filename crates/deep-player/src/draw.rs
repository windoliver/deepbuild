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
}

impl Draw {
    pub fn new(store: Arc<deep_images::Store>) -> Draw {
        Draw {
            renderer: Renderer::new(),
            store,
            #[cfg(feature = "full")]
            labels: Labels::new(),
        }
    }

    /// The frame the session last evaluated, at `size` pixels, a 3D frame's maps from `maps` (by
    /// their keys, as the player made them ready at load).
    pub fn frame(
        &mut self,
        p: &Played,
        size: [u32; 2],
        #[cfg_attr(not(feature = "full"), allow(unused_variables))] maps: &Maps,
        #[cfg_attr(not(feature = "full"), allow(unused_variables))] viewed: Option<
            &deep_canvas::camera::Pose,
        >,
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
            self.layers(p, px, Some(p.ground))
                .unwrap_or_else(|| fill([r, g, b, 255])),
        )
    }

    /// The session's 2D writer layers at `px`, over `ground` when given.
    fn layers(&mut self, p: &Played, px: [u16; 2], ground: Option<[u8; 3]>) -> Option<Vec<u8>> {
        let painted = p.painted()?;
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
        let stood = deep_play::popup::lowered(doc, p.t());
        deep_play::scene::evaluate(
            stood.as_ref().unwrap_or(doc),
            p.t(),
            &p.look.light,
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
        let over = self.layers(p, px, None).unwrap_or_else(clear);
        Some(Frame::Scene(
            Box::new(scene),
            Box::new(look),
            Box::new(light),
            over,
        ))
    }
}

#[cfg(test)]
#[cfg(feature = "full")]
mod tests {
    use super::*;
    use serde_json::json;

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
                .is_some_and(|t| t.data.chunks_exact(4).any(|rgba| rgba[3] > 0))
        });
        assert!(
            (distance - 3.0).abs() < 1e-6 && printed,
            "distance {distance}, printed {printed}"
        );
    }
}
