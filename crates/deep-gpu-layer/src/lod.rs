//! Level of detail and the light cut in a view3d session (issue #425; tests/acceptance/425/README.md,
//! Assumed surfaces 1–3): each frame's bands, blend levels and mesh levels from scene3d's pure
//! selection, resolved into what the renderer draws, and the light policy at the frame's view,
//! reported as the CPU computed them from the canonical view. The planted wrong programs keep
//! session state, read the wall clock or an earlier frame, or the drawn frame's scale; the shipped
//! selection reads only the view.

use std::collections::{BTreeMap, VecDeque};
use std::time::{Duration, Instant};

use deep_canvas_scene3d::light::{self, Policy};
use deep_canvas_scene3d::lod::{self, bands_at, errors_px, level_at, Choice, Show, OF};
use deep_canvas_scene3d::scene::{Camera, Scene};
use serde_json::{json, Value};

use crate::collection_lod::Bands;
use crate::Planted;

/// A band change fades over this much of the host's clock in the planted program.
const FADE: Duration = Duration::from_millis(250);

#[derive(Default)]
pub struct Selection {
    planted: Option<Planted>,
    /// The planted programs' session state: each item's last bands, a fade's start, the last
    /// frame's camera, and the lights last shaded.
    held: BTreeMap<String, Vec<Show>>,
    fading: BTreeMap<String, (Vec<Show>, Instant)>,
    last_camera: Option<Camera>,
    shaded: Vec<String>,
    /// What the last selection read (the view and every leveled solid) and what it chose: a frame
    /// that reads the same keeps it, so a still view selects nothing (#2017).
    last: Option<(u64, Vec<Choice>)>,
    /// The terrain tiles this frame selected afresh (#2017: `counts`' `terrain_tiles_selected`).
    pub tiles_selected: usize,
    pub collections: crate::collection_lod::Collections,
    traced: bool,
}

pub struct Chosen {
    pub items: Vec<Choice>,
    collections: Vec<Bands>,
}

impl Selection {
    pub fn new(planted: Option<Planted>) -> Selection {
        Selection {
            planted,
            ..Selection::default()
        }
    }

    pub fn of(
        planted: Option<Planted>,
        doc: &Value,
        assets: &BTreeMap<String, std::path::PathBuf>,
        traced: bool,
    ) -> Result<Selection, crate::refusal::Refusal> {
        let ignores_edits = planted == Some(Planted::CollectionProxyIgnoresMemberEdit);
        Ok(Selection {
            collections: crate::collection_lod::Collections::of(doc, assets, ignores_edits)?,
            traced,
            ..Selection::new(planted)
        })
    }

    pub fn rows(&self, chosen: &Chosen) -> Value {
        rows(&chosen.items, &self.collections.rows(&chosen.collections))
    }

    /// The frame's choices and light cut: computed, drawn into `scene`, and returned for the
    /// report. `scale` is the internal scale the frame draws at; `noop` that no GPU draws it.
    pub fn apply(&mut self, scene: &mut Scene, scale: f64, noop: bool) -> (Chosen, Policy) {
        let key = read_by_selection(scene);
        let mut choices = match &self.last {
            Some((k, chosen)) if *k == key => {
                self.tiles_selected = 0;
                chosen.clone()
            }
            _ => {
                let chosen = lod::select(scene);
                self.tiles_selected = chosen.iter().filter(|c| c.tile.is_some()).count();
                self.last = Some((key, chosen.clone()));
                chosen
            }
        };
        let camera = scene.camera.clone();
        let solids: Vec<_> = scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .filter(|s| s.lod.is_some())
            .collect();
        for (c, s) in choices.iter_mut().zip(&solids) {
            let lod = s.lod.as_ref().expect("filtered");
            match self.planted {
                Some(Planted::BandHysteresis) => {
                    if let Some(held) = self.held.get(&c.item).filter(|h| h.len() == 1) {
                        let wide = bands_at(&lod.bands, lod.margin + 0.1, c.size_px);
                        if *held != c.bands && wide.0.len() == 2 {
                            c.bands = held.clone();
                            c.blend = None;
                        }
                    }
                    self.held.insert(c.item.clone(), c.bands.clone());
                }
                Some(Planted::BandFadeByWallClock) => {
                    let last = self.held.insert(c.item.clone(), c.bands.clone());
                    if let Some(old) = last.filter(|o| *o != c.bands) {
                        self.fading.insert(c.item.clone(), (old, Instant::now()));
                    }
                    if let Some((old, at)) = self.fading.get(&c.item) {
                        let gone = at.elapsed().as_secs_f64() / FADE.as_secs_f64();
                        if gone < 1.0 {
                            c.bands = vec![old[0], *c.bands.last().expect("a band")];
                            c.blend = Some((gone * f64::from(OF)) as u32);
                        }
                    }
                }
                Some(Planted::LevelByEarlierFrame) if c.level.is_some() => {
                    let cam = self.last_camera.as_ref().unwrap_or(&camera);
                    let e = errors_px(cam, &s.model, lod);
                    c.level = Some(level_at(&e, lod.lod_px));
                    c.errors_px = Some(e);
                    c.triangles = c.level.map(|l| lod::triangles(c, lod, l));
                }
                // #2017's planted selection by distance alone: the level a 1920 × 1080 view from
                // the same pose gives the tile, at every size; its errors stay as shipped.
                Some(Planted::TerrainLodByDistance) if c.tile.is_some() => {
                    let k = 1920.0 / camera.size[0].max(camera.size[1]);
                    let mut hd = camera.clone();
                    hd.scale *= k;
                    hd.size = camera.size.map(|v| v * k);
                    hd.centre = camera.centre.map(|v| v * k);
                    c.level = Some(level_at(&errors_px(&hd, &s.model, lod), lod.lod_px));
                    c.triangles = c.level.map(|l| lod::triangles(c, lod, l));
                }
                Some(Planted::BlendLevelOnGpu) => {
                    let drawn = (c.size_px as f32 * scale as f32) as f64;
                    let (bands, blend) = bands_at(&lod.bands, lod.margin, drawn);
                    c.bands = bands;
                    c.blend = if noop { None } else { blend };
                }
                _ => {}
            }
        }
        self.last_camera = Some(camera);
        let policy = self.cut(scene);
        if !self.traced {
            let texels =
                deep_scene3d_render::shadow_texels(scene, deep_scene3d_render::shadow::SIZE);
            lod::shadow_levels(scene, &mut choices, texels);
        }
        deep_scene3d_render::proxy::made(scene);
        drawn_triangles(scene, &mut choices);
        lod::resolve(scene, &choices);
        let chosen = Chosen {
            items: choices,
            collections: self.collections.apply(scene),
        };
        (chosen, policy)
    }

    pub fn follow(&self, scene: &mut Scene, Chosen { items, collections }: &Chosen) {
        deep_scene3d_render::proxy::made(scene);
        let leveled = (scene.layers.iter().flat_map(|l| &l.solids)).filter(|s| s.lod.is_some());
        if leveled.map(|s| &s.id).eq(items.iter().map(|c| &c.item)) {
            lod::resolve(scene, items);
        } else {
            let mut held: BTreeMap<&str, VecDeque<&Choice>> = BTreeMap::new();
            for c in items {
                held.entry(&c.item).or_default().push_back(c);
            }
            let mut followed = lod::select(scene);
            for own in &mut followed {
                let held = held.get_mut(own.item.as_str());
                if let Some(choice) = held.and_then(VecDeque::pop_front) {
                    *own = choice.clone();
                }
            }
            lod::resolve(scene, &followed);
        }
        self.collections.follow(scene, collections);
    }

    /// The light cut at the scene's view: the policy's, or the planted one held by session
    /// hysteresis, which the scene then draws.
    fn cut(&mut self, scene: &mut Scene) -> Policy {
        let mut policy = light::policy(&scene.lights, &scene.camera);
        if self.planted != Some(Planted::LightCutHysteresis) {
            return policy;
        }
        let scores = light::scores(&scene.lights, &scene.camera);
        let index = |id: &str| scene.lights.iter().position(|l| l.id == id);
        let cut = policy
            .shaded
            .iter()
            .map(|&(i, _)| scores[i])
            .fold(f64::INFINITY, f64::min);
        for held in std::mem::take(&mut self.shaded) {
            let Some(h) = index(&held) else { continue };
            if policy.shaded.iter().any(|&(i, _)| i == h) || scores[h] < 0.9 * cut {
                continue;
            }
            // Kept shaded in place of the weakest light shaded now that wasn't before.
            if let Some(k) = policy
                .shaded
                .iter()
                .enumerate()
                .min_by(|a, b| scores[a.1 .0].total_cmp(&scores[b.1 .0]))
                .map(|(k, _)| k)
            {
                let (out, w) = policy.shaded[k];
                policy.shaded[k] = (h, w);
                policy.left_out.retain(|id| *id != held);
                policy.left_out.push(scene.lights[out].id.clone());
            }
        }
        self.shaded = policy
            .shaded
            .iter()
            .map(|&(i, _)| scene.lights[i].id.clone())
            .collect();
        scene.light_cut = Some(policy.clone());
        policy
    }
}

/// #2738: a choice of an item drawn from a mesh without levels counts the triangles its bands
/// draw in the color pass, as a leveled one does: the full mesh, the proxy the renderer made (the
/// full mesh where it made none), a box's 12. Choices are in `select`'s order.
fn drawn_triangles(scene: &Scene, choices: &mut [Choice]) {
    let leveled = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| s.lod.is_some());
    for (c, s) in choices.iter_mut().zip(leveled) {
        let (None, Some(lod), Some(mesh)) = (c.triangles, &s.lod, &s.mesh) else {
            continue;
        };
        let full = mesh.triangles() as u64;
        c.triangles = Some(
            c.bands
                .iter()
                .map(|b| match b {
                    Show::Full => full,
                    Show::Proxy => lod
                        .proxy_mesh
                        .as_ref()
                        .map_or(full, |l| l.mesh.triangles() as u64),
                    Show::Box => 12,
                    _ => 0,
                })
                .sum(),
        );
    }
}

/// A hash of what the selection reads: the view, and each leveled solid's place, levels, bounds,
/// bands and lod_px (#2017).
fn read_by_selection(scene: &Scene) -> u64 {
    use std::hash::{Hash, Hasher};
    let c = &scene.camera;
    let mut bits: Vec<u64> = Vec::new();
    let mut f = |v: f64| bits.push(v.to_bits());
    for v in c
        .size
        .iter()
        .chain(&c.eye)
        .chain(&c.right)
        .chain(&c.up)
        .chain(&c.forward)
    {
        f(*v);
    }
    for v in c.centre.iter().chain(&c.roll) {
        f(*v);
    }
    for v in [c.scale, c.near, c.far, f64::from(u8::from(c.perspective))] {
        f(v);
    }
    let mut h = std::collections::hash_map::DefaultHasher::new();
    for s in scene.layers.iter().flat_map(|l| &l.solids) {
        let Some(lod) = &s.lod else { continue };
        for v in s.model.iter().flatten().chain(lod.bounds.iter().flatten()) {
            f(*v);
        }
        for v in [lod.lod_px, lod.margin, lod.extent] {
            f(v);
        }
        for l in &lod.levels {
            f(l.error);
            l.hash.hash(&mut h);
        }
        for (below, _) in &lod.bands {
            f(*below);
        }
        s.id.hash(&mut h);
        lod.tile.hash(&mut h);
        lod.bands.len().hash(&mut h);
        lod.proxy.is_some().hash(&mut h);
    }
    bits.hash(&mut h);
    h.finish()
}

/// The frame's `lod` rows (Assumed surfaces 1): one per leveled item, and one per terrain plate
/// with each of its tiles' level and errors (#2017).
pub fn rows(choices: &[Choice], collections: &[Value]) -> Value {
    let mut plates: Vec<(&str, Vec<Value>)> = Vec::new();
    for c in choices {
        let Some(tile) = c.tile else { continue };
        let row = json!({"tile": tile, "level": c.level, "errors_px": c.errors_px});
        match plates.iter_mut().find(|(id, _)| *id == c.item) {
            Some((_, tiles)) => tiles.push(row),
            None => plates.push((&c.item, vec![row])),
        }
    }
    let items = choices.iter().filter(|c| c.tile.is_none()).map(|c| {
        json!({
            "item": c.item,
            "bands": c.bands.iter().map(|b| b.name()).collect::<Vec<_>>(),
            "blend": c.blend.filter(|_| c.bands.len() == 2).map(|l| json!({"level": l, "of": OF})),
            "level": c.level,
            "errors_px": c.errors_px,
            "triangles": c.triangles,
            "shadow_level": c.shadow_level,
        })
    });
    let plates = plates
        .into_iter()
        .map(|(item, tiles)| json!({"item": item, "tiles": tiles}));
    json!(items
        .chain(plates)
        .chain(collections.iter().cloned())
        .collect::<Vec<_>>())
}

/// A terrain plate's tiles before the selection draws them: each its tile, its place and its
/// levels (#2017).
pub type Tiles = Vec<(
    [u32; 2],
    deep_canvas_scene3d::scene::Affine3,
    std::sync::Arc<lod::Lod>,
)>;

/// Plate `item`'s tiles in `scene`, before the selection resolves them.
pub fn tiles_of(scene: &Scene, item: &str) -> Tiles {
    scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| s.id == item)
        .filter_map(|s| Some((s.lod.as_ref()?.tile?, s.model, s.lod.clone()?)))
        .collect()
}

/// What a frame's ground points read the plate's light from (#1381): the scene, the key sun's
/// last cascade's far end along the view axis (none without its cascades), and the plants.
pub struct Light<'a> {
    pub scene: &'a Scene,
    pub last_split: Option<f64>,
    pub unbaked: bool,
    pub by_slope: bool,
}

impl Light<'_> {
    /// The key sun's visibility and the sky's occlusion the plate's pixels read at `p`
    /// (tests/acceptance/1381/README.md: Assumed surfaces 3), from the same table, sun and
    /// interpolation as scene3d.wgsl's `horizon_at`. The visibility past the last cascade is the
    /// horizon's; nearer, the cascades' own shadow, which the CPU doesn't hold, reads null. A
    /// plate without a table reads 1 and 1.
    fn read(
        &self,
        mesh: &deep_canvas_scene3d::geom::Mesh,
        model: &deep_canvas_scene3d::scene::Affine3,
        p: [f64; 3],
    ) -> (Value, f64) {
        let table = mesh.horizon.as_deref().filter(|_| !self.unbaked);
        let cam = &self.scene.camera;
        let depth = (0..3)
            .map(|k| (p[k] - cam.eye[k]) * cam.forward[k])
            .sum::<f64>();
        let sun = self.scene.sun.as_ref().filter(|s| s.shadow);
        let toward = sun.map_or([0.0, 1.0, 0.0], |s| s.toward);
        let [lit, sky] = table.map_or([1.0, 1.0], |h| {
            deep_canvas_scene3d::horizon::reading(h, model, p, toward)
        });
        let lit = match self.last_split {
            None => json!(1.0),
            Some(far) if depth > far => json!(lit),
            Some(_) => Value::Null,
        };
        let sky = match table {
            Some(h) if self.by_slope => {
                0.5 + 0.5
                    * deep_canvas_scene3d::horizon::full_normal(h, mesh, model, p)
                        .map_or(1.0, |n| n[1])
            }
            _ => sky,
        };
        (lit, sky)
    }
}

/// The frame's `ground_points` (#2017; Assumed surfaces 2): for each (x, z) asked, the tile of
/// `item` that holds it, the level this frame draws that tile at, and the height of the surface
/// it draws there, from the level's own triangles as the vertex stage places them; and there the
/// key sun's visibility and the sky's occlusion the plate reads (#1381).
pub fn ground_points(
    item: &str,
    at: &[[f64; 2]],
    tiles: &Tiles,
    choices: &[Choice],
    light: &Light<'_>,
) -> Value {
    json!(at
        .iter()
        .map(|&[x, z]| {
            let hit = tiles.iter().find_map(|(tile, model, lod)| {
                let level = choices
                    .iter()
                    .find(|c| c.item == item && c.tile == Some(*tile))?
                    .level?;
                let mesh = &lod.levels.get(level)?.mesh;
                let y = deep_canvas_scene3d::terrain::drawn_height(mesh, model, x, z)?;
                Some((*tile, level, y, light.read(mesh, model, [x, y, z])))
            });
            match hit {
                Some((tile, level, y, (lit, sky))) => json!({
                    "at": [x, z], "tile": tile, "level": level, "y": y,
                    "sun_visibility": lit, "occlusion": sky,
                }),
                None => json!({"at": [x, z], "tile": null, "level": null, "y": null}),
            }
        })
        .collect::<Vec<_>>())
}

/// The frame's `light_cut` (Assumed surfaces 2): the key lights the policy shades and leaves
/// out, and the fill lights the view shades, in the policy's order, each with its range (#1634).
pub fn cut_json(scene: &Scene, policy: &Policy) -> Value {
    let scores = light::scores(&scene.lights, &scene.camera);
    json!({
        "shaded": policy
            .shaded
            .iter()
            .map(|&(i, w)| json!({"light": scene.lights[i].id, "weight": w}))
            .collect::<Vec<_>>(),
        "left_out": policy.left_out,
        "fill": light::fill_order(&scene.lights, &scores)
            .iter()
            .map(|&(i, _)| json!({"light": scene.lights[i].id, "range": scene.lights[i].range}))
            .collect::<Vec<_>>(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Labels};

    fn balls_seen_from(distance: f64, names: &[&str]) -> Scene {
        let cam = json!({"kind": "camera@1", "layer": "main", "order": "a0", "params": {"projection": "perspective", "position": [0, 0, distance], "target": [0, 0, 0], "fov": 40}});
        let ball = json!({"kind": "ball@1", "layer": "main", "order": "a1", "params": {"radius": 1}, "lod": {"bands": [{"below_px": 60, "show": "box"}]}});
        let mut doc = json!({"profile": "scene", "size": [320, 240], "camera": "cam", "layers": {"main": {"writer": "a", "order": "a0"}}, "items": {"cam": cam}});
        for name in names {
            doc["items"][*name] = ball.clone();
        }
        let look = Look3::read(&json!({"roles": {"ink": "#202020", "muted": "#808080"}}))
            .expect("the look reads");
        evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates")
    }

    #[test]
    fn a_moment_keeps_its_frames_levels_while_another_item_fades_in() {
        let mut selection = Selection::new(None);
        let (chosen, _) = selection.apply(&mut balls_seen_from(9.0, &["near"]), 1.0, false);
        let mut moment = balls_seen_from(20.0, &["fading", "near"]);
        selection.follow(&mut moment, &chosen);
        let boxed: Vec<(&str, bool)> = (moment.layers[0].solids.iter())
            .map(|s| (s.id.as_str(), s.mesh.is_none()))
            .collect();
        assert_eq!(boxed, [("fading", true), ("near", false)]);
    }
}
