use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    ops::Range,
    sync::Arc,
};

use deep_canvas::gauge::{Gauge, Place};
use deep_canvas_marks::path::{self, Verb};
use deep_text::outlines::{outline_of, Cmd};
use deep_text::{
    Align, Atlas, Glyph, Placed, Rect, Shaper, Span, Spec, MAX_DEVICE_SIZE, PAGE, PAGES, PHASES,
};
pub use deep_text::{Role, Shaped};

use super::color::Hsla;
use super::geometry::{point, px, size, Bounds, Pixels, Point, Size};
use super::render::{Renderer, ATLAS_PAGES};
use super::window::{fill, Window, WindowId};

pub const OUTLINE_ABOVE: f32 = 64.;

const OUTLINES: usize = 4_096;

const FIRST_PAGE: u32 = 1 << 16;

pub(crate) const LAYERS: u32 = PAGES as u32;

static SHAPED: Gauge = Gauge::new("Text::shaped", Place::Heap, 4_096, 32_000_000);
static OUTLINED: Gauge = Gauge::new("Text::outlines", Place::Heap, OUTLINES as u64, 64_000_000);

pub(crate) fn layer(page: u32) -> Option<u32> {
    if page < ATLAS_PAGES {
        Some(page)
    } else {
        let label = page.checked_sub(FIRST_PAGE)?;
        (label < LAYERS).then_some(ATLAS_PAGES + label)
    }
}

fn shaped_bytes(s: &Shaped) -> u64 {
    80 * (s.glyphs.len() + s.decorations.len()) as u64
}

fn outline_bytes(fill: &Option<Fill>) -> u64 {
    fill.as_ref().map_or(0, |fill| 8 * fill.len() as u64)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Label {
    pub text: String,
    pub family: &'static str,
    pub fallback: Vec<&'static str>,
    pub lang: Option<String>,
    pub size: f32,
    pub weight: u16,
    pub width: Option<f32>,
    pub max_lines: Option<u16>,
    pub mask: bool,
    pub align: Align,
    pub bound: bool,
    pub spans: Vec<Span>,
    pub gap: f32,
    pub indent: f32,
    pub flow: deep_text::Flow,
    pub line_height: Option<f32>,
    pub zoom: f32,
}

impl Label {
    pub fn new(text: impl Into<String>) -> Self {
        Label {
            text: text.into(),
            family: Role::Body.family(),
            fallback: Vec::new(),
            lang: None,
            size: 13.,
            weight: 400,
            width: None,
            max_lines: None,
            mask: false,
            align: Align::Start,
            bound: false,
            spans: Vec::new(),
            gap: 0.,
            indent: 0.,
            flow: deep_text::Flow::Horizontal,
            line_height: None,
            zoom: 1.,
        }
    }

    fn spec(&self) -> Spec<'_> {
        Spec {
            text: &self.text,
            family: self.family,
            fallback: &self.fallback,
            lang: self.lang.as_deref(),
            size: self.size,
            weight: self.weight,
            line_height: self.line_height,
            width: self.width,
            max_lines: self.max_lines,
            align: self.align,
            bound: self.bound,
            tabular: self.bound,
            mask: self.mask,
            spans: &self.spans,
            gap: self.gap,
            indent: self.indent,
            flow: self.flow,
            zoom: self.zoom,
            scope: 0,
        }
    }
}

#[derive(Clone, PartialEq, Eq, Hash)]
struct ShapeKey {
    text: String,
    family: &'static str,
    fallback: Vec<&'static str>,
    lang: Option<String>,
    size: u32,
    weight: u16,
    width: Option<u32>,
    max_lines: Option<u16>,
    mask: bool,
    align: u8,
    bound: bool,
    spans: Vec<Span>,
    gap: u32,
    indent: u32,
    flow: (u8, bool, u8, Option<u32>, Option<u32>, u8),
    zoom: u32,
}

impl ShapeKey {
    fn of(label: &Label) -> Self {
        ShapeKey {
            text: label.text.clone(),
            family: label.family,
            fallback: label.fallback.clone(),
            lang: label.lang.clone(),
            size: label.size.to_bits(),
            weight: label.weight,
            width: label.width.map(f32::to_bits),
            max_lines: label.max_lines,
            mask: label.mask,
            align: label.align as u8,
            bound: label.bound,
            spans: label.spans.clone(),
            gap: label.gap.to_bits(),
            indent: label.indent.to_bits(),
            flow: match label.flow {
                deep_text::Flow::Horizontal => (0, false, 0, None, None, 0),
                deep_text::Flow::Vertical(c) => (
                    if c.rl { 1 } else { 2 },
                    c.upright,
                    c.combine,
                    c.height.map(f32::to_bits),
                    label.line_height.map(f32::to_bits),
                    c.planted.bits(),
                ),
            },
            zoom: label.zoom.to_bits(),
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Painted {
    pub sprites: usize,
    pub pages: Vec<(u32, usize)>,
    pub rasterized: u64,
    pub uploaded: usize,
    pub upload_bytes: usize,
    pub upload_rects: Vec<(u32, [u32; 4])>,
    pub upload_whole_pages: usize,
}

struct Held {
    generation: u32,
    read: u64,
}

#[derive(Clone, PartialEq, Eq, Hash)]
struct OutlineKey {
    blob: u64,
    index: u32,
    glyph: u32,
    size: u32,
    coords: Arc<[i16]>,
    skew: u32,
    turn: bool,
    bucket: i32,
}

type Fill = Arc<[[f32; 2]]>;

enum Shown {
    Sprite {
        place: Placed,
        at: [f32; 2],
        k: f32,
        grapheme: usize,
    },
    Path {
        fill: Fill,
        pen: [f32; 2],
        grapheme: usize,
    },
}

const FLAT_PX: f64 = 0.02;

type P = [f64; 2];

fn rings(cmds: &[Cmd], tol: f64) -> Vec<Vec<P>> {
    let verbs: Vec<Verb> = cmds
        .iter()
        .map(|c| match *c {
            Cmd::Move(p) => Verb::Move(p),
            Cmd::Line(p) => Verb::Line(p),
            Cmd::Quad(c, p) => Verb::Quad(c, p),
            Cmd::Cubic(c0, c1, p) => Verb::Cubic(c0, c1, p),
            Cmd::Close => Verb::Close,
        })
        .collect();
    let mut rings: Vec<Vec<P>> = path::flatten(&verbs, tol)
        .into_iter()
        .map(|line| line.points)
        .collect();
    for ring in &mut rings {
        while ring.len() > 1 && ring.first() == ring.last() {
            ring.pop();
        }
    }
    rings.retain(|ring| ring.len() > 2);
    rings
}

fn flattened(glyph: &Glyph, bucket: i32) -> Option<Vec<[f32; 2]>> {
    let cmds = outline_of(glyph)?;
    let u_per_px = 1. / 2f64.powi(bucket);
    Some(nonzero(&rings(&cmds, FLAT_PX * u_per_px)))
}

struct Edge {
    top: P,
    bottom: P,
    wind: i32,
}

impl Edge {
    fn x_at(&self, y: f64) -> f64 {
        let t = (y - self.top[1]) / (self.bottom[1] - self.top[1]);
        self.top[0] + (self.bottom[0] - self.top[0]) * t
    }
}

fn nonzero(rings: &[Vec<P>]) -> Vec<[f32; 2]> {
    let mut edges = Vec::new();
    let mut ys = Vec::new();
    for ring in rings {
        for (i, &a) in ring.iter().enumerate() {
            let b = ring[(i + 1) % ring.len()];
            ys.push(a[1]);
            if a[1] < b[1] {
                edges.push(Edge {
                    top: a,
                    bottom: b,
                    wind: 1,
                });
            } else if a[1] > b[1] {
                edges.push(Edge {
                    top: b,
                    bottom: a,
                    wind: -1,
                });
            }
        }
    }
    ys.sort_by(f64::total_cmp);
    ys.dedup();
    let mut out = Vec::new();
    for pair in ys.windows(2) {
        slab(&edges, pair[0], pair[1], &mut out);
    }
    out
}

fn slab(edges: &[Edge], y0: f64, y1: f64, out: &mut Vec<[f32; 2]>) {
    let mut active: Vec<(f64, f64, i32)> = edges
        .iter()
        .filter(|e| e.top[1] <= y0 && e.bottom[1] >= y1)
        .map(|e| (e.x_at(y0), e.x_at(y1), e.wind))
        .collect();
    let mut cut = y1;
    for (i, a) in active.iter().enumerate() {
        for b in &active[i + 1..] {
            let (top, bottom) = (a.0 - b.0, a.1 - b.1);
            if top * bottom < 0. {
                cut = cut.min(y0 + (y1 - y0) * top / (top - bottom));
            }
        }
    }
    if cut - y0 > 1e-9 && y1 - cut > 1e-9 {
        slab(edges, y0, cut, out);
        slab(edges, cut, y1, out);
        return;
    }
    active.sort_by(|a, b| (a.0 + a.1).total_cmp(&(b.0 + b.1)));
    let mut wind = 0;
    let mut left = (0., 0.);
    for &(top, bottom, w) in &active {
        let before = wind;
        wind += w;
        if before == 0 && wind != 0 {
            left = (top, bottom);
        } else if before != 0 && wind == 0 {
            let corners = [[left.0, y0], [top, y0], [bottom, y1], [left.1, y1]]
                .map(|p| [p[0] as f32, p[1] as f32]);
            out.extend([corners[0], corners[1], corners[2]]);
            out.extend([corners[0], corners[2], corners[3]]);
        }
    }
}

struct Text {
    shaper: Shaper,
    atlas: Atlas,
    shaped: HashMap<ShapeKey, Arc<Shaped>>,
    outlines: HashMap<OutlineKey, Option<Fill>>,
    held: [u64; 2],
    from_largest: u64,
    frame: Option<HashSet<ShapeKey>>,
    uploaded: HashMap<WindowId, HashMap<u32, Held>>,
    owed: HashMap<WindowId, Vec<(u32, Rect)>>,
    new_glyphs: Option<Vec<(u32, u32)>>,
    whole_page: bool,
    ring32: bool,
    ignores_opsz: bool,
    painted: bool,
    zooming: bool,
}

impl Text {
    fn new() -> Self {
        Text {
            shaper: Shaper::new(),
            atlas: Atlas::new(),
            shaped: HashMap::new(),
            outlines: HashMap::new(),
            held: [0; 2],
            from_largest: 0,
            frame: None,
            uploaded: HashMap::new(),
            owed: HashMap::new(),
            new_glyphs: None,
            whole_page: false,
            ring32: false,
            ignores_opsz: false,
            painted: false,
            zooming: false,
        }
    }

    fn shape(&mut self, label: &Label) -> Arc<Shaped> {
        if self.ignores_opsz {
            return Arc::new(self.shaper.shape_ignoring_opsz(&label.spec()));
        }
        let key = ShapeKey::of(label);
        if let Some(frame) = &mut self.frame {
            if !frame.contains(&key) {
                frame.insert(key.clone());
            }
        }
        if let Some(shaped) = self.shaped.get(&key) {
            return shaped.clone();
        }
        let shaped = self.shaper.shape(&label.spec());
        let bytes = shaped_bytes(&shaped);
        if self.shaped.len() as u64 >= SHAPED.bound.entries
            || self.held[0] + bytes > SHAPED.bound.bytes
        {
            SHAPED.sub(self.shaped.len() as u64, self.held[0]);
            self.shaped.clear();
            self.held[0] = 0;
        }
        SHAPED.add(1, bytes);
        self.held[0] += bytes;
        self.shaped.insert(key, shaped.clone());
        shaped
    }

    fn outline(&mut self, glyph: &Glyph, scale: f32) -> Option<Fill> {
        let key = OutlineKey {
            blob: glyph.font.data.id(),
            index: glyph.font.index,
            glyph: glyph.id,
            size: glyph.size.to_bits(),
            coords: glyph.coords.clone(),
            skew: glyph.skew.to_bits(),
            turn: glyph.turn,
            bucket: path::bucket(f64::from(scale)),
        };
        if let Some(found) = self.outlines.get(&key) {
            return found.clone();
        }
        let made: Option<Fill> = flattened(glyph, key.bucket).map(Into::into);
        let bytes = outline_bytes(&made);
        if self.outlines.len() >= OUTLINES || self.held[1] + bytes > OUTLINED.bound.bytes {
            OUTLINED.sub(self.outlines.len() as u64, self.held[1]);
            self.outlines.clear();
            self.held[1] = 0;
        }
        OUTLINED.add(1, bytes);
        self.held[1] += bytes;
        self.outlines.insert(key, made.clone());
        made
    }

    fn place(&mut self, label: &Label, origin: [f32; 2], scale: f32, snap: bool) -> Vec<Shown> {
        self.atlas.make_room();
        let zooming = self.zooming;
        let shaped = self.shape(label);
        let rows = snap && !zooming && shaped.flow == deep_text::Flow::Horizontal;
        let mut restarted = false;
        'whole: loop {
            let mut shown = Vec::with_capacity(shaped.glyphs.len());
            for glyph in &shaped.glyphs {
                let device = glyph.size * scale;
                let mut at = [origin[0] + glyph.x * scale, origin[1] + glyph.y * scale];
                if rows {
                    at[1] += deep_text::to_row(f64::from(at[1])) as f32;
                }
                let grapheme = glyph.grapheme;
                let before = self.atlas.rasterized();
                let placed = if device > OUTLINE_ABOVE || zooming {
                    if let Some(fill) = self.outline(glyph, scale) {
                        if !fill.is_empty() {
                            shown.push(Shown::Path {
                                fill,
                                pen: [at[0] / scale, at[1] / scale],
                                grapheme,
                            });
                        }
                        continue;
                    }
                    let k = device / MAX_DEVICE_SIZE;
                    self.atlas
                        .glyph(&glyph.font, glyph.id, &glyph.coords, MAX_DEVICE_SIZE)
                        .map(|place| Shown::Sprite {
                            place,
                            at: [at[0] + place.left as f32 * k, at[1] + place.top as f32 * k],
                            k,
                            grapheme,
                        })
                } else {
                    let (x, px) = pen(at[0]);
                    let (y, py) = pen(at[1]);
                    self.atlas
                        .glyph_turned(
                            &glyph.font,
                            (glyph.id, &glyph.coords),
                            device,
                            [px, py],
                            (glyph.skew, glyph.turn),
                        )
                        .map(|place| Shown::Sprite {
                            place,
                            at: [(x + place.left) as f32, (y + place.top) as f32],
                            k: 1.,
                            grapheme,
                        })
                };
                if let (Some(Shown::Sprite { place, .. }), Some(log)) =
                    (&placed, &mut self.new_glyphs)
                {
                    if self.atlas.rasterized() > before {
                        log.push((place.w, place.h));
                    }
                }
                match placed {
                    Some(placed) => shown.push(placed),
                    None if !restarted && self.atlas.make_room() => {
                        restarted = true;
                        continue 'whole;
                    }
                    None => {}
                }
            }
            return shown;
        }
    }
}

pub(super) fn pen(at: f32) -> (i32, u8) {
    let steps = (at * f32::from(PHASES)).round() as i32;
    let whole = steps.div_euclid(i32::from(PHASES));
    (whole, (steps - whole * i32::from(PHASES)) as u8)
}

thread_local! {
    static TEXT: RefCell<Text> = RefCell::new(Text::new());
}

pub fn shape(label: &Label) -> Arc<Shaped> {
    TEXT.with(|text| text.borrow_mut().shape(label))
}

pub fn watch_new_glyphs(on: bool) {
    TEXT.with(|text| text.borrow_mut().new_glyphs = on.then(Vec::new));
}

pub fn take_new_glyphs() -> Vec<(u32, u32)> {
    TEXT.with(|text| {
        text.borrow_mut()
            .new_glyphs
            .as_mut()
            .map(std::mem::take)
            .unwrap_or_default()
    })
}

pub fn plant_whole_page_upload(on: bool) {
    TEXT.with(|text| text.borrow_mut().whole_page = on);
}

pub fn zooming(on: bool) {
    TEXT.with(|text| text.borrow_mut().zooming = on);
}

pub fn plant_ring32_upload(on: bool) {
    TEXT.with(|text| text.borrow_mut().ring32 = on);
}

pub fn plant_ignores_opsz(on: bool) {
    TEXT.with(|text| text.borrow_mut().ignores_opsz = on);
}

pub fn measure(label: &Label) -> Size<Pixels> {
    let shaped = shape(label);
    size(px(shaped.width.ceil()), px(shaped.height))
}

pub fn fit(label: &Label, widest: Option<&str>) -> deep_text::Fit {
    TEXT.with(|text| text.borrow_mut().shaper.fit(&label.spec(), widest))
}

pub fn rasterized() -> u64 {
    TEXT.with(|text| text.borrow().atlas.rasterized())
}

pub fn from_largest() -> u64 {
    TEXT.with(|text| text.borrow().from_largest)
}

pub fn begin_frame() {
    TEXT.with(|text| match &mut text.borrow_mut().frame {
        Some(frame) => frame.clear(),
        unwatched => *unwatched = Some(HashSet::new()),
    });
}

pub fn frame_runs() -> usize {
    TEXT.with(|text| text.borrow().frame.as_ref().map_or(0, HashSet::len))
}

pub fn prepare(label: &Label, scale: f32) {
    prepare_at(point(px(0.), px(0.)), label, scale, false);
}

pub fn prepare_at(origin: Point<Pixels>, label: &Label, scale: f32, snap: bool) {
    TEXT.with(|text| {
        let at = [origin.x.0 * scale, origin.y.0 * scale];
        let mut text = text.borrow_mut();
        if std::mem::take(&mut text.painted) {
            text.atlas.tick();
        }
        text.place(label, at, scale, snap);
    });
}

pub fn upload(renderer: &Renderer, window: WindowId) {
    TEXT.with(|text| {
        let mut text = text.borrow_mut();
        let Some(owed) = text.owed.remove(&window) else {
            return;
        };
        for (page, rect) in owed {
            if let Some(bytes) = text.atlas.pages().get(page as usize).map(|p| p.bytes()) {
                renderer.write_atlas(ATLAS_PAGES + page, bytes, rect);
            }
        }
    });
}

pub fn paint_label(
    origin: Point<Pixels>,
    label: &Label,
    color: Hsla,
    window: &mut Window,
) -> Painted {
    paint_runs(origin, label, color, (&[], false), window)
}

const WHOLE: Rect = Rect {
    x: 0,
    y: 0,
    w: PAGE,
    h: PAGE,
};

pub fn paint_runs(
    origin: Point<Pixels>,
    label: &Label,
    color: Hsla,
    (runs, snap): (&[(Range<usize>, Hsla)], bool),
    window: &mut Window,
) -> Painted {
    TEXT.with(|text| {
        let mut text = text.borrow_mut();
        text.painted = true;
        let scale = window.scale_factor();
        let before = text.atlas.rasterized();
        let at = [origin.x.0 * scale, origin.y.0 * scale];
        let shown = text.place(label, at, scale, snap);
        super::glyph_tiles::note_label(
            &text.shape(label),
            shown.iter().filter_map(|shown| match shown {
                Shown::Sprite {
                    place, k, grapheme, ..
                } => Some((
                    [FIRST_PAGE + place.page, place.x, place.y],
                    [place.left as f32 * k, place.top as f32 * k],
                    *grapheme,
                )),
                Shown::Path { .. } => None,
            }),
            label.family,
            f32::from(label.weight),
            label.bound,
        );
        let decorations = text.shape(label).decorations.clone();
        let Text {
            atlas,
            uploaded,
            owed,
            from_largest,
            whole_page,
            ring32,
            ..
        } = &mut *text;
        let mut painted = Painted {
            rasterized: atlas.rasterized() - before,
            ..Painted::default()
        };
        let color_of = |grapheme: usize| {
            runs.iter()
                .find(|(span, _)| span.contains(&grapheme))
                .map_or(color, |(_, c)| *c)
        };
        let id = window.window_id();
        let held = uploaded.entry(id).or_default();
        let owed = owed.entry(id).or_default();
        held.retain(|&page, h| {
            atlas
                .pages()
                .get(page as usize)
                .is_some_and(|current| current.generation() == h.generation)
        });
        let mut synced: Vec<u32> = Vec::new();
        let sprites = shown.iter().filter_map(|shown| match shown {
            Shown::Sprite { place, .. } => Some(place),
            Shown::Path { .. } => None,
        });
        for place in sprites {
            if synced.contains(&place.page) {
                continue;
            }
            synced.push(place.page);
            let page = &atlas.pages()[place.page as usize];
            let (generation, written) = (page.generation(), page.written());
            match held.get_mut(&place.page) {
                Some(h) if h.read == written => continue,
                Some(h) if !*whole_page => {
                    let behind = written.saturating_sub(h.read);
                    let rects = (!*ring32 || behind <= deep_text::RING as u64)
                        .then(|| page.changed_since(h.read));
                    match rects {
                        Some(rects) => {
                            for r in rects {
                                painted.upload_bytes += (r.w * r.h) as usize;
                                painted
                                    .upload_rects
                                    .push((place.page, [r.x, r.y, r.w, r.h]));
                                owed.push((place.page, r));
                            }
                        }
                        None => {
                            painted.upload_bytes += (PAGE * PAGE) as usize;
                            painted.upload_whole_pages += 1;
                            owed.push((place.page, WHOLE));
                        }
                    }
                    h.read = written;
                    continue;
                }
                _ => {}
            }
            painted.upload_bytes += (PAGE * PAGE) as usize;
            painted.upload_whole_pages += 1;
            painted.uploaded += 1;
            owed.retain(|(owed_page, _)| *owed_page != place.page);
            owed.push((place.page, WHOLE));
            held.insert(
                place.page,
                Held {
                    generation,
                    read: written,
                },
            );
        }
        let page_side = PAGE as f32;
        for glyph in shown {
            let (place, at, k, grapheme) = match glyph {
                Shown::Path {
                    fill,
                    pen,
                    grapheme,
                } => {
                    let triangles: Vec<Point<Pixels>> = fill
                        .iter()
                        .map(|q| point(px(q[0] + pen[0]), px(q[1] + pen[1])))
                        .collect();
                    if let Ok(path) = super::path::Path::from_triangles(triangles) {
                        window.paint_path(path, color_of(grapheme));
                    }
                    continue;
                }
                Shown::Sprite {
                    place,
                    at,
                    k,
                    grapheme,
                } => (place, at, k, grapheme),
            };
            if k != 1. {
                *from_largest += 1;
            }
            let bounds = Bounds::new(
                point(px(at[0] / scale), px(at[1] / scale)),
                size(
                    px(place.w as f32 * k / scale),
                    px(place.h as f32 * k / scale),
                ),
            );
            let uv = [
                place.x as f32 / page_side,
                place.y as f32 / page_side,
                place.w as f32 / page_side,
                place.h as f32 / page_side,
            ];
            window.paint_glyph(bounds, FIRST_PAGE + place.page, uv, color_of(grapheme));
            painted.sprites += 1;
            match painted
                .pages
                .iter_mut()
                .find(|(page, _)| *page == place.page)
            {
                Some((_, count)) => *count += 1,
                None => painted.pages.push((place.page, 1)),
            }
        }
        for d in decorations {
            let [x, y, w, h] = d.rect;
            let bounds = Bounds::new(
                point(origin.x + px(x), origin.y + px(y)),
                size(px(w), px(h)),
            );
            window.paint_quad(fill(bounds, color_of(d.grapheme)));
        }
        painted
    })
}
