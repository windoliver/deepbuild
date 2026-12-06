//! 2D writer layers drawn by Vello CPU (canvas primitives: Render-back: "2D snapshots render with
//! Vello CPU"), as the app's headless renders and the web player both draw them (#172): a
//! revision evaluated at a time, drawn from the marks module's draw list at a size, with the scalar
//! SIMD level so the same bytes come out on every platform. The same raster, with no ground, is a
//! writer layer's picture in the window the app composes. Pictures come from a [`Source`]: the
//! app's evidence folder, or the web player's bundle held in memory.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use deep_canvas_marks::animated;
use deep_canvas_marks::modules::{self as modules, Run, StatusDrawing};
use deep_canvas_marks::noise_fill::{self, NoiseFill};
use deep_canvas_marks::path;
use deep_canvas_marks::scene::{self, Fill, Mark, Palette, Record, Rgb, Slot, StatusMark};
use deep_canvas_motion::eval;
use deep_canvas_motion::program::Program;
use deep_marks_vello::{brush, image, image_at, sampler, shape, Scopes};
use deep_text::{Align, Role, Shaper, Spec};
use serde_json::json;
use serde_json::{Map, Value};
use vello_cpu::kurbo::{Affine, BezPath, Circle, Rect, RoundedRect, Shape};
use vello_cpu::peniko::{ColorStop, Fill as FillRule, Gradient, ImageSampler};
use vello_cpu::{
    color::{AlphaColor, Srgb},
    Image, ImageSource, Pixmap, RasterizerSettings, RenderContext, RenderSettings, Resources,
};

mod visible;
mod written;

pub use visible::{visible, VISIBLE_ROWS};

/// Why a revision can't be drawn: the issue code and the path it names.
#[derive(Clone, Debug, PartialEq)]
pub struct Unfit {
    pub code: &'static str,
    pub path: String,
}

fn unfit<T>(code: &'static str, path: impl Into<String>) -> Result<T, Unfit> {
    Err(Unfit {
        code,
        path: path.into(),
    })
}

/// A revision's draw list at one time: the marks module's frame, and the status marks with the
/// legend.
pub struct Drawn {
    pub frame: scene::Frame,
    /// The core's boxes, in a build without marks2d: `(rect, color)` in the document's units.
    pub boxes: Vec<([f64; 4], Rgb)>,
    pub status: Arc<StatusDrawing>,
    /// Each video image mark's frame by its asset: one that isn't decoded yet can't settle a frame.
    images: BTreeMap<String, Arc<Pixmap>>,
    /// #1486: each still image mark's request of the image service, by item, and the store it
    /// reads; the level is the one the drawing's scale takes.
    pictures: Arc<Pictures>,
    /// Each text's run as the text module shaped it (#387), drawn as it is when its spec is the
    /// mark's; shared with the drawing, never copied (#2660).
    runs: Arc<BTreeMap<String, Arc<Run>>>,
    /// Each animated text's units ([`animated::Unit`]), one per glyph.
    animated: Arc<BTreeMap<String, Vec<animated::Unit>>>,
    /// #493: a 2D film's camera, from the document's units to its own pixels, where a shot
    /// moves it; the legend stays where it is.
    pub view: Option<Affine>,
    /// #1938: each item's noise fill as evaluated at t, which its rect draws in place of the
    /// fill's first stop.
    noise: BTreeMap<String, Arc<NoiseFill>>,
}

impl Drawn {
    /// #493: this draw list through a camera, with or without its status marks and legend, or
    /// those alone.
    pub fn part(&self, view: Option<Affine>, marks: bool, status: bool) -> Drawn {
        // The items a status mark draws are left out of the sides: their status draws once.
        let bound: std::collections::BTreeSet<&str> = self
            .status
            .marks
            .iter()
            .map(|m| m.mark.item.as_str())
            .collect();
        let mut frame = self.frame.clone();
        if !status {
            for layer in &mut frame.layers {
                if layer
                    .marks
                    .iter()
                    .any(|m| bound.contains(m.mark.item().split('#').next().unwrap_or_default()))
                {
                    let kept: Vec<_> = layer
                        .marks
                        .iter()
                        .filter(|m| {
                            !bound.contains(m.mark.item().split('#').next().unwrap_or_default())
                        })
                        .cloned()
                        .collect();
                    layer.marks = kept.into_iter().collect();
                }
            }
        }
        Drawn {
            frame: if marks {
                frame
            } else {
                scene::Frame {
                    size: self.frame.size,
                    ground: self.frame.ground,
                    layers: Vec::new(),
                }
            },
            boxes: if marks {
                self.boxes.clone()
            } else {
                Vec::new()
            },
            status: if status {
                self.status.clone()
            } else {
                Arc::new(StatusDrawing::default())
            },
            images: self.images.clone(),
            pictures: self.pictures.clone(),
            runs: self.runs.clone(),
            animated: self.animated.clone(),
            view,
            noise: self.noise.clone(),
        }
    }

    /// #493: each text's glyphs as drawn, in document units: each glyph's origin after its
    /// animators lift it, and its opacity.
    pub fn glyphs(&self) -> Map<String, Value> {
        let mut out = Map::new();
        for drawn in self.frame.layers.iter().flat_map(|l| &l.marks) {
            let Mark::Text {
                item, spec, origin, ..
            } = &drawn.mark
            else {
                continue;
            };
            let Some(run) = self.runs.get(item).filter(|r| r.spec == *spec) else {
                continue;
            };
            let units = self.animated.get(item);
            let glyphs: Vec<Value> = run
                .shaped
                .glyphs
                .iter()
                .enumerate()
                .map(|(k, g)| {
                    let unit = units.and_then(|u| u.get(k)).copied().unwrap_or(animated::UNIT);
                    json!({"x": origin[0] + f64::from(g.x), "y": origin[1] + f64::from(g.y) + unit[0],
                           "opacity": animated::faded(unit).clamp(0.0, 1.0)})
                })
                .collect();
            out.insert(item.clone(), Value::Array(glyphs));
        }
        out
    }

    /// #464: the same draw list with only the marks whose item `keep` takes: a print look's base
    /// frame without its inks, or one ink's coverage.
    pub fn only(&self, keep: impl Fn(&str) -> bool) -> Drawn {
        let mut frame = self.frame.clone();
        for l in &mut frame.layers {
            l.marks = (&l.marks)
                .into_iter()
                .filter(|m| keep(m.mark.item()))
                .cloned()
                .collect();
        }
        Drawn {
            frame,
            boxes: self.boxes.clone(),
            status: self.status.clone(),
            images: self.images.clone(),
            pictures: self.pictures.clone(),
            runs: self.runs.clone(),
            animated: self.animated.clone(),
            view: self.view,
            noise: self.noise.clone(),
        }
    }

    /// Each item's box in the document's units, from its marks, in draw order.
    pub fn boxes(&self) -> Vec<(String, [f64; 4])> {
        let mut out: Vec<(String, [f64; 4])> = Vec::new();
        for drawn in self.frame.layers.iter().flat_map(|l| &l.marks) {
            let b = match &drawn.mark {
                Mark::Rect { bounds, .. } => *bounds,
                Mark::Image { bounds, turn, .. } => {
                    deep_canvas_marks::turn::turned_box(*bounds, *turn)
                }
                Mark::Circle { center, r, .. } => [center[0] - r, center[1] - r, 2.0 * r, 2.0 * r],
                Mark::Text { spec, origin, .. } => [
                    origin[0],
                    origin[1],
                    spec.width.unwrap_or(spec.size),
                    1.3 * spec.size,
                ],
                // An outline's box is its tight box where it draws (#1162: a vector's path).
                Mark::Path { d, offset, .. } => {
                    let Some(b) = deep_canvas_marks::path::parse(d)
                        .and_then(|v| deep_canvas_marks::relations::tight(&v))
                    else {
                        continue;
                    };
                    [b[0] + offset[0], b[1] + offset[1], b[2], b[3]]
                }
                Mark::Shape { verbs, .. } => match deep_canvas_marks::relations::tight(verbs) {
                    Some(b) => b,
                    None => continue,
                },
            };
            let id = drawn
                .mark
                .item()
                .split('#')
                .next()
                .unwrap_or_default()
                .to_string();
            match out.iter_mut().find(|(i, _)| *i == id) {
                Some((_, u)) => {
                    let (x0, y0) = (u[0].min(b[0]), u[1].min(b[1]));
                    let (x1, y1) = (
                        (u[0] + u[2]).max(b[0] + b[2]),
                        (u[1] + u[3]).max(b[1] + b[3]),
                    );
                    *u = [x0, y0, x1 - x0, y1 - y0];
                }
                None => out.push((id, b)),
            }
        }
        out
    }

    /// Document units to the pixels of a snapshot of `size`: the frame scaled to fit.
    pub fn scale(&self, size: [u16; 2]) -> f64 {
        let [dw, dh] = self.frame.size;
        (f64::from(size[0]) / dw).min(f64::from(size[1]) / dh)
    }
}

/// A snapshot's table of visible items: each item whose box, scaled into the snapshot's pixels,
/// covers some of it, as `{id, box: [x, y, w, h]}`, sorted by ID, at most [`VISIBLE_ROWS`].
/// `top` (straight-alpha RGBA) drawn over `base` (RGBA) in place, source over.
pub fn over(base: &mut [u8], top: &[u8]) {
    for (b, t) in base
        .as_chunks_mut::<4>()
        .0
        .iter_mut()
        .zip(top.as_chunks::<4>().0)
    {
        let a = u32::from(t[3]);
        if a == 0 {
            continue;
        }
        for c in 0..3 {
            b[c] = ((u32::from(t[c]) * a + u32::from(b[c]) * (255 - a) + 127) / 255) as u8;
        }
        b[3] = (a + u32::from(b[3]) * (255 - a) / 255) as u8;
    }
}

pub struct Renderer {
    shaper: Shaper,
    resources: Resources,
    /// #499: each video asset's frame at the time being drawn, by asset, set before a frame is
    /// prepared; an image mark of one draws it in place of a decoded picture.
    pub videos: BTreeMap<String, Arc<Pixmap>>,
    /// #502: the caption showing at the time being drawn, set before a frame is rastered: the
    /// caption layer, drawn over the frame's items in the frame's own units.
    pub caption: Option<Arc<Drawn>>,
    /// What Vello CPU draws with: the scalar level and the f32 pipeline, as deep-marks-vello pins
    /// them; only #1897's cross-machine record draws at another setting, which its record names.
    pub raster_2d: (RenderSettings, RasterizerSettings),
    /// #1485: each image asset the last frame drew, decoded, so the next frame decodes only what's new.
    kept: std::collections::HashMap<deep_images::Key, Arc<Pixmap>>,
    /// #535 AC6's planted renderer: an atlas row turns about its quad's corner.
    corner: bool,
}

fn color(c: Rgb) -> AlphaColor<Srgb> {
    AlphaColor::from_rgba8(c[0], c[1], c[2], 255)
}

fn rect_path(b: [f64; 4], radius: f64) -> BezPath {
    let r = radius.max(0.0).min(b[2] / 2.0).min(b[3] / 2.0);
    RoundedRect::new(b[0], b[1], b[0] + b[2], b[1] + b[3], r).to_path(0.01)
}

/// One instanced batch a 2D draw made (#306): the expansion key its items share, and every item
/// it drew, sorted.
#[derive(Clone, Debug, PartialEq)]
pub struct Batch {
    pub key: String,
    pub items: Vec<String>,
    /// #535: an atlas's run of rows, the rows it drew.
    pub instances: Option<usize>,
}

/// #535: the atlas an atlas set's row draws from, outside any clip: rows next to each other in
/// stacking order that share it draw as one instanced batch.
fn atlas_of(d: &scene::Drawn) -> Option<&str> {
    match &d.mark {
        Mark::Image {
            asset,
            tile: Some(_),
            ..
        } if d.clip.is_none() => Some(asset),
        _ => None,
    }
}

/// The item a mark draws for: its ID, without a part after `#`.
fn item_of(mark: &Mark) -> &str {
    mark.item().split('#').next().unwrap_or_default()
}

/// Where a mark sits, for the marks a batch can move: a rect's corner, a circle's center, a
/// path's offset. Text, images and outlines keep state by item (a shaped run, an animation, a
/// crop, verbs in place), so they draw on their own, and so does a rect whose ramp spans another
/// item's box, which stays where that box is when the rect moves.
fn anchor(mark: &Mark) -> Option<[f64; 2]> {
    match mark {
        Mark::Rect {
            fill: Fill::Ramp(_),
            ..
        } => None,
        Mark::Rect { bounds, .. } => Some([bounds[0], bounds[1]]),
        Mark::Circle { center, .. } => Some(*center),
        Mark::Path { offset, .. } => Some(*offset),
        Mark::Shape { .. } | Mark::Text { .. } | Mark::Image { .. } => None,
    }
}

/// `mark` moved by `d` and drawn for `item`.
fn shifted(mark: &Mark, d: [f64; 2], item: &str) -> Mark {
    let mut m = mark.clone();
    match &mut m {
        Mark::Rect {
            item: i, bounds, ..
        } => {
            bounds[0] += d[0];
            bounds[1] += d[1];
            *i = item.to_string();
        }
        Mark::Circle {
            item: i, center, ..
        } => {
            center[0] += d[0];
            center[1] += d[1];
            *i = item.to_string();
        }
        Mark::Path {
            item: i, offset, ..
        } => {
            offset[0] += d[0];
            offset[1] += d[1];
            *i = item.to_string();
        }
        Mark::Shape { .. } | Mark::Text { .. } | Mark::Image { .. } => {}
    }
    m
}

/// The offset that moves `template` onto `group`, when each of `group`'s marks is the template's
/// mark at that offset, for its own item, inside the same scopes.
fn offset_of(template: &[&scene::Drawn], group: &[&scene::Drawn]) -> Option<[f64; 2]> {
    if template.len() != group.len() {
        return None;
    }
    let (a, b) = (anchor(&template[0].mark)?, anchor(&group[0].mark)?);
    let d = [b[0] - a[0], b[1] - a[1]];
    template
        .iter()
        .zip(group)
        .all(|(t, g)| {
            anchor(&t.mark).is_some()
                && t.scopes == g.scopes
                && shifted(&t.mark, d, g.mark.item()) == g.mark
        })
        .then_some(d)
}

/// The most the levels a frame draws may hold, bytes (Image `image@1`: at most 64 MB of drawn
/// levels per document).
const CAP: u64 = 64 << 20;

/// A drawing's still pictures: each image mark's request by item, and the store they are read from.
#[derive(Default)]
pub struct Pictures {
    store: Option<Arc<deep_images::Store>>,
    keys: BTreeMap<String, deep_images::Key>,
}

/// Where a drawing's pictures come from: their content store, and whether an asset is a movie.
pub trait Source {
    /// The content store the image service reads the pictures from.
    fn store(&self) -> Arc<deep_images::Store>;
    /// Whether the file for `asset` is a movie (an MP4 or MOV box at its start).
    fn is_video(&self, asset: &str) -> bool;
}

impl Source for Path {
    fn store(&self) -> Arc<deep_images::Store> {
        Arc::new(deep_images::Store::split(self))
    }
    fn is_video(&self, asset: &str) -> bool {
        is_video_file(self, asset)
    }
}

impl Source for PathBuf {
    fn store(&self) -> Arc<deep_images::Store> {
        self.as_path().store()
    }
    fn is_video(&self, asset: &str) -> bool {
        is_video_file(self, asset)
    }
}

/// A store held in memory (the web player's bundle): a movie is known by its bytes' first box.
impl Source for Arc<deep_images::Store> {
    fn store(&self) -> Arc<deep_images::Store> {
        self.clone()
    }
    fn is_video(&self, asset: &str) -> bool {
        deep_images::hash_of(asset)
            .and_then(|h| self.read(&h).ok())
            .is_some_and(|b| movie_head(&b))
    }
}

fn affine_of(v: &deep_canvas_marks::drawn::View) -> Affine {
    Affine::translate((v.center[0], v.center[1]))
        * Affine::scale(v.k)
        * Affine::translate((-v.target[0], -v.target[1]))
}

/// What a session's frame draws: marks2d's draw list, in a build that holds marks2d, else the
/// core's boxes; and the text module's status marks with the legend, at the document's size.
pub struct Painted {
    pub drawing: Option<Arc<modules::Drawing>>,
    pub boxes: Vec<CoreBox>,
    pub status: Option<Arc<StatusDrawing>>,
    pub size: [f64; 2],
    pub camera: Option<deep_canvas_marks::drawn::View>,
}

/// An item of a canvas module's kind that the core draws as `rect@1` (Kind: `draws_as`): its
/// lowered box, moved by its world position, filled in the color of the role its paint names.
pub struct CoreBox {
    pub rect: [f64; 4],
    pub color: [u8; 3],
}

/// Whether the evidence store's file for `asset` is a movie (an MP4 or MOV box at its start).
fn is_video_file(evidence: &Path, asset: &str) -> bool {
    use std::io::Read;
    let (Some(a), Some(b)) = (asset.get(..2), asset.get(2..)) else {
        return false;
    };
    let mut head = [0u8; 8];
    std::fs::File::open(evidence.join(a).join(b))
        .and_then(|mut f| f.read_exact(&mut head))
        .is_ok_and(|()| movie_head(&head))
}

fn movie_head(b: &[u8]) -> bool {
    b.get(4..8).is_some_and(|x| x == b"ftyp" || x == b"moov")
        || b.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
}

/// An opaque or premultiplied RGBA picture as the raster draws it.
/// Each still picture's request of the image service a drawing made, by item.
impl Drawn {
    pub fn picture_keys(&self) -> &BTreeMap<String, deep_images::Key> {
        &self.pictures.keys
    }
}

pub fn pixmap_of(rgba: Vec<u8>, w: u16, h: u16) -> Arc<Pixmap> {
    let meta = vello_cpu::PixelMetadata::new(vello_cpu::peniko::ImageAlphaType::Alpha, true);
    Arc::new(Pixmap::from_parts(rgba, w, h, meta))
}

/// What [`decode_all`] gives: each video frame by its asset, and the still pictures.
type Decodings = (BTreeMap<String, Arc<Pixmap>>, Arc<Pictures>);

/// Every image `frame` draws: a video's frame by its asset, and each still picture's request of
/// the image service, its size read from its header (refused there when it couldn't be decoded
/// within the caps) and its level at the document's own scale made, within the levels a frame may
/// hold.
fn decode_all(
    frame: &scene::Frame,
    evidence: &(impl Source + ?Sized),
    videos: &BTreeMap<String, Arc<Pixmap>>,
) -> Result<Decodings, Unfit> {
    let mut images = BTreeMap::new();
    let store = evidence.store();
    let mut keys = BTreeMap::new();
    let mut drawn = std::collections::HashSet::new();
    let mut movies = std::collections::HashMap::new();
    let mut held = 0;
    for d in frame.layers.iter().flat_map(|l| &l.marks) {
        // #269: a grid image draws its grid, no stored picture.
        let Mark::Image {
            item,
            asset,
            bounds,
            fit,
            crop,
            tile,
            grid: None,
            ..
        } = &d.mark
        else {
            continue;
        };
        if let Some(frame) = videos.get(asset) {
            images.insert(asset.clone(), frame.clone());
            continue;
        }
        if *movies
            .entry(asset.as_str())
            .or_insert_with(|| evidence.is_video(asset))
        {
            // #499: a video's frame comes from the decode worker for the time drawn; a drawing
            // made without one leaves the item empty rather than misread.
            continue;
        }
        let path = || format!("items/{item}/params/asset");
        let code = |r: deep_images::Refused| match r.code {
            "asset_missing" | "asset_mismatch" => "ref_unresolved",
            "over_budget" => "over_budget",
            _ => "out_of_range",
        };
        let Some(hash) = deep_images::hash_of(asset) else {
            return unfit("ref_unresolved", path());
        };
        let size = deep_images::shared()
            .size(&store, &hash)
            .or_else(|r| unfit(code(r), path()))?;
        // #1653: an atlas row shows its cell, turned by its flip bits (#535).
        let cell = tile
            .as_ref()
            .map(|t| t.rect(size).map(|r| r.map(|v| v as u32)));
        let Some(cut) = cell.unwrap_or_else(|| deep_images::crop_px(*crop, size)) else {
            continue;
        };
        let flip = tile.as_ref().map_or(0, |t| t.flip);
        let mut key = deep_images::Key {
            hash,
            crop: cut,
            flip,
            level: 0,
            frame: 0,
        };
        let to = fit.fitted(*bounds, key.shown());
        key.level = deep_images::level_for(key.shown(), [to[2], to[3]]);
        if drawn.insert(key) {
            let [w, h] = deep_images::level_size(key.shown(), key.level);
            held += u64::from(w) * u64::from(h) * 4;
            if held > CAP {
                return unfit("over_budget", path());
            }
            deep_images::shared()
                .wait(&store, key)
                .or_else(|r| unfit(code(r), path()))?;
        }
        keys.insert(item.clone(), key);
    }
    Ok((
        images,
        Arc::new(Pictures {
            store: Some(store),
            keys,
        }),
    ))
}

/// The scale `at` draws at, along x and along y.
fn scales(at: Affine) -> (f64, f64) {
    let [a, b, c, d, ..] = at.as_coeffs();
    (a.hypot(b), c.hypot(d))
}

impl Default for Renderer {
    fn default() -> Self {
        Self::new()
    }
}

impl Renderer {
    /// `key`'s level from the image service as a pixmap, made once and kept while drawings draw
    /// it; `None` when the service can't make it.
    fn level(
        &mut self,
        store: &Arc<deep_images::Store>,
        key: deep_images::Key,
    ) -> Option<Arc<Pixmap>> {
        if let Some(p) = self.kept.get(&key) {
            return Some(p.clone());
        }
        let level = deep_images::shared().wait(store, key).ok()?;
        let [w, h] = level.size;
        let pixmap = pixmap_of(
            level.rgba.clone(),
            u16::try_from(w).ok()?,
            u16::try_from(h).ok()?,
        );
        self.kept.insert(key, pixmap.clone());
        Some(pixmap)
    }

    /// Lets go of every kept pixmap of a picture `pictures` doesn't draw.
    fn keep(&mut self, pictures: &Pictures) {
        let drawn: std::collections::HashSet<_> =
            pictures.keys.values().map(|k| (k.hash, k.crop)).collect();
        self.kept.retain(|k, _| drawn.contains(&(k.hash, k.crop)));
    }

    pub fn new() -> Self {
        Renderer {
            shaper: Shaper::new(),
            resources: Resources::new(),
            videos: BTreeMap::new(),
            caption: None,
            raster_2d: (deep_marks_vello::settings(), deep_marks_vello::rasterizer()),
            kept: std::collections::HashMap::new(),
            corner: false,
        }
    }

    /// #535: the planted renderer that turns an atlas row about its quad's corner, when `corner`.
    pub fn turning_about_corner(self, corner: bool) -> Self {
        Renderer { corner, ..self }
    }

    /// `doc` evaluated at `t` and its draw list, with every image decoded.
    pub fn prepare(
        &mut self,
        doc: &Map<String, Value>,
        t: i64,
        palette: &Palette,
        status: Option<&deep_canvas_marks::look::Status>,
        record: &Record,
        evidence: &(impl Source + ?Sized),
    ) -> Result<Drawn, Unfit> {
        let program = Program::compile(doc).or_else(|r| unfit(r.code, r.path))?;
        let mut state = program.state();
        program.evaluate(t, eval::Validity::Full, &mut state);
        let items = eval::items(doc, &program, &state);
        let items = deep_canvas_marks::atlas::apply(doc, &items, t)
            .or_else(|r| unfit(r.code, r.path))?
            .unwrap_or(items);
        let frame =
            scene::frame(doc, &items, palette, record, 1.0).or_else(|r| unfit(r.code, r.path))?;
        let marks = scene::status_marks(doc, &items, record, status, palette)
            .or_else(|r| unfit(r.code, r.path))?;
        let status = Arc::new(modules::status_drawing(
            marks,
            status,
            palette,
            frame.size[1],
            &mut self.shaper,
        ));
        let (images, pictures) = decode_all(&frame, evidence, &self.videos)?;
        self.keep(&pictures);
        // Each text mark's font names a role the shaper bundles.
        for drawn in frame.layers.iter().flat_map(|l| &l.marks) {
            if let Mark::Text { item, spec, .. } = &drawn.mark {
                if Role::parse(&spec.font).is_none() {
                    return unfit("out_of_range", format!("items/{item}/params/font"));
                }
            }
        }
        // #1938: each item's noise fill at t, its seed as its channels give it.
        let noise = items
            .iter()
            .filter_map(|(id, item)| {
                let fill = noise_fill::of(&item["params"], palette, &format!("items/{id}/params"))?;
                Some((id.clone(), Arc::new(fill)))
            })
            .collect();
        Ok(Drawn {
            frame,
            boxes: Vec::new(),
            status,
            images,
            pictures,
            runs: Arc::default(),
            animated: Arc::default(),
            view: None,
            noise,
        })
    }

    /// The scheduler's frame as marks2d drew it (#387), with every image decoded, and the status
    /// marks the text module drew; a build without marks2d draws the status marks alone.
    pub fn prepare_drawing(
        &mut self,
        painted: &Painted,
        evidence: &(impl Source + ?Sized),
    ) -> Result<Drawn, Unfit> {
        let status = painted.status.clone().unwrap_or_default();
        let Some(drawing) = &painted.drawing else {
            return Ok(Drawn {
                frame: scene::Frame {
                    size: painted.size,
                    ground: [255; 3],
                    layers: Vec::new(),
                },
                boxes: painted.boxes.iter().map(|b| (b.rect, b.color)).collect(),
                status,
                images: BTreeMap::new(),
                pictures: Arc::default(),
                runs: Arc::default(),
                animated: Arc::default(),
                view: painted.camera.as_ref().map(affine_of),
                noise: BTreeMap::new(),
            });
        };
        let (images, pictures) = decode_all(&drawing.frame, evidence, &self.videos)?;
        self.keep(&pictures);
        Ok(Drawn {
            frame: drawing.frame.clone(),
            boxes: Vec::new(),
            status,
            images,
            pictures,
            runs: drawing.runs.clone(),
            animated: drawing.animated.clone(),
            view: painted.camera.as_ref().map(affine_of),
            noise: BTreeMap::new(),
        })
    }

    /// The draw list at `size` px, the frame scaled to fit from the top left: an opaque PNG over
    /// `ground`, or with `ground` `None` straight RGBA over nothing, for a layer's picture.
    pub fn raster(&mut self, drawn: &Drawn, size: [u16; 2], ground: Option<Rgb>) -> Vec<u8> {
        self.raster_batched(drawn, size, ground, &BTreeMap::new()).0
    }

    /// [`Renderer::raster`], drawing equal expansions instanced (#306): `instanced` gives each
    /// derived item its expansion key and instance. A run of marks next to each other in
    /// stacking order whose items share a key draws as one batch: the first instance's marks are
    /// the template, and each instance whose marks are that template moved by one offset draws
    /// the template again at its offset. The batches it drew come back with the pixels.
    pub fn raster_batched(
        &mut self,
        drawn: &Drawn,
        size: [u16; 2],
        ground: Option<Rgb>,
        instanced: &BTreeMap<String, (String, String)>,
    ) -> (Vec<u8>, Vec<Batch>) {
        let (settings, rasterizer) = self.raster_2d;
        let mut ctx = RenderContext::new_with(size[0], size[1], settings);
        if let Some(g) = ground {
            ctx.set_paint(color(g));
            ctx.fill_rect(&Rect::new(0.0, 0.0, f64::from(size[0]), f64::from(size[1])));
        }
        let screen = Affine::scale(drawn.scale(size));
        let at = screen * drawn.view.unwrap_or(Affine::IDENTITY);
        // The scopes each mark draws inside (#373): scissors, soft masks and group opacity.
        let mut scopes = Scopes::new(false);
        let marks: Vec<&scene::Drawn> = drawn
            .frame
            .layers
            .iter()
            .flat_map(|l| l.marks.iter().map(|m| &**m))
            .collect();
        let key_of =
            |d: &scene::Drawn| instanced.get(item_of(&d.mark)).filter(|_| d.clip.is_none());
        let mut batches = Vec::new();
        let mut i = 0;
        while i < marks.len() {
            let d = marks[i];
            if let Some(atlas) = atlas_of(d).filter(|_| key_of(d).is_none()) {
                let mut end = i + 1;
                while end < marks.len()
                    && atlas_of(marks[end]) == Some(atlas)
                    && marks[end].scopes == d.scopes
                {
                    end += 1;
                }
                ctx.set_transform(at);
                scopes.enter(&mut ctx, &mut self.resources, &d.scopes);
                let mut items: Vec<String> = Vec::new();
                for m in &marks[i..end] {
                    self.mark(&mut ctx, &m.mark, drawn, at);
                    items.push(item_of(&m.mark).to_string());
                }
                items.sort_unstable();
                items.dedup();
                batches.push(Batch {
                    key: format!("atlas:{atlas}"),
                    items,
                    instances: Some(end - i),
                });
                i = end;
                continue;
            }
            let Some((key, _)) = key_of(d) else {
                ctx.set_transform(at);
                scopes.enter(&mut ctx, &mut self.resources, &d.scopes);
                self.mark(&mut ctx, &d.mark, drawn, at);
                i += 1;
                continue;
            };
            let mut end = i + 1;
            while end < marks.len()
                && key_of(marks[end]).is_some_and(|(k, _)| k == key)
                && marks[end].scopes == d.scopes
            {
                end += 1;
            }
            ctx.set_transform(at);
            scopes.enter(&mut ctx, &mut self.resources, &d.scopes);
            let items = self.batch(&mut ctx, &marks[i..end], instanced, drawn, at);
            if !items.is_empty() {
                batches.push(Batch {
                    key: key.clone(),
                    items,
                    instances: None,
                });
            }
            i = end;
        }
        ctx.set_transform(at);
        scopes.enter(&mut ctx, &mut self.resources, &[]);
        for (rect, c) in &drawn.boxes {
            ctx.set_paint(color(*c));
            ctx.fill_rect(&Rect::new(
                rect[0],
                rect[1],
                rect[0] + rect[2],
                rect[1] + rect[3],
            ));
        }
        for s in &drawn.status.marks {
            ctx.set_transform(at);
            self.status_mark(&mut ctx, &s.mark, at);
        }
        for e in &drawn.status.legend {
            let at = screen;
            ctx.set_transform(at);
            ctx.set_paint(color(e.color));
            ctx.fill_path(&rect_path(e.swatch, 2.0));
            let text = modules::status_text(&e.glyph, e.word);
            let spec = Spec {
                weight: 600,
                ..Spec::label(&text)
            };
            self.text(&mut ctx, &spec, [e.label[0], e.label[1]], e.ink, at);
        }
        ctx.flush();
        let mut pixmap = Pixmap::new(size[0], size[1]);
        // The pipeline named, f32 unless a cross-machine record asks for u8: a build that also
        // enables vello_cpu's u8 pipeline would otherwise draw on that one, a code or two off (#674).
        ctx.render_with(&mut pixmap, &mut self.resources, rasterizer);
        (
            pixmap.take_rgba8(vello_cpu::peniko::ImageAlphaType::Alpha),
            batches,
        )
    }

    /// One run of marks whose items share an expansion key, drawn in stacking order: each
    /// instance's marks are either the first instance's moved by one offset, drawn as that
    /// template at the offset, or drawn as they are and left out of the batch. The run's scopes
    /// are entered already. Returns the batch's items, sorted.
    fn batch(
        &mut self,
        ctx: &mut RenderContext,
        run: &[&scene::Drawn],
        instanced: &BTreeMap<String, (String, String)>,
        drawn: &Drawn,
        at: Affine,
    ) -> Vec<String> {
        let instance_of = |d: &scene::Drawn| instanced.get(item_of(&d.mark)).map(|(_, i)| i);
        // Each instance's marks, in the order they draw.
        let mut groups: Vec<&[&scene::Drawn]> = Vec::new();
        let mut start = 0;
        for k in 1..=run.len() {
            if k == run.len() || instance_of(run[k]) != instance_of(run[start]) {
                groups.push(&run[start..k]);
                start = k;
            }
        }
        let template = groups[0];
        let mut items: Vec<String> = Vec::new();
        for group in groups {
            match offset_of(template, group) {
                Some(d) => {
                    let moved = at * Affine::translate((d[0], d[1]));
                    ctx.set_transform(moved);
                    for t in template {
                        self.mark(ctx, &t.mark, drawn, moved);
                    }
                    items.extend(group.iter().map(|g| item_of(&g.mark).to_string()));
                }
                None => {
                    ctx.set_transform(at);
                    for g in group {
                        self.mark(ctx, &g.mark, drawn, at);
                    }
                }
            }
        }
        ctx.set_transform(at);
        items.sort_unstable();
        items.dedup();
        items
    }

    fn mark(&mut self, ctx: &mut RenderContext, mark: &Mark, drawn: &Drawn, at: Affine) {
        match mark {
            Mark::Rect {
                bounds,
                radius,
                fill,
                ..
            } => {
                // #1938: a noise fill draws its ramp, as its value at each px.
                let noise = drawn.noise.get(item_of(mark));
                if let (Some(n), Fill::Solid(_)) = (noise, fill) {
                    let (sx, sy) = scales(at);
                    let [x, y, w, h] = *bounds;
                    let size = [w * sx, h * sy].map(|v| v.ceil().clamp(1.0, 4096.0) as u16);
                    let mut rgba =
                        Vec::with_capacity(usize::from(size[0]) * usize::from(size[1]) * 4);
                    for j in 0..size[1] {
                        for i in 0..size[0] {
                            let p = [
                                x + (f64::from(i) + 0.5) * w / f64::from(size[0]),
                                y + (f64::from(j) + 0.5) * h / f64::from(size[1]),
                            ];
                            let [r, g, b] = n.color(p);
                            rgba.extend([r, g, b, 255]);
                        }
                    }
                    ctx.set_paint(Image {
                        image: ImageSource::Pixmap(pixmap_of(rgba, size[0], size[1])),
                        sampler: sampler(scene::ImageSampling::Nearest),
                    });
                    ctx.set_paint_transform(
                        Affine::translate((x, y))
                            * Affine::scale_non_uniform(
                                w / f64::from(size[0]),
                                h / f64::from(size[1]),
                            ),
                    );
                    ctx.fill_path(&rect_path(*bounds, *radius));
                    ctx.reset_paint_transform();
                    return;
                }
                match fill {
                    Fill::Solid(c) => ctx.set_paint(color(*c)),
                    Fill::Linear {
                        from,
                        to,
                        at: stops,
                    } => {
                        let [x, y, w, _] = *bounds;
                        let gradient = Gradient::new_linear((x, y), (x + w, y)).with_stops([
                            ColorStop::from((stops[0] as f32, color(*from))),
                            ColorStop::from((stops[1] as f32, color(*to))),
                        ]);
                        ctx.set_paint(gradient);
                    }
                    Fill::Ramp(_) => ctx.set_paint(brush(fill, *bounds)),
                }
                ctx.fill_path(&rect_path(*bounds, *radius));
            }
            Mark::Circle {
                center,
                r,
                inner_r,
                color: c,
                ..
            } => {
                ctx.set_paint(color(*c));
                let mut p = Circle::new((center[0], center[1]), *r).to_path(0.01);
                if *inner_r > 0.0 {
                    p.extend(Circle::new((center[0], center[1]), *inner_r).to_path(0.01));
                    ctx.set_fill_rule(FillRule::EvenOdd);
                }
                ctx.fill_path(&p);
                ctx.set_fill_rule(FillRule::NonZero);
            }
            Mark::Path {
                geometry,
                offset,
                color: c,
                ..
            } => {
                let mesh = geometry.tessellate(path::bucket(at.as_coeffs()[0]));
                // Each triangle wound one way, so the union fills under the nonzero rule.
                let mut p = BezPath::new();
                for t in mesh.triangles() {
                    let v = t.map(|q| (f64::from(q[0]) + offset[0], f64::from(q[1]) + offset[1]));
                    let cross = (v[1].0 - v[0].0) * (v[2].1 - v[0].1)
                        - (v[1].1 - v[0].1) * (v[2].0 - v[0].0);
                    let (b, c2) = if cross < 0.0 {
                        (v[2], v[1])
                    } else {
                        (v[1], v[2])
                    };
                    p.move_to(v[0]);
                    p.line_to(b);
                    p.line_to(c2);
                    p.close_path();
                }
                ctx.set_paint(color(*c));
                ctx.fill_path(&p);
            }
            Mark::Shape {
                verbs,
                fill,
                stroke,
                ..
            } => shape(ctx, verbs, fill.as_ref(), stroke.as_ref(), scale_of(at)),
            Mark::Text {
                item,
                spec,
                origin,
                color: c,
                runs,
                ..
            } => {
                // The text module's run, shaped once for its spec, as the scheduler keeps it;
                // an animated text's units each lifted, faded and written.
                if let Some(run) = drawn.runs.get(item).filter(|r| r.spec == *spec) {
                    let units = drawn.animated.get(item).map(Vec::as_slice);
                    self.glyphs(ctx, &run.shaped, *origin, (*c, runs), at, units);
                    return;
                }
                let align = match spec.align {
                    scene::Align::Start => Align::Start,
                    scene::Align::Center => Align::Center,
                    scene::Align::End => Align::End,
                };
                let Some(role) = Role::parse(&spec.font) else {
                    return;
                };
                let shaped = self.shaper.shape(&Spec {
                    text: &spec.text,
                    family: role.family(),
                    fallback: &[],
                    lang: None,
                    size: spec.size as f32,
                    weight: spec.weight,
                    line_height: spec.columns_line_height(),
                    width: spec.width.map(|w| w as f32),
                    max_lines: None,
                    align,
                    bound: spec.bound,
                    tabular: spec.bound,
                    mask: false,
                    spans: &spec.spans,
                    gap: spec.gap as f32,
                    indent: spec.indent as f32,
                    flow: spec.flow,
                    scope: 0,
                });
                self.glyphs(ctx, &shaped, *origin, (*c, runs), at, None);
            }
            Mark::Image {
                item,
                asset,
                bounds,
                fit,
                sampling,
                opacity,
                adjust,
                crop,
                tile,
                turn,
                grid,
            } => {
                if let Some(g) = grid {
                    return deep_marks_vello::grid(ctx, item, g, *bounds, scales(at).0);
                }
                // #535: a turned image draws turned about its box's centre; the planted renderer
                // turns an atlas row about its quad's top-left corner.
                if *turn != 0.0 {
                    let corner = [bounds[0], bounds[1], 0.0, 0.0];
                    let about = if self.corner && tile.is_some() {
                        corner
                    } else {
                        *bounds
                    };
                    let turned = deep_canvas_marks::turn::turn_of(about, *turn);
                    ctx.set_transform(at * Affine::new(turned));
                }
                // #1486: a still picture draws the level the drawing's scale takes, cut as its
                // request is; a video's frame draws whole, cut by its crop.
                let still = drawn
                    .pictures
                    .keys
                    .get(item)
                    .zip(drawn.pictures.store.as_ref());
                // #2039: a nine-part frame draws each part of its cell; any other image, itself.
                for part in deep_canvas_marks::atlas::parts(tile.as_ref(), *bounds) {
                    let (source, shown, cut) = match (drawn.images.get(asset), still) {
                        (Some(frame), _) => {
                            let size = [u32::from(frame.width()), u32::from(frame.height())];
                            // #1653: an atlas row shows its cell (its flip bits aren't drawn here yet).
                            let crop = match part.cell {
                                Some(t) => t.rect(size),
                                None => *crop,
                            };
                            let [cx, cy, cw, ch] =
                                crop.unwrap_or([0.0, 0.0, f64::from(size[0]), f64::from(size[1])]);
                            let shown = [cw.round().max(1.0) as u32, ch.round().max(1.0) as u32];
                            (frame.clone(), shown, [cx, cy, cw, ch])
                        }
                        (None, Some((key, store))) => {
                            let crop = part.cell.map_or(key.crop, |t| {
                                t.cut_of(key.crop.map(f64::from)).map(|v| v as u32)
                            });
                            let key = deep_images::Key { crop, ..*key };
                            let to = fit.fitted(part.to, key.shown());
                            let (sx, sy) = scales(at);
                            let level =
                                deep_images::level_for(key.shown(), [to[2] * sx, to[3] * sy]);
                            let Some(pixmap) = self.level(store, deep_images::Key { level, ..key })
                            else {
                                continue;
                            };
                            let size = [f64::from(pixmap.width()), f64::from(pixmap.height())];
                            (pixmap, key.shown(), [0.0, 0.0, size[0], size[1]])
                        }
                        (None, None) => continue,
                    };
                    // An item's adjust (#373) reaches every pixel of its image.
                    let adjusted;
                    let pixmap = if adjust.is_identity() {
                        &source
                    } else {
                        let size = [source.width(), source.height()];
                        let straight = (*source)
                            .clone()
                            .take_rgba8(vello_cpu::peniko::ImageAlphaType::Alpha);
                        adjusted = Arc::new(image(straight, size, 1.0, adjust));
                        &adjusted
                    };
                    let sampler = ImageSampler {
                        alpha: *opacity as f32,
                        ..sampler(*sampling)
                    };
                    // #499: a crop (image px) is the part of the picture the box shows.
                    let to = fit.fitted(part.to, shown);
                    image_at(
                        ctx,
                        pixmap.clone(),
                        sampler,
                        cut,
                        to,
                        part.over,
                        part.repeat,
                    );
                }
                ctx.set_transform(at);
            }
        }
    }

    /// A shaped run at `origin` (its top left), each glyph at its pen position.
    fn text(
        &mut self,
        ctx: &mut RenderContext,
        spec: &Spec<'_>,
        origin: [f64; 2],
        c: Rgb,
        at: Affine,
    ) {
        let shaped = self.shaper.shape(spec);
        self.glyphs(ctx, &shaped, origin, (c, &[]), at, None);
    }

    /// A shaped run's glyphs at `origin` (its top left), each in its run's color or the text's;
    /// with `units`, each glyph lifted, faded and written by its unit ([`animated::Unit`]).
    fn glyphs(
        &mut self,
        ctx: &mut RenderContext,
        shaped: &deep_text::Shaped,
        origin: [f64; 2],
        (c, runs): (Rgb, &[scene::TextRun]),
        at: Affine,
        units: Option<&[animated::Unit]>,
    ) {
        let paint = |g: &deep_text::Glyph| scene::run_paint(runs, g.grapheme, None, c).1;
        // #1966: a dimmed code line's glyphs at its run's opacity.
        let alpha_of = |g: &deep_text::Glyph| scene::run_opacity(runs, g.grapheme);
        if let Some(units) = units {
            for (g, unit) in shaped.glyphs.iter().zip(units) {
                let [lift, opacity, _, filled] = *unit;
                let c = paint(g);
                let opacity = opacity * alpha_of(g);
                if filled < 1.0 {
                    let pen = [
                        origin[0] + f64::from(g.x),
                        origin[1] + lift + f64::from(g.y),
                    ];
                    written::glyph(ctx, &mut self.resources, g, (c, opacity), (at, pen), *unit);
                    continue;
                }
                let alpha = (opacity.clamp(0.0, 1.0) * 255.0).round() as u8;
                ctx.set_paint(AlphaColor::from_rgba8(c[0], c[1], c[2], alpha));
                ctx.set_transform(at * Affine::translate((origin[0], origin[1] + lift)));
                let one = std::iter::once(vello_cpu::Glyph {
                    id: g.id,
                    x: g.x,
                    y: g.y,
                });
                let _ = ctx
                    .glyph_run(&mut self.resources, &g.font)
                    .font_size(g.size)
                    .hint(false)
                    .glyph_transform(deep_text::atlas::glyph_transform(g.skew, g.turn))
                    .normalized_coords(&g.coords)
                    .fill_glyphs(one);
            }
            ctx.set_transform(at);
            return;
        }
        ctx.set_transform(at * Affine::translate((origin[0], origin[1])));
        let mut start = 0;
        while start < shaped.glyphs.len() {
            let first = &shaped.glyphs[start];
            let run = shaped.glyphs[start..]
                .iter()
                .take_while(|g| {
                    g.font.data.id() == first.font.data.id()
                        && g.font.index == first.font.index
                        && g.size == first.size
                        && g.skew == first.skew
                        && g.turn == first.turn
                        && g.coords == first.coords
                        && paint(g) == paint(first)
                        && alpha_of(g) == alpha_of(first)
                })
                .count();
            ctx.set_paint(color(paint(first)).with_alpha(alpha_of(first) as f32));
            let glyphs = shaped.glyphs[start..start + run]
                .iter()
                .map(|g| vello_cpu::Glyph {
                    id: g.id,
                    x: g.x,
                    y: g.y,
                });
            let _ = ctx
                .glyph_run(&mut self.resources, &first.font)
                .font_size(first.size)
                .hint(false)
                .glyph_transform(deep_text::atlas::glyph_transform(first.skew, first.turn))
                .normalized_coords(&first.coords)
                .fill_glyphs(glyphs);
            start += run;
        }
        // #1964: underlines and strikes over the glyphs, in their span's color.
        for d in &shaped.decorations {
            let alpha = scene::run_opacity(runs, d.grapheme) as f32;
            ctx.set_paint(color(scene::run_paint(runs, d.grapheme, None, c).1).with_alpha(alpha));
            let [x, y, w, h] = d.rect.map(f64::from);
            ctx.fill_rect(&Rect::new(x, y, x + w, y + h));
        }
        ctx.set_transform(at);
    }

    /// A status mark: its slot in the state's color, with the state's glyph and word.
    fn status_mark(&mut self, ctx: &mut RenderContext, s: &StatusMark, at: Affine) {
        let [x, y, w, h] = s.bounds;
        let chip = s.core.max(16.0);
        if let Some((px, c)) = s.outline {
            ctx.set_paint(color(c));
            ctx.fill_path(&rect_path(
                [x - px, y - px, w + 2.0 * px, h + 2.0 * px],
                s.radius + px,
            ));
        }
        match s.slot {
            Slot::Fill => {
                ctx.set_paint(color(s.color));
                ctx.fill_path(&rect_path(s.bounds, s.radius));
                let text = modules::status_text(&s.glyph, s.word);
                let spec = Spec {
                    weight: 600,
                    ..Spec::label(&text)
                };
                self.text(ctx, &spec, [x + 6.0, y + (h - 17.0) / 2.0], s.ink, at);
            }
            Slot::Stroke => {
                let mut ring = rect_path(
                    [x - s.core, y - s.core, w + 2.0 * s.core, h + 2.0 * s.core],
                    s.radius + s.core,
                );
                ring.extend(rect_path(s.bounds, s.radius));
                ctx.set_paint(color(s.color));
                ctx.set_fill_rule(FillRule::EvenOdd);
                ctx.fill_path(&ring);
                ctx.set_fill_rule(FillRule::NonZero);
                self.badge(ctx, s, [x + w - chip / 2.0, y - chip / 2.0, chip, chip], at);
            }
            Slot::Badge => self.badge(ctx, s, [x + w - chip / 2.0, y - chip / 2.0, chip, chip], at),
        }
    }

    fn badge(&mut self, ctx: &mut RenderContext, s: &StatusMark, b: [f64; 4], at: Affine) {
        ctx.set_paint(color(s.color));
        ctx.fill_path(&rect_path(b, b[2] / 2.0));
        let spec = Spec {
            weight: 600,
            ..Spec::label(&s.glyph)
        };
        self.text(
            ctx,
            &spec,
            [b[0] + 3.0, b[1] + (b[3] - 17.0) / 2.0],
            s.ink,
            at,
        );
    }
}

/// A snapshot's entry in a reply: the PNG's hash and size, with the text snapshot of the status
/// marks and the legend it drew, boxes in the PNG's pixels (The status-color rule).
pub fn entry(sha: &str, drawn: &Drawn, size: [u16; 2]) -> Value {
    let scale = drawn.scale(size);
    let px = |b: [f64; 4]| json!(b.map(|v| v * scale));
    // A mark's box through the film's camera (#493), as it draws.
    let viewed = |b: [f64; 4]| {
        let Some(v) = drawn.view else { return px(b) };
        let r = v.transform_rect_bbox(Rect::new(b[0], b[1], b[0] + b[2], b[1] + b[3]));
        px([r.x0, r.y0, r.width(), r.height()])
    };
    let text = |t: &str| (!t.is_empty()).then(|| t.to_string());
    let marks: Vec<Value> = drawn
        .status
        .marks
        .iter()
        .map(|m| {
            json!({"item": m.mark.item, "binding": m.mark.binding, "state": m.mark.state,
                   "color": m.mark.color, "bounds": viewed(m.mark.bounds),
                   "glyph": text(&m.mark.glyph), "word": text(m.mark.word), "label": viewed(m.label)})
        })
        .collect();
    let legend: Vec<Value> = drawn
        .status
        .legend
        .iter()
        .map(|e| {
            json!({"state": e.state, "glyph": e.glyph, "word": e.word, "color": e.color,
                   "swatch": px(e.swatch)})
        })
        .collect();
    json!({"sha256": sha, "w": size[0], "h": size[1], "marks": marks, "legend": legend})
}

/// A size as a snapshot's px: rounded, 1 to 8192 each way.
pub fn px(size: [f64; 2]) -> [u16; 2] {
    size.map(|v| v.round().clamp(1.0, 8192.0) as u16)
}

/// The scale of a uniform transform, which sets how finely outlines are flattened.
fn scale_of(at: Affine) -> f64 {
    at.as_coeffs()[0]
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// `doc` at 0 on a ground and ink palette, prepared by a fresh renderer, or `failed`.
    fn drawn(doc: &Value, failed: &str) -> (Renderer, Drawn) {
        let palette: Palette = [
            ("ground".to_string(), [255, 255, 255]),
            ("ink".to_string(), [0, 0, 0]),
        ]
        .into();
        let mut r = Renderer::new();
        let drawn = r
            .prepare(
                doc.as_object().unwrap(),
                0,
                &palette,
                None,
                &Record::default(),
                Path::new("."),
            )
            .expect(failed);
        (r, drawn)
    }

    /// Render-back draws #373's R2 marks: a star, and a group at half opacity whose overlapping
    /// children draw through one pass, so their overlap reads as either alone.
    #[test]
    fn an_animated_atlas_row_shows_the_frame_of_the_time_drawn() {
        let mut png = Vec::new();
        ::image::RgbaImage::from_fn(8, 4, |x, _| {
            if x < 4 {
                ::image::Rgba([255, 0, 0, 255])
            } else {
                ::image::Rgba([0, 0, 255, 255])
            }
        })
        .write_to(
            &mut std::io::Cursor::new(&mut png),
            ::image::ImageFormat::Png,
        )
        .unwrap();
        let store = Arc::new(deep_images::Store::memory());
        let sha: String = store.hold(png).iter().map(|b| format!("{b:02x}")).collect();
        let doc = json!({"format": 1, "id": "flame", "size": [8, 8],
            "layers": {"main": {"writer": "agent-a", "order": "a0"}},
            "assets": {&sha: {"sha256": &sha, "license": "NOASSERTION"}},
            "items": {"hearth": {"id": "hearth", "kind": "marks@1", "layer": "main", "name": "Hearth", "order": "a0",
                "at": {"pos": [2, 2, 0]},
                "params": {"mark": "image", "n": 1,
                    "atlas": {"asset": &sha, "cell": [4, 4], "margin": [0, 0], "separation": [0, 0]},
                    "grid": {"shape": "square", "cell": [4, 4]},
                    "columns": {
                        "cx": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                        "cy": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                        "tile": {"dtype": "u16", "len": 1, "data": "AAA="},
                        "flip": {"dtype": "u8", "len": 1, "data": "AA=="},
                        "frames": {"dtype": "u8", "len": 1, "data": "Ag=="},
                        "frame_rate": {"dtype": "str", "len": 1, "data": ["2"]}}}}}});
        let palette: Palette = [("ground".to_string(), [255, 255, 255])].into();
        let shown = |t: i64| {
            let mut r = Renderer::new();
            let drawn = r
                .prepare(
                    doc.as_object().unwrap(),
                    t,
                    &palette,
                    None,
                    &Record::default(),
                    &store,
                )
                .expect("the flame row draws");
            let rgba = r.raster(&drawn, [8, 8], Some([255, 255, 255]));
            rgba[(2 * 8 + 2) * 4..(2 * 8 + 2) * 4 + 3].to_vec()
        };
        assert_eq!(
            shown(0),
            [255, 0, 0],
            "at 0 s the row shows its first frame"
        );
        assert_eq!(
            shown(705_600_000 * 3 / 5),
            [0, 0, 255],
            "at 0.6 s, 2 frames a second, it shows its second frame"
        );
    }

    #[test]
    fn render_back_draws_stars_and_group_opacity() {
        let doc = json!({"format": 1, "id": "r2", "size": [200, 100],
            "layers": {"main": {"writer": "agent-a", "order": "a0"}},
            "items": {
                "star": {"id": "star", "kind": "star@1", "layer": "main", "name": "Star", "order": "a0",
                    "params": {"center": [50, 50], "points": 5, "outer_r": 40, "inner_r": 20,
                        "paint": {"fill": {"role": "ink"}}}},
                "veil": {"id": "veil", "kind": "group@1", "layer": "main", "name": "Veil", "order": "a1",
                    "params": {"opacity": 0.5}},
                "a": {"id": "a", "kind": "rect@1", "layer": "main", "name": "A", "order": "a2", "parent": "veil",
                    "params": {"box": [110, 20, 50, 40], "paint": {"fill": {"role": "ink"}}}},
                "b": {"id": "b", "kind": "rect@1", "layer": "main", "name": "B", "order": "a3", "parent": "veil",
                    "params": {"box": [130, 40, 50, 40], "paint": {"fill": {"role": "ink"}}}}}});
        let (mut r, drawn) = drawn(&doc, "render-back draws R2's marks");
        let rgba = r.raster(&drawn, [200, 100], Some([255, 255, 255]));
        let at = |x: usize, y: usize| rgba[(y * 200 + x) * 4];
        assert_eq!(at(50, 50), 0, "the star's center is ink");
        assert_eq!(at(50, 5), 255, "above its top spike is ground");
        let (alone, overlap) = (at(115, 25), at(145, 50));
        assert!(
            (126..=129).contains(&alone),
            "half ink over white, got {alone}"
        );
        assert_eq!(overlap, alone, "the overlap draws as either rect alone");
    }

    /// Equal expansions next to each other in stacking order draw as one instanced batch (#306),
    /// pixel for pixel as drawn mark by mark; an instance whose marks differ draws on its own
    /// outside the batch, one past another item starts a batch of its own, and bars whose ramp
    /// spans another item's box draw on their own, since that ramp stays put when a bar moves.
    #[test]
    fn equal_expansions_draw_in_one_batch() {
        let mut items = serde_json::Map::new();
        let mut instanced = BTreeMap::new();
        let ink = json!({"role": "ink"});
        let ramp = json!({"gradient": {"span": "panel",
            "stops": [{"at": 0, "role": "ink"}, {"at": 1, "role": "ground"}]}});
        let mut bars = |instance: &str,
                        key: &str,
                        order: &str,
                        at: [f64; 2],
                        rise: f64,
                        fill: &Value| {
            for i in 0..3 {
                let id = format!("{instance}.bars.{i}");
                let h = 40.0 + rise * f64::from(i);
                items.insert(id.clone(), json!({"id": id, "kind": "rect@1", "layer": "main",
                    "name": id, "order": order,
                    "params": {"box": [at[0] + 24.0 * f64::from(i), at[1], 16, h], "paint": {"fill": fill}}}));
                instanced.insert(id, (key.to_string(), instance.to_string()));
            }
        };
        bars("c1", "k", "a0", [10.0, 10.0], 8.0, &ink);
        bars("c2", "k", "a1", [10.0, 80.0], 8.0, &ink);
        bars("c3", "k", "a2", [110.0, 10.0], 12.0, &ink);
        bars("c4", "k", "a4", [110.0, 80.0], 8.0, &ink);
        bars("c5", "g", "a5", [210.0, 10.0], 8.0, &ramp);
        bars("c6", "g", "a6", [300.0, 10.0], 8.0, &ramp);
        items.insert("gap".into(), json!({"id": "gap", "kind": "rect@1", "layer": "main",
            "name": "Gap", "order": "a3", "params": {"box": [190, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}}));
        items.insert("panel".into(), json!({"id": "panel", "kind": "rect@1", "layer": "main",
            "name": "Panel", "order": "a", "params": {"box": [200, 0, 200, 150], "paint": {"fill": {"role": "ground"}}}}));
        let doc = json!({"format": 1, "id": "bars", "size": [400, 150],
            "layers": {"main": {"writer": "agent-a", "order": "a0"}}, "items": items});
        let (mut r, drawn) = drawn(&doc, "the bars draw");
        let white = Some([255, 255, 255]);
        let (batched, drew) = r.raster_batched(&drawn, [400, 150], white, &instanced);
        assert!(
            batched == r.raster(&drawn, [400, 150], white),
            "the batched draw's pixels are the mark-by-mark draw's"
        );
        let ids = |list: &[&str]| -> Vec<String> {
            let mut out: Vec<String> = list
                .iter()
                .flat_map(|c| (0..3).map(move |i| format!("{c}.bars.{i}")))
                .collect();
            out.sort();
            out
        };
        assert_eq!(
            drew,
            vec![
                Batch {
                    key: "k".into(),
                    items: ids(&["c1", "c2"]),
                    instances: None,
                },
                Batch {
                    key: "k".into(),
                    items: ids(&["c4"]),
                    instances: None,
                },
            ],
            "c1 and c2 draw as one batch; c3's taller bars draw alone; c4, past `gap`, starts another; c5 and c6's ramps keep them out"
        );
    }
}
