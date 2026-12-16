//! Labels `label@1`, `labels@1` (canvas primitives: Labels): placed on the CPU by priority, then
//! ID, each against an occupancy bitmap of `cell`-px cells in rows of 32-bit words that holds the
//! marks, routes, frame titles and status marks to avoid and every label placed before it, with its
//! padding. A label tries the spot it had in the bucket before it in the chain from the
//! document's base zoom, then its anchors in order; one that fits nowhere folds and joins its
//! frame's count. Buckets are √2 apart, so a bucket's placement depends only on the bucket, never
//! on how the view got there, and nothing here reads a clock.

use std::collections::BTreeMap;
use std::sync::Arc;

pub mod along;

pub use along::{Along, Reason};

/// The anchors a node label may take, in the order they are tried.
pub const NODE_ANCHORS: [Anchor; 9] = [
    Anchor::N,
    Anchor::E,
    Anchor::S,
    Anchor::W,
    Anchor::NE,
    Anchor::SE,
    Anchor::SW,
    Anchor::NW,
    Anchor::Middle,
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Anchor {
    N,
    NE,
    E,
    SE,
    S,
    SW,
    W,
    NW,
    Middle,
}

impl Anchor {
    pub fn name(self) -> &'static str {
        match self {
            Anchor::N => "n",
            Anchor::NE => "ne",
            Anchor::E => "e",
            Anchor::SE => "se",
            Anchor::S => "s",
            Anchor::SW => "sw",
            Anchor::W => "w",
            Anchor::NW => "nw",
            Anchor::Middle => "middle",
        }
    }

    pub fn read(s: &str) -> Option<Anchor> {
        NODE_ANCHORS.into_iter().find(|a| a.name() == s)
    }

    /// The label's top-left for a target box and a label size, `offset` px off the box.
    fn place(self, target: [f64; 4], w: f64, h: f64, offset: f64) -> (f64, f64) {
        let [x, y, tw, th] = target;
        let (cx, cy) = (x + tw / 2.0 - w / 2.0, y + th / 2.0 - h / 2.0);
        let (left, right) = (x - offset - w, x + tw + offset);
        let (top, bottom) = (y - offset - h, y + th + offset);
        match self {
            Anchor::N => (cx, top),
            Anchor::NE => (right, top),
            Anchor::E => (right, cy),
            Anchor::SE => (right, bottom),
            Anchor::S => (cx, bottom),
            Anchor::SW => (left, bottom),
            Anchor::W => (left, cy),
            Anchor::NW => (left, top),
            Anchor::Middle => (cx, cy),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fold {
    Dot,
    Count,
    Hide,
}

impl Fold {
    pub fn read(s: &str) -> Option<Fold> {
        Some(match s {
            "dot" => Fold::Dot,
            "count" => Fold::Count,
            "hide" => Fold::Hide,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        match self {
            Fold::Dot => "dot",
            Fold::Count => "count",
            Fold::Hide => "hide",
        }
    }
}

/// One label: its target's box in document u, its size in px, and how it places.
#[derive(Clone, Debug, PartialEq)]
pub struct Label {
    pub id: String,
    pub target: [f64; 4],
    pub w: f64,
    pub h: f64,
    pub priority: i16,
    pub needs_you: bool,
    pub anchors: Vec<Anchor>,
    pub offset: f64,
    pub padding: f64,
    pub fold: Fold,
    /// The zoom range it shows in, `[min, max]`.
    pub zoom: [f64; 2],
    pub along: Option<Along>,
}

/// What placement avoids, in document u: marks, routes (as their segments' boxes), frame titles and
/// status marks; status marks are never covered, even by a label's padding.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Avoid {
    pub boxes: Vec<[f64; 4]>,
    pub status: Vec<[f64; 4]>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Placement {
    pub cell: f64,
    /// The document's base zoom, where every chain starts.
    pub base: f64,
    /// The frame labels stay inside, `[x, y, w, h]` in document u.
    pub frame: [f64; 4],
    pub plant: along::Plant,
}

/// A label's outcome in one bucket: placed at a spot (top-left, screen px from the frame's
/// origin), or folded.
#[derive(Clone, Debug, PartialEq)]
pub enum Spot {
    At {
        anchor: Anchor,
        x: f64,
        y: f64,
    },
    Along {
        fraction: Option<along::Fraction>,
        runs: Arc<[along::Run]>,
    },
    Folded(Fold, Option<Reason>),
}

/// A label's top-left at `anchor` of a target box, `offset` px off it.
pub fn anchored(anchor: Anchor, target: [f64; 4], w: f64, h: f64, offset: f64) -> (f64, f64) {
    anchor.place(target, w, h, offset)
}

/// The bucket of a zoom: buckets are √2 apart, bucket 0 holding the base zoom.
pub fn bucket(zoom: f64, base: f64) -> i32 {
    (deep_canvas::ops::log2(zoom / base) * 2.0 + 1e-9).floor() as i32
}

/// A bucket's zoom, the one it is placed at.
pub fn bucket_zoom(bucket: i32, base: f64) -> f64 {
    base * deep_canvas::ops::pow(2.0, f64::from(bucket) / 2.0)
}

/// The occupancy bitmap: rows of 32-bit words, one bit per cell.
struct Bitmap {
    words: usize,
    rows: usize,
    bits: Vec<u32>,
    cell: f64,
}

impl Bitmap {
    fn new(w: f64, h: f64, cell: f64) -> Bitmap {
        let cols = (w / cell).ceil().max(1.0) as usize;
        let rows = (h / cell).ceil().max(1.0) as usize;
        let words = cols.div_ceil(32);
        Bitmap {
            words,
            rows,
            bits: vec![0; words * rows],
            cell,
        }
    }

    /// The cells a box covers, clipped to the bitmap; a box with no area covers none.
    fn span(&self, r: [f64; 4]) -> Option<(usize, usize, usize, usize)> {
        let [x, y, w, h] = r;
        if w <= 0.0 || h <= 0.0 {
            return None;
        }
        let c0 = (x / self.cell).floor().max(0.0) as usize;
        let r0 = (y / self.cell).floor().max(0.0) as usize;
        let c1 = ((x + w) / self.cell).ceil().min((self.words * 32) as f64) as usize;
        let r1 = ((y + h) / self.cell).ceil().min(self.rows as f64) as usize;
        (c1 > c0 && r1 > r0).then_some((c0, r0, c1, r1))
    }

    fn mask(c0: usize, c1: usize, word: usize) -> u32 {
        let lo = c0.max(word * 32) - word * 32;
        let hi = c1.min(word * 32 + 32) - word * 32;
        if hi <= lo {
            return 0;
        }
        if hi - lo == 32 {
            u32::MAX
        } else {
            ((1u32 << (hi - lo)) - 1) << lo
        }
    }

    fn any(&self, r: [f64; 4]) -> bool {
        let Some((c0, r0, c1, r1)) = self.span(r) else {
            return false;
        };
        (r0..r1).any(|row| {
            (c0 / 32..c1.div_ceil(32))
                .any(|word| self.bits[row * self.words + word] & Self::mask(c0, c1, word) != 0)
        })
    }

    fn set(&mut self, r: [f64; 4]) {
        let Some((c0, r0, c1, r1)) = self.span(r) else {
            return;
        };
        for row in r0..r1 {
            for word in c0 / 32..c1.div_ceil(32) {
                self.bits[row * self.words + word] |= Self::mask(c0, c1, word);
            }
        }
    }
}

/// The order labels place in: needs-you first, then higher priority, then ID.
fn ordered(labels: &[Label]) -> Vec<usize> {
    let mut order: Vec<usize> = (0..labels.len()).collect();
    order.sort_by(|&p, &q| {
        let (a, b) = (&labels[p], &labels[q]);
        b.needs_you
            .cmp(&a.needs_you)
            .then(b.priority.cmp(&a.priority))
            .then(a.id.cmp(&b.id))
    });
    order
}

/// One bucket's placement, given the bucket before it in the chain (none at the base).
fn place_at(
    labels: &[Label],
    avoid: &Avoid,
    p: &Placement,
    zoom: f64,
    previous: Option<&BTreeMap<String, Spot>>,
) -> BTreeMap<String, Spot> {
    let scale = |r: [f64; 4]| {
        [
            (r[0] - p.frame[0]) * zoom,
            (r[1] - p.frame[1]) * zoom,
            r[2] * zoom,
            r[3] * zoom,
        ]
    };
    let frame = [0.0, 0.0, p.frame[2] * zoom, p.frame[3] * zoom];
    let mut bitmap = Bitmap::new(frame[2], frame[3], p.cell);
    for &r in &avoid.boxes {
        bitmap.set(scale(r));
    }
    for &r in &avoid.status {
        bitmap.set(scale(r));
    }
    let mut out = BTreeMap::new();
    for i in ordered(labels) {
        let l = &labels[i];
        if zoom < l.zoom[0] || zoom > l.zoom[1] {
            out.insert(l.id.clone(), Spot::Folded(Fold::Hide, None));
            continue;
        }
        if let Some(a) = &l.along {
            let space = along::Space {
                zoom,
                origin: [p.frame[0], p.frame[1]],
                size: [frame[2], frame[3]],
                padding: l.padding,
                plant: p.plant,
            };
            let spot = match a.place(&space, &mut bitmap) {
                Ok((fraction, runs)) => Spot::Along {
                    fraction,
                    runs: runs.into(),
                },
                Err(reason) => Spot::Folded(l.fold, Some(reason)),
            };
            out.insert(l.id.clone(), spot);
            continue;
        }
        let target = scale(l.target);
        let kept = previous.and_then(|prev| match prev.get(&l.id) {
            Some(Spot::At { anchor, .. }) => Some(*anchor),
            _ => None,
        });
        let tries = kept.into_iter().chain(l.anchors.iter().copied());
        let mut spot = Spot::Folded(l.fold, Some(Reason::OutsideFrame));
        for anchor in tries {
            let (x, y) = anchor.place(target, l.w, l.h, l.offset);
            let body = [x, y, l.w, l.h];
            let padded = [
                x - l.padding,
                y - l.padding,
                l.w + 2.0 * l.padding,
                l.h + 2.0 * l.padding,
            ];
            let inside = body[0] >= 0.0
                && body[1] >= 0.0
                && body[0] + body[2] <= frame[2]
                && body[1] + body[3] <= frame[3];
            if !inside {
                continue;
            }
            if !bitmap.any(padded) {
                bitmap.set(padded);
                spot = Spot::At { anchor, x, y };
                break;
            }
            spot = Spot::Folded(l.fold, Some(Reason::Collision));
        }
        out.insert(l.id.clone(), spot);
    }
    out
}

/// A bucket's placement, by the chain from the base bucket to it, each step trying the spots of
/// the step before. The same bucket gives the same placement however the view reached it.
pub fn place(
    labels: &[Label],
    avoid: &Avoid,
    p: &Placement,
    bucket: i32,
) -> BTreeMap<String, Spot> {
    let mut chain: Option<BTreeMap<String, Spot>> = None;
    let step = if bucket >= 0 { 1 } else { -1 };
    let mut b = 0;
    loop {
        let next = place_at(labels, avoid, p, bucket_zoom(b, p.base), chain.as_ref());
        chain = Some(next);
        if b == bucket {
            break;
        }
        b += step;
    }
    chain.unwrap_or_default()
}

#[derive(Clone, Debug)]
pub struct BucketCache {
    labels: Vec<Label>,
    avoid: Avoid,
    placement: Placement,
    placed: BTreeMap<i32, Arc<BTreeMap<String, Spot>>>,
    grid: Grid,
    chains: u64,
}

#[derive(Clone, Debug)]
struct Grid {
    size: f64,
    cells: BTreeMap<(i64, i64), Vec<usize>>,
}

impl Grid {
    fn new(labels: &[Label]) -> Grid {
        let size = labels
            .iter()
            .map(|l| l.target[2].max(l.target[3]))
            .fold(64.0, f64::max);
        let mut grid = Grid {
            size,
            cells: BTreeMap::new(),
        };
        for (i, l) in labels.iter().enumerate() {
            let ((c0, r0), (c1, r1)) = grid.span(l.target);
            for c in c0..=c1 {
                for r in r0..=r1 {
                    grid.cells.entry((c, r)).or_default().push(i);
                }
            }
        }
        grid
    }

    fn span(&self, r: [f64; 4]) -> ((i64, i64), (i64, i64)) {
        let cell = |v: f64| (v / self.size).floor() as i64;
        (
            (cell(r[0]), cell(r[1])),
            (cell(r[0] + r[2]), cell(r[1] + r[3])),
        )
    }

    fn within(&self, window: [f64; 4], labels: &[Label]) -> Vec<usize> {
        let ((c0, r0), (c1, r1)) = self.span(window);
        let mut out: Vec<usize> = Vec::new();
        if (c1 - c0 + 1).saturating_mul(r1 - r0 + 1) > self.cells.len() as i64 {
            out.extend(0..labels.len());
        } else {
            for c in c0..=c1 {
                for r in r0..=r1 {
                    out.extend(self.cells.get(&(c, r)).into_iter().flatten());
                }
            }
            out.sort_unstable();
            out.dedup();
        }
        let [x, y, w, h] = window;
        out.retain(|&i| {
            let t = labels[i].target;
            t[0] < x + w && x < t[0] + t[2] && t[1] < y + h && y < t[1] + t[3]
        });
        out
    }
}

impl BucketCache {
    pub fn new(labels: Vec<Label>, avoid: Avoid, placement: Placement) -> BucketCache {
        BucketCache {
            grid: Grid::new(&labels),
            labels,
            avoid,
            placement,
            placed: BTreeMap::new(),
            chains: 0,
        }
    }

    pub fn planted(&self, plant: along::Plant) -> BucketCache {
        BucketCache::new(
            self.labels.clone(),
            self.avoid.clone(),
            Placement {
                plant,
                ..self.placement
            },
        )
    }

    pub fn chains(&self) -> u64 {
        self.chains
    }

    pub fn bucket(&mut self, bucket: i32) -> Arc<BTreeMap<String, Spot>> {
        if let Some(hit) = self.placed.get(&bucket) {
            return hit.clone();
        }
        let step = if bucket >= 0 { 1 } else { -1 };
        let mut b = bucket;
        while b != 0 && !self.placed.contains_key(&(b - step)) {
            b -= step;
        }
        let mut chain = (b != 0).then(|| self.placed[&(b - step)].clone());
        loop {
            let zoom = bucket_zoom(b, self.placement.base);
            let next = Arc::new(place_at(
                &self.labels,
                &self.avoid,
                &self.placement,
                zoom,
                chain.as_deref(),
            ));
            self.chains += 1;
            self.placed.insert(b, next.clone());
            if b == bucket {
                return next;
            }
            chain = Some(next);
            b += step;
        }
    }

    pub fn view(&mut self, zoom: f64, window: [f64; 4]) -> Vec<(usize, Spot)> {
        let spots = self.bucket(bucket(zoom, self.placement.base));
        self.grid
            .within(window, &self.labels)
            .into_iter()
            .map(|i| (i, spots[&self.labels[i].id].clone()))
            .collect()
    }
}

/// How far into a bucket labels start fading toward the next one: the last eighth of its span.
pub const FADE_MARGIN: f64 = 0.125;

/// A label's opacity at a zoom: 1 inside its bucket, easing toward the next bucket's state over
/// the bucket's last [`FADE_MARGIN`] of log-zoom. It reads the zoom only, never the time.
pub fn opacity(here: &Spot, next: &Spot, zoom: f64, base: f64) -> f64 {
    let visible = |s: &Spot| f64::from(u8::from(matches!(s, Spot::At { .. } | Spot::Along { .. })));
    let pos = deep_canvas::ops::log2(zoom / base) * 2.0;
    let into = pos - pos.floor();
    let (a, b) = (visible(here), visible(next));
    if into < 1.0 - FADE_MARGIN || a == b {
        return a;
    }
    let t = (into - (1.0 - FADE_MARGIN)) / FADE_MARGIN;
    a + (b - a) * t
}
