//! Labels in depth (issue #381; canvas primitives: Marks in 3D, "mark.text draws from the core's
//! glyph atlas over the one shaper"). A label's text is shaped by the one shaper from the spec a 2D
//! text of that text, font and size is shaped from, so its glyph run is the 2D run. Its glyphs come
//! from the core's glyph atlas, rasterized by Vello CPU at the label's size on screen quantized in
//! steps of about 12%, on pages evicted least recently used; the GPU layer draws one textured quad
//! per glyph from the atlas pages, in any size space and facing.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_text::{face_of, raster_size, Atlas, Page, Placed, Role, Shaped, Shaper, Spec, PHASES};
pub use deep_text::{PAGE, PAGES};

use crate::memo::{Files, Memo};

/// The em a world-size label's run is shaped at: its size is in meters, so its glyphs scale.
pub const WORLD_EM_PX: f32 = 64.0;
/// The em the planted `fixed_em` labels are shaped at, as the base's masks were.
const MASK_EM_PX: f32 = 64.0;

/// One glyph of a label: the shaped run's glyph and where its raster sits in the atlas.
#[derive(Clone, Debug, PartialEq)]
pub struct Glyph {
    /// The bundled font file the glyph's face comes from.
    pub file: &'static str,
    /// The size in px the run was shaped at.
    pub size: f32,
    pub id: u32,
    /// The glyph's origin in the run, in px from the top left of its layout box, on its baseline.
    pub x: f32,
    pub y: f32,
    pub grapheme: usize,
    /// Its raster in the atlas, and the device size it was rasterized at; `None` with no ink.
    pub atlas: Option<Placed>,
    pub raster: f32,
    /// The glyph's quad from the label's centre, in ems of the run, x right and y down:
    /// `[x, y, w, h]`.
    pub rect: [f32; 4],
}

/// One atlas page as a frame samples it: its alpha bytes (`PAGE` wide) at a generation, a
/// number no copy of any page had before, so it changes whenever the bytes do.
#[derive(Clone, Debug)]
pub struct AtlasPage {
    pub generation: u32,
    pub bytes: Arc<[u8]>,
}

/// Pages are told apart by generation: a page's bytes change only with it.
impl PartialEq for AtlasPage {
    fn eq(&self, other: &Self) -> bool {
        self.generation == other.generation
    }
}

/// The labels' shaper, their runs (shaped once per text, role and size) and the core's atlas.
pub struct Labels {
    shaper: Shaper,
    atlas: Atlas,
    /// The pages as frames last took them, each with the atlas page's generation and the rects
    /// written to it when copied; copied again when either moves on, as glyphs a frame never
    /// placed before are written to a page an earlier frame took (#508).
    pages: Vec<(AtlasPage, (u32, u64))>,
    /// The generation the next copy takes.
    copies: u32,
    runs: BTreeMap<(String, Role, u32), Arc<Shaped>>,
    /// #381 AC1's wrong program (`deep-gpu run --planted label_mask`): the base's path, each label
    /// shaped at a fixed em for a mask of its own, with nothing placed in the atlas.
    pub fixed_em: bool,
    placed: bool,
    /// #450: whole trails' samples, taken once at check and kept by their source chain's key for
    /// the session that evaluates the scene, so a frame never takes them again.
    pub(crate) trails: crate::trail::Held,
    /// #265: the places trails and wakes read at earlier times, kept by their document.
    pub(crate) places: crate::trail::Memo,
    memo: Arc<Memo>,
    files: Arc<Files>,
}

impl Default for Labels {
    fn default() -> Self {
        Self::new()
    }
}

impl Labels {
    pub fn new() -> Self {
        Self::sharing(Arc::default())
    }

    pub fn sharing(memo: Arc<Memo>) -> Self {
        Labels {
            shaper: Shaper::new(),
            atlas: Atlas::new(),
            pages: Vec::new(),
            copies: 0,
            runs: BTreeMap::new(),
            fixed_em: false,
            placed: true,
            trails: Default::default(),
            places: Default::default(),
            memo,
            files: Arc::default(),
        }
    }

    pub fn reading(files: Arc<Files>) -> Self {
        Labels {
            files,
            ..Self::new()
        }
    }

    pub fn unplaced() -> Self {
        Labels {
            placed: false,
            ..Self::new()
        }
    }

    pub fn memo(&self) -> &Arc<Memo> {
        &self.memo
    }

    pub(crate) fn files(&self) -> &Arc<Files> {
        &self.files
    }

    pub fn twin(&self) -> Labels {
        Labels {
            files: self.files.clone(),
            ..Labels::sharing(self.memo.clone())
        }
    }

    /// The atlas pages, as the frame's glyphs sample them.
    pub(crate) fn pages(&mut self) -> Vec<AtlasPage> {
        let pages: &[Page] = self.atlas.pages();
        self.pages.truncate(pages.len());
        for (i, page) in pages.iter().enumerate() {
            let source = (page.generation(), page.written());
            if self.pages.get(i).is_none_or(|(_, s)| *s != source) {
                let fresh = AtlasPage {
                    generation: self.copies,
                    bytes: Arc::from(page.bytes()),
                };
                self.copies += 1;
                match self.pages.get_mut(i) {
                    Some(p) => *p = (fresh, source),
                    None => self.pages.push((fresh, source)),
                }
            }
        }
        self.pages.iter().map(|(p, _)| p.clone()).collect()
    }

    /// Starts a frame: pages none of its labels draw from age for eviction.
    pub(crate) fn begin(&mut self) {
        self.atlas.tick();
    }

    /// Starts the atlas over when a frame's glyphs found no room on any page; true when it did,
    /// and the frame must place its glyphs again.
    pub(crate) fn make_room(&mut self) -> bool {
        self.atlas.make_room()
    }

    /// `text`'s run in `role` at `size` px, shaped on first sight: its box in px, and its glyphs.
    pub fn run(&mut self, text: &str, role: Role, size: f32) -> ([f64; 2], Vec<Glyph>) {
        let size = if self.fixed_em { MASK_EM_PX } else { size };
        let spec = Spec {
            family: role.family(),
            fallback: &[],
            lang: None,
            size,
            ..Spec::label(text)
        };
        let shaper = &mut self.shaper;
        let shaped = self
            .runs
            .entry((text.to_string(), role, size.to_bits()))
            .or_insert_with(|| shaper.shape(&spec));
        let glyphs = shaped
            .glyphs
            .iter()
            .map(|g| Glyph {
                file: face_of(&g.font).map_or("", |f| f.file),
                size: g.size,
                id: g.id,
                x: g.x,
                y: g.y,
                grapheme: g.grapheme,
                atlas: None,
                raster: 0.0,
                rect: [0.0; 4],
            })
            .collect();
        (
            [f64::from(shaped.width), f64::from(spec.line_height())],
            glyphs,
        )
    }

    /// Places a label's glyphs in the atlas at `em_px`, the device px one em of its run takes
    /// on screen, quantized; `bounds` is its box in run px. A screen-size label (`world` false)
    /// is a 2D text at its size instead (#1174): each glyph rasterized at that size and at its
    /// pen's phase within its pixel, with its quad in whole pixels off the label's centre less
    /// the fraction of its half box ([`half_fraction`]), where the renderer snaps the box's top
    /// left to the device pixel grid as 2D text's is, so it draws texel for texel.
    pub(crate) fn place(
        &mut self,
        text: &str,
        role: Role,
        glyphs: &mut [Glyph],
        bounds: [f64; 2],
        em_px: f64,
        world: bool,
    ) {
        if self.fixed_em || !self.placed {
            return;
        }
        let raster = if world {
            raster_size(em_px)
        } else {
            em_px as f32
        };
        let shaper = &mut self.shaper;
        let Some(size) = glyphs.first().map(|g| g.size) else {
            return;
        };
        let shaped = self
            .runs
            .entry((text.to_string(), role, size.to_bits()))
            .or_insert_with(|| {
                shaper.shape(&Spec {
                    family: role.family(),
                    fallback: &[],
                    lang: None,
                    size,
                    ..Spec::label(text)
                })
            });
        let k = size / raster;
        let [w, h] = [bounds[0] as f32, bounds[1] as f32];
        for (glyph, g) in glyphs.iter_mut().zip(&shaped.glyphs) {
            glyph.raster = raster;
            if !world && size == raster {
                let pen = [g.x - (w / 2.0).floor(), g.y - (h / 2.0).floor()];
                let steps = pen.map(|v| (v * f32::from(PHASES)).round());
                let whole = steps.map(|s| (s / f32::from(PHASES)).floor());
                let phase = [0, 1].map(|i| (steps[i] - whole[i] * f32::from(PHASES)) as u8);
                glyph.atlas = self
                    .atlas
                    .glyph_at(&g.font, g.id, &g.coords, raster, phase, g.skew);
                if let Some(p) = glyph.atlas {
                    glyph.rect = [
                        (whole[0] + p.left as f32) / size,
                        (whole[1] + p.top as f32) / size,
                        p.w as f32 / size,
                        p.h as f32 / size,
                    ];
                }
                continue;
            }
            glyph.atlas = self.atlas.glyph(&g.font, g.id, &g.coords, raster);
            if let Some(p) = glyph.atlas {
                glyph.rect = [
                    (g.x + p.left as f32 * k - w / 2.0) / size,
                    (g.y + p.top as f32 * k - h / 2.0) / size,
                    p.w as f32 * k / size,
                    p.h as f32 * k / size,
                ];
            }
        }
    }
}

/// The fraction of half a screen-size label's box, x and y: its centre less these is where its
/// box's top left falls a whole number of px from, which the renderer snaps (#1174).
pub fn half_fraction(bounds: [f64; 2]) -> [f32; 2] {
    bounds.map(|b| (b / 2.0).fract() as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A frame's labels and the pages it hands the renderer: each glyph's place, and the page
    /// as the frame samples it.
    fn frame(labels: &mut Labels, text: &str) -> (Vec<Glyph>, Vec<AtlasPage>) {
        labels.begin();
        let (bounds, mut glyphs) = labels.run(text, Role::Body, 13.0);
        labels.place(text, Role::Body, &mut glyphs, bounds, 13.0, false);
        (glyphs, labels.pages())
    }

    /// #508: a readout whose text changes between frames ("Spread 0.6" to "Spread 0.3") places
    /// glyphs it never placed before on a page an earlier frame already took; the frame's page
    /// carries their ink, at a generation the earlier frame's page didn't have, so the GPU
    /// uploads it again.
    #[test]
    fn a_glyph_placed_after_a_frame_took_its_page_is_on_the_page_the_next_frame_samples() {
        let mut labels = Labels::new();
        let (_, before) = frame(&mut labels, "Spread 0.6");
        let (glyphs, after) = frame(&mut labels, "Spread 0.3");
        let three = glyphs
            .iter()
            .filter_map(|g| g.atlas)
            .next_back()
            .expect("the 3 has ink");
        let page = &after[three.page as usize];
        let ink = (three.y..three.y + three.h)
            .flat_map(|y| (three.x..three.x + three.w).map(move |x| (x, y)))
            .any(|(x, y)| page.bytes[(y * PAGE + x) as usize] != 0);
        assert!(
            ink,
            "the 3 at {three:?} is blank on the page the frame samples"
        );
        assert_ne!(
            before[three.page as usize], *page,
            "the page took new ink at the generation the GPU already holds"
        );
    }

    #[test]
    fn a_mark_text_and_an_overlay_text_in_the_serif_or_hand_role_draw_from_its_face() {
        let look = crate::look::Look3::read(&serde_json::json!({"roles": {"ink": "#000000"}}))
            .expect("the look reads");
        for (font, file) in [
            ("serif", "SourceSerif4-Regular.ttf"),
            ("hand", "Caveat-Regular.ttf"),
        ] {
            let doc = serde_json::json!({
                "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
                "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
                "items": {
                    "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                        "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
                    "tag": {"id": "tag", "kind": "mark.text@1", "layer": "main", "name": "T", "order": "a1",
                        "params": {"text": "Ink", "font": font, "size": 13, "paint": {"fill": {"role": "ink"}}}},
                    "note": {"id": "note", "kind": "overlay.text@1", "layer": "main", "name": "N", "order": "a2",
                        "params": {"template": "Ink", "font": font, "size": 13}},
                }
            });
            let scene = crate::scene::evaluate(&doc, 0, &look, &mut Labels::new())
                .unwrap_or_else(|r| panic!("{font}: {r:?}"));
            let files: Vec<&str> = scene
                .layers
                .iter()
                .flat_map(|l| &l.labels)
                .chain(&scene.readouts)
                .flat_map(|l| l.glyphs.iter().map(|g| g.file))
                .collect();
            assert_eq!(files, [file; 6], "{font}");
        }
    }
}
