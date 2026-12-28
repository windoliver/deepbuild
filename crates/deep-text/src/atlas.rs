//! The glyph atlas: alpha pages of glyphs rasterized by Vello CPU from their outlines, at the
//! variation coordinates they were shaped at (#1484), with its f32 pipeline at the scalar SIMD
//! level, so the same bytes come out on every platform. A GPUI
//! writer layer draws from these pages through the GPUI patch's tinted mask sprite; it never
//! asks GPUI's text system for a glyph (canvas primitives: Text `text@1`, Semantics).

use std::collections::{BTreeMap, VecDeque};
use std::sync::Arc;

use parley::FontData;
use vello_cpu::color::palette::css::WHITE;
use vello_cpu::kurbo::Affine;
use vello_cpu::{
    Glyph as VelloGlyph, Level, Pixmap, RasterizerSettings, RenderContext, RenderMode,
    RenderSettings, Resources,
};

/// A page's side in pixels: 1,024² alpha bytes, 1 MB (canvas primitives: Text, Cost).
pub const PAGE: u32 = 1024;
/// How many changed rects a page remembers: a reader further behind takes tile strips (docs/adr/0064).
pub const RING: usize = 32;
/// Clear pixels around each glyph, so a sprite's edge never samples its neighbor.
const GUTTER: u32 = 1;
/// The most pages the atlas holds: a glyph with no room on them waits for [`Atlas::make_room`],
/// so varied sizes and texts over a long run cost 8 MB at most (canvas primitives: Text, Cost).
pub const PAGES: usize = 8;
const PINNED: u64 = 2;
/// The largest device size the atlas rasterizes. Text above about 64 device px draws as paths
/// from its outlines (#1479); a glyph with no outline draws from the atlas at this size, scaled.
pub const MAX_DEVICE_SIZE: f32 = 256.;
/// The smallest raster size text in depth takes.
const MIN_RASTER: f64 = 4.;
/// Sub-pixel steps a device pixel splits into, on each axis: a glyph rasterizes at its pen
/// position's phase within its pixel, rounded to 1/8 px, so a run drawn from the atlas lands within
/// 1/16 px of where Vello CPU draws it (issue #140, criterion 6: coverage centroids within 0.1 px).
pub const PHASES: u8 = 8;
/// One raster step: 2^(1/6), about 12% (canvas primitives: Marks in 3D).
const RASTER_STEP: f64 = 1.122_462_048_309_373;

/// The raster size text in depth takes for `px` device pixels a em: the nearest of the sizes 2^(k/6),
/// so a label that grows or shrinks on screen rasterizes again only at each step, and draws its
/// glyphs scaled by at most half a step between them. Multiplied out, never through a logarithm.
pub fn raster_size(px: f64) -> f32 {
    let quarter = (px * 4.) as usize;
    let i = if quarter > LAST_QUARTER {
        LAST_QUARTER
    } else if quarter >= FIRST_QUARTER {
        quarter
    } else if px.is_nan() {
        return 1.;
    } else {
        FIRST_QUARTER
    };
    let quarters = &QUARTERS;
    let (from, below, above) = quarters[i - FIRST_QUARTER];
    if px >= from {
        above
    } else {
        below
    }
}

const RASTER_STEPS: usize = 50;
const FIRST_QUARTER: usize = 4 * MIN_RASTER as usize;
const LAST_QUARTER: usize = 4 * MAX_DEVICE_SIZE as usize;

const STEPS: [f64; RASTER_STEPS] = {
    let mut steps = [1.; RASTER_STEPS];
    let mut k = 1;
    while k < RASTER_STEPS {
        steps[k] = steps[k - 1] * RASTER_STEP;
        k += 1;
    }
    steps
};

const ROUNDS_UP_FROM: [f64; RASTER_STEPS - 1] = {
    let mut from = [0.; RASTER_STEPS - 1];
    let mut k = 0;
    while k < RASTER_STEPS - 1 {
        let (s, up) = (STEPS[k], STEPS[k + 1]);
        let (mut lo, mut hi) = (s.to_bits(), up.to_bits());
        while hi - lo > 1 {
            let mid = lo + (hi - lo) / 2;
            let px = f64::from_bits(mid);
            if up / px < px / s {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        from[k] = f64::from_bits(hi);
        k += 1;
    }
    from
};

const fn rounded(k: usize) -> f32 {
    STEPS[k].min(MAX_DEVICE_SIZE as f64) as f32
}

const QUARTERS: [(f64, f32, f32); LAST_QUARTER + 1 - FIRST_QUARTER] = {
    let mut quarters = [(0., 0., 0.); LAST_QUARTER + 1 - FIRST_QUARTER];
    let mut i = FIRST_QUARTER;
    while i <= LAST_QUARTER {
        let (low, high) = (i as f64 / 4., (i + 1) as f64 / 4.);
        let mut k = 0;
        while ROUNDS_UP_FROM[k] <= low {
            k += 1;
        }
        let from = ROUNDS_UP_FROM[k];
        assert!(k + 1 >= ROUNDS_UP_FROM.len() || ROUNDS_UP_FROM[k + 1] >= high);
        quarters[i - FIRST_QUARTER] = (from, rounded(k), rounded(k + 1));
        i += 1;
    }
    quarters
};

/// Where a rasterized glyph sits on a page, and how it hangs off its origin on the baseline.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Placed {
    pub page: u32,
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
    /// The glyph's top-left corner from its origin, in device pixels.
    pub left: i32,
    pub top: i32,
}

/// A changed rectangle of a page, in page pixels (#1480).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rect {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

/// One alpha page, packed in shelves.
pub struct Page {
    bytes: Vec<u8>,
    /// Changed only when the page starts over, to a number no page of this atlas had before; the
    /// GPUI side uploads a generation whole, once, and the rects after it (#1480).
    generation: u32,
    /// How many rects were written to the page since it started: a reader's position.
    written: u64,
    /// The last [`RING`] rects written, oldest first.
    ring: VecDeque<Rect>,
    dirty: Vec<u64>,
    shelves: Vec<Shelf>,
    top: u32,
}

const TILE_W: u32 = 32;
const TILE_H: u32 = 8;
const TILES_X: u32 = PAGE / TILE_W;
const SHELF_STEP: u32 = TILE_H;

struct Shelf {
    y: u32,
    h: u32,
    free: Vec<(u32, u32)>,
}

impl Shelf {
    fn new(y: u32, h: u32) -> Self {
        Shelf {
            y,
            h,
            free: vec![(0, PAGE)],
        }
    }

    fn is_empty(&self) -> bool {
        self.free == [(0, PAGE)]
    }

    fn take(&mut self, w: u32) -> Option<u32> {
        let i = self.free.iter().position(|&(_, fw)| fw >= w)?;
        let (x, fw) = self.free[i];
        if fw == w {
            self.free.remove(i);
        } else {
            self.free[i] = (x + w, fw - w);
        }
        Some(x)
    }

    fn give(&mut self, x: u32, w: u32) {
        let i = self.free.partition_point(|&(fx, _)| fx < x);
        self.free.insert(i, (x, w));
        if i + 1 < self.free.len() && self.free[i].0 + self.free[i].1 == self.free[i + 1].0 {
            self.free[i].1 += self.free[i + 1].1;
            self.free.remove(i + 1);
        }
        if i > 0 && self.free[i - 1].0 + self.free[i - 1].1 == self.free[i].0 {
            self.free[i - 1].1 += self.free[i].1;
            self.free.remove(i);
        }
    }
}

impl Page {
    fn new(generation: u32) -> Self {
        Page {
            bytes: vec![0; (PAGE * PAGE) as usize],
            generation,
            written: 0,
            ring: VecDeque::with_capacity(RING),
            dirty: vec![0; (TILES_X * (PAGE / TILE_H)) as usize],
            shelves: Vec::new(),
            top: 0,
        }
    }

    /// The page's alpha bytes, row-major, `PAGE` wide.
    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub fn generation(&self) -> u32 {
        self.generation
    }

    /// How many rects were written to this generation of the page; a reader keeps the number it
    /// last read to.
    pub fn written(&self) -> u64 {
        self.written
    }

    /// The rects written since a reader that had read up to `read`, oldest first, or the strips of
    /// the tiles written since when it fell more than [`RING`] behind.
    pub fn changed_since(&self, read: u64) -> Vec<Rect> {
        let behind = self.written.saturating_sub(read);
        if let Ok(behind @ ..=RING) = usize::try_from(behind) {
            if behind <= self.ring.len() {
                return self
                    .ring
                    .iter()
                    .skip(self.ring.len() - behind)
                    .copied()
                    .collect();
            }
        }
        let mut done = Vec::new();
        let mut open: Vec<Rect> = Vec::new();
        for (row, tiles) in self.dirty.chunks(TILES_X as usize).enumerate() {
            let y = row as u32 * TILE_H;
            let mut runs = Vec::new();
            let mut c = 0;
            while c < TILES_X {
                if tiles[c as usize] <= read {
                    c += 1;
                    continue;
                }
                let from = c;
                while c < TILES_X && tiles[c as usize] > read {
                    c += 1;
                }
                runs.push((from * TILE_W, (c - from) * TILE_W));
            }
            let mut next = Vec::with_capacity(runs.len());
            for (x, w) in runs {
                match open.iter().position(|r| r.x == x && r.w == w) {
                    Some(i) => {
                        let mut r = open.swap_remove(i);
                        r.h += TILE_H;
                        next.push(r);
                    }
                    None => next.push(Rect { x, y, w, h: TILE_H }),
                }
            }
            done.append(&mut open);
            open = next;
        }
        done.append(&mut open);
        done
    }

    fn reserve(&mut self, w: u32, h: u32) -> Option<(u32, u32)> {
        let w = w + 2 * GUTTER;
        let h = (h + 2 * GUTTER).div_ceil(SHELF_STEP) * SHELF_STEP;
        if w > PAGE || h > PAGE {
            return None;
        }
        let slack = h + (h / 2).max(SHELF_STEP);
        let fits = self
            .shelves
            .iter()
            .enumerate()
            .filter(|(_, s)| s.h >= h && s.h < slack && !s.is_empty())
            .filter(|(_, s)| s.free.iter().any(|&(_, fw)| fw >= w))
            .min_by_key(|(_, s)| s.h)
            .map(|(i, _)| i);
        let i = match fits {
            Some(i) => i,
            None if self.top + h <= PAGE => {
                self.shelves.push(Shelf::new(self.top, h));
                self.top += h;
                self.shelves.len() - 1
            }
            None => {
                let i = self
                    .shelves
                    .iter()
                    .enumerate()
                    .filter(|(_, s)| s.h >= h && s.is_empty())
                    .min_by_key(|(_, s)| s.h)
                    .map(|(i, _)| i)?;
                let rest = self.shelves[i].h - h;
                if rest > 0 {
                    let y = self.shelves[i].y + h;
                    self.shelves[i].h = h;
                    self.shelves.insert(i + 1, Shelf::new(y, rest));
                }
                i
            }
        };
        let shelf = &mut self.shelves[i];
        let x = shelf.take(w)?;
        Some((x + GUTTER, shelf.y + GUTTER))
    }

    fn release(&mut self, p: &Placed) {
        let y = p.y - GUTTER;
        let Some(i) = self.shelves.iter().position(|s| s.y <= y && y < s.y + s.h) else {
            return;
        };
        self.shelves[i].give(p.x - GUTTER, p.w + 2 * GUTTER);
        if !self.shelves[i].is_empty() {
            return;
        }
        let mut i = i;
        if i > 0 && self.shelves[i - 1].is_empty() {
            self.shelves[i - 1].h += self.shelves[i].h;
            self.shelves.remove(i);
            i -= 1;
        }
        if i + 1 < self.shelves.len() && self.shelves[i + 1].is_empty() {
            self.shelves[i].h += self.shelves[i + 1].h;
            self.shelves.remove(i + 1);
        }
        if i + 1 == self.shelves.len() {
            self.top = self.shelves[i].y;
            self.shelves.pop();
        }
    }

    fn write(&mut self, slot: (u32, u32), (w, h): (u32, u32), alpha: impl Fn(u32, u32) -> u8) {
        let padded = Rect {
            x: slot.0 - GUTTER,
            y: slot.1 - GUTTER,
            w: w + 2 * GUTTER,
            h: h + 2 * GUTTER,
        };
        for y in 0..padded.h {
            for x in 0..padded.w {
                let inside = (GUTTER..GUTTER + w).contains(&x) && (GUTTER..GUTTER + h).contains(&y);
                let value = if inside {
                    alpha(x - GUTTER, y - GUTTER)
                } else {
                    0
                };
                self.bytes[((padded.y + y) * PAGE + padded.x + x) as usize] = value;
            }
        }
        if self.ring.len() == RING {
            self.ring.pop_front();
        }
        self.ring.push_back(padded);
        self.written += 1;
        for ty in padded.y / TILE_H..(padded.y + padded.h).div_ceil(TILE_H) {
            for tx in padded.x / TILE_W..(padded.x + padded.w).div_ceil(TILE_W) {
                self.dirty[(ty * TILES_X + tx) as usize] = self.written;
            }
        }
    }
}

#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Key {
    blob: u64,
    index: u32,
    glyph: u32,
    /// The device-pixel size in 1/64 px, so a size is one raster.
    size64: u32,
    /// The pen position's phase within its pixel, in 1/[`PHASES`] px on x and y.
    phase: [u8; 2],
    /// #1964: the glyph's faux-italic slant in degrees, as its bits.
    skew: u32,
    /// #1215: turned 90° clockwise, as a vertical run turns a glyph.
    turn: bool,
    /// #1484: the variation coordinates it was shaped at, so two instances of a variable face
    /// never share a raster.
    coords: Arc<[i16]>,
}

/// The atlas: its pages, the glyphs placed on them, and the rasterizer they come from.
pub struct Atlas {
    pages: Vec<Page>,
    /// The page new glyphs go on.
    current: usize,
    /// Counts frames for least-recently-used eviction; 0 until [`Atlas::tick`] is first called.
    tick: u64,
    placed: BTreeMap<Key, Option<Placed>>,
    used: BTreeMap<Key, u64>,
    resources: Resources,
    settings: RenderSettings,
    rasterized: u64,
    /// The one rendering context every glyph rasterizes in, resized per glyph (#1480).
    ctx: Option<RenderContext>,
    /// The next generation any page takes, so a page started over never repeats an old one.
    next_generation: u32,
    /// Set when a glyph found no room on [`PAGES`] full pages, until [`Atlas::make_room`].
    full: bool,
}

impl Default for Atlas {
    fn default() -> Self {
        Self::new()
    }
}

impl Atlas {
    pub fn new() -> Self {
        Atlas {
            pages: Vec::new(),
            current: 0,
            tick: 0,
            placed: BTreeMap::new(),
            used: BTreeMap::new(),
            resources: Resources::new(),
            settings: RenderSettings {
                level: Level::fallback(),
                num_threads: 0,
            },
            rasterized: 0,
            ctx: None,
            next_generation: 0,
            full: false,
        }
    }

    pub fn pages(&self) -> &[Page] {
        &self.pages
    }

    /// How many glyphs were rasterized so far; a frame that draws from the atlas adds none.
    pub fn rasterized(&self) -> u64 {
        self.rasterized
    }

    /// Starts a frame: once every page is full, the least recently drawn glyphs older than
    /// [`PINNED`] ticks give up their slots. A caller that never ticks never evicts, and starts
    /// over whole with [`Atlas::make_room`].
    pub fn tick(&mut self) {
        self.tick += 1;
    }

    /// Starts over once a glyph found no room on [`PAGES`] full pages: every page and placement
    /// goes, and the next glyph opens page 0 at a generation no page had. True when it did. Call
    /// it between labels, never between placing a label's glyphs and drawing them.
    pub fn make_room(&mut self) -> bool {
        if !self.full {
            return false;
        }
        self.pages.clear();
        self.placed.clear();
        self.used.clear();
        self.current = 0;
        self.full = false;
        true
    }

    /// The glyph's place on a page, rasterizing it on first sight at the variation coordinates
    /// `coords` it was shaped at (#1484). `None` for a blank glyph (a space), one above
    /// [`MAX_DEVICE_SIZE`], or, until [`Atlas::make_room`], one with no room left on [`PAGES`]
    /// pages; only the first two are remembered.
    pub fn glyph(
        &mut self,
        font: &FontData,
        glyph: u32,
        coords: &Arc<[i16]>,
        device_size: f32,
    ) -> Option<Placed> {
        self.glyph_at(font, glyph, coords, device_size, [0, 0], 0.)
    }

    /// [`Atlas::glyph`] with its pen position `phase` of a pixel along, in 1/[`PHASES`] px on x
    /// and y (#140), slanted `skew` degrees (#1964); `left` and `top` still hang off the pen
    /// position's whole pixel.
    pub fn glyph_at(
        &mut self,
        font: &FontData,
        glyph: u32,
        coords: &Arc<[i16]>,
        device_size: f32,
        phase: [u8; 2],
        skew: f32,
    ) -> Option<Placed> {
        self.glyph_turned(font, (glyph, coords), device_size, phase, (skew, false))
    }

    /// [`Atlas::glyph_at`], turned 90° clockwise about its pen position when `turn` (#1215: a
    /// glyph a vertical run turns).
    pub fn glyph_turned(
        &mut self,
        font: &FontData,
        (glyph, coords): (u32, &Arc<[i16]>),
        device_size: f32,
        phase: [u8; 2],
        (skew, turn): (f32, bool),
    ) -> Option<Placed> {
        let phase = phase.map(|p| p.min(PHASES - 1));
        let key = Key {
            blob: font.data.id(),
            index: font.index,
            glyph,
            size64: (device_size * 64.).round() as u32,
            phase,
            skew: skew.to_bits(),
            turn,
            coords: coords.clone(),
        };
        if let Some(placed) = self.placed.get(&key) {
            if placed.is_some() {
                self.used.insert(key, self.tick);
            }
            return *placed;
        }
        if device_size > MAX_DEVICE_SIZE {
            self.placed.insert(key, None);
            return None;
        }
        let placed = self.rasterize(font, (glyph, coords), device_size, phase, (skew, turn));
        if self.full {
            return None;
        }
        if placed.is_some() {
            self.used.insert(key.clone(), self.tick);
        }
        self.placed.insert(key, placed);
        placed
    }

    fn rasterize(
        &mut self,
        font: &FontData,
        (glyph, coords): (u32, &[i16]),
        device_size: f32,
        phase: [u8; 2],
        (skew, turn): (f32, bool),
    ) -> Option<Placed> {
        // Room for an em of ascent and bearings on every side; the glyph's box is found after.
        let margin = (0.5 * device_size).ceil() + 2.;
        let width = (device_size * 2.5 + 2. * margin).ceil() as u16;
        let height = (device_size * 2. + 2. * margin).ceil() as u16;
        // Whole device pixels, so the raster and its placement agree on the baseline; the glyph's
        // pen sits `phase` along from there. A turned glyph's ascent runs right of its pen and its
        // advance down from it.
        let origin = if turn {
            (
                margin + (device_size * 0.5).ceil(),
                margin + (device_size * 0.25).ceil(),
            )
        } else {
            (margin, margin + (device_size * 1.25).ceil())
        };
        let ctx = self
            .ctx
            .get_or_insert_with(|| RenderContext::new_with(width, height, self.settings));
        ctx.reset_and_resize(width, height);
        ctx.set_paint(WHITE);
        ctx.set_transform(Affine::IDENTITY);
        ctx.glyph_run(&mut self.resources, font)
            .font_size(device_size)
            .hint(false)
            .glyph_transform(glyph_transform(skew, turn))
            .normalized_coords(coords)
            .fill_glyphs(std::iter::once(VelloGlyph {
                id: glyph,
                x: origin.0 + f32::from(phase[0]) / f32::from(PHASES),
                y: origin.1 + f32::from(phase[1]) / f32::from(PHASES),
            }))
            .ok()?;
        ctx.flush();
        let mut pixmap = Pixmap::new(width, height);
        ctx.render_with(
            &mut pixmap,
            &mut self.resources,
            RasterizerSettings {
                render_mode: RenderMode::OptimizeQuality,
                ..RasterizerSettings::default()
            },
        );
        self.rasterized += 1;
        let alpha = |x: u32, y: u32| pixmap.data()[(y * u32::from(width) + x) as usize].a;
        let (mut x0, mut y0, mut x1, mut y1) = (u32::from(width), u32::from(height), 0, 0);
        for y in 0..u32::from(height) {
            for x in 0..u32::from(width) {
                if alpha(x, y) != 0 {
                    x0 = x0.min(x);
                    y0 = y0.min(y);
                    x1 = x1.max(x + 1);
                    y1 = y1.max(y + 1);
                }
            }
        }
        if x1 <= x0 || y1 <= y0 {
            return None;
        }
        let (w, h) = (x1 - x0, y1 - y0);
        let (page, slot) = self.reserve(w, h)?;
        self.pages[page as usize].write(slot, (w, h), |x, y| alpha(x0 + x, y0 + y));
        Some(Placed {
            page,
            x: slot.0,
            y: slot.1,
            w,
            h,
            left: x0 as i32 - origin.0 as i32,
            top: y0 as i32 - origin.1 as i32,
        })
    }

    fn reserve(&mut self, w: u32, h: u32) -> Option<(u32, (u32, u32))> {
        let order = (self.current..self.pages.len()).chain(0..self.current);
        for i in order.collect::<Vec<_>>() {
            if let Some(slot) = self.pages[i].reserve(w, h) {
                self.current = i;
                return Some((i as u32, slot));
            }
        }
        if self.pages.len() < PAGES {
            self.pages.push(Page::new(self.next_generation));
            self.next_generation += 1;
            self.current = self.pages.len() - 1;
            let slot = self.pages[self.current].reserve(w, h)?;
            return Some((self.current as u32, slot));
        }
        let pinned_from = self.tick.saturating_sub(PINNED - 1);
        let mut stale: Vec<(u64, Key)> = self
            .used
            .iter()
            .filter(|(_, &used)| used < pinned_from)
            .map(|(key, &used)| (used, key.clone()))
            .collect();
        stale.sort_unstable();
        for (_, key) in stale {
            self.used.remove(&key);
            let Some(Some(p)) = self.placed.remove(&key) else {
                continue;
            };
            let page = &mut self.pages[p.page as usize];
            page.release(&p);
            if let Some(slot) = page.reserve(w, h) {
                self.current = p.page as usize;
                return Some((p.page, slot));
            }
        }
        self.full = true;
        None
    }
}

/// #1964: the glyph transform that slants a glyph `skew` degrees forward, as its face's synthesis
/// asks for an italic it lacks. Vello applies it with y down, so a forward lean shears x by −y.
pub fn slant(skew: f32) -> Affine {
    Affine::skew(-deep_canvas::ops::tan(f64::from(skew).to_radians()), 0.)
}

pub fn to_row(baseline: f64) -> f64 {
    baseline.round() - baseline
}

/// #1215: a glyph's transform about its pen position: its slant, then, for a glyph a vertical
/// run turns, a quarter turn clockwise (y down), so its baseline runs down the column and its
/// ascent faces the column's start side.
pub fn glyph_transform(skew: f32, turn: bool) -> Affine {
    if turn {
        Affine::new([0., 1., -1., 0., 0., 0.]) * slant(skew)
    } else {
        slant(skew)
    }
}
