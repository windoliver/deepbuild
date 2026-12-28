use std::hash::{Hash, Hasher};
use std::sync::Arc;

use crate::bands::Band;

use super::color::Hsla;
use super::geometry::{Bounds, Corners, DevicePixels, Edges, Pixels, Size};
use super::path::Corner;

#[derive(Clone, Debug)]
pub struct RenderImage {
    pub id: u64,
    frames: Vec<ImageFrame>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ImageFrame {
    pub width: u32,
    pub height: u32,
    pub bgra: Vec<u8>,
}

impl ImageFrame {
    pub fn new(width: u32, height: u32, bgra: Vec<u8>) -> ImageFrame {
        ImageFrame {
            width,
            height,
            bgra,
        }
    }
}

impl PartialEq for RenderImage {
    fn eq(&self, other: &Self) -> bool {
        self.id == other.id
    }
}

impl RenderImage {
    pub fn new(frames: impl IntoIterator<Item = ImageFrame>) -> RenderImage {
        use std::sync::atomic::{AtomicU64, Ordering};
        static NEXT: AtomicU64 = AtomicU64::new(1);
        RenderImage {
            id: NEXT.fetch_add(1, Ordering::Relaxed),
            frames: frames.into_iter().collect(),
        }
    }

    pub fn as_bytes(&self, frame_index: usize) -> Option<&[u8]> {
        self.frames.get(frame_index).map(|f| f.bgra.as_slice())
    }

    pub fn size(&self, frame_index: usize) -> Size<DevicePixels> {
        self.frames
            .get(frame_index)
            .map(|f| Size {
                width: DevicePixels(f.width as i32),
                height: DevicePixels(f.height as i32),
            })
            .unwrap_or_default()
    }

    pub fn frame_count(&self) -> usize {
        self.frames.len()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Paint {
    Quad {
        background: Hsla,
        gradient: Option<Gradient>,
        border_color: Hsla,
        border: Edges<Pixels>,
        radii: Corners<Pixels>,
    },
    Shadow {
        color: Hsla,
        blur: Pixels,
        radii: Corners<Pixels>,
    },
    Glyph {
        color: Hsla,
        page: u32,
        uv: [f32; 4],
    },
    Image {
        image: Arc<RenderImage>,
        frame: usize,
        radii: Corners<Pixels>,
        grayscale: bool,
    },
    Path {
        color: Hsla,
        triangles: Arc<[Corner<Pixels>]>,
    },
    Surface {
        id: u64,
        view: wgpu::TextureView,
    },
    Clear,
    Chrome(super::chrome_layers::Chrome),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Primitive {
    pub band: Band,
    pub bounds: Bounds<Pixels>,
    pub clip: Bounds<Pixels>,
    pub paint: Paint,
    pub private: bool,
}

impl Primitive {
    pub fn visible(&self) -> Bounds<Pixels> {
        self.bounds.intersect(&self.clip)
    }

    fn fingerprint(&self) -> u64 {
        let mut h = std::collections::hash_map::DefaultHasher::new();
        let mut f = |v: f32| v.to_bits().hash(&mut h);
        for b in [&self.bounds, &self.clip] {
            f(b.origin.x.0);
            f(b.origin.y.0);
            f(b.size.width.0);
            f(b.size.height.0);
        }
        let color = |c: &Hsla, f: &mut dyn FnMut(f32)| {
            f(c.h);
            f(c.s);
            f(c.l);
            f(c.a);
        };
        match &self.paint {
            Paint::Quad {
                background,
                gradient,
                border_color,
                border,
                radii,
            } => {
                f(1.);
                color(background, &mut f);
                if let Some(g) = gradient {
                    color(&g.to, &mut f);
                    f(g.angle);
                    f(g.from_percentage);
                    f(g.to_percentage);
                }
                color(border_color, &mut f);
                for v in [border.top, border.right, border.bottom, border.left] {
                    f(v.0);
                }
                for v in [
                    radii.top_left,
                    radii.top_right,
                    radii.bottom_right,
                    radii.bottom_left,
                ] {
                    f(v.0);
                }
            }
            Paint::Shadow { color: c, blur, .. } => {
                f(2.);
                color(c, &mut f);
                f(blur.0);
            }
            Paint::Glyph { color: c, page, uv } => {
                f(3.);
                color(c, &mut f);
                f(*page as f32);
                uv.iter().for_each(|v| f(*v));
            }
            Paint::Image {
                image,
                frame,
                grayscale,
                ..
            } => {
                f(4.);
                f(image.id as f32);
                f(*frame as f32);
                f(f32::from(u8::from(*grayscale)));
            }
            Paint::Path {
                color: c,
                triangles,
            } => {
                f(5.);
                color(c, &mut f);
                for c in triangles.iter() {
                    f(c.at.x.0);
                    f(c.at.y.0);
                    f(c.inside);
                }
            }
            Paint::Surface { id, .. } => {
                f(6.);
                id.hash(&mut h);
            }
            Paint::Clear => f(8.),
            Paint::Chrome(chrome) => {
                f(7.);
                chrome.fingerprint(&mut f);
            }
        }
        (self.band as u8).hash(&mut h);
        h.finish()
    }
}

#[derive(Default)]
pub(crate) struct DamageKeys {
    old: Vec<(u64, usize)>,
    new: Vec<(u64, usize)>,
    rects: Vec<Bounds<Pixels>>,
    merged: Vec<Bounds<Pixels>>,
}

fn keyed(scene: &[Primitive], keys: &mut Vec<(u64, usize)>) {
    keys.clear();
    keys.extend(
        scene
            .iter()
            .enumerate()
            .map(|(index, p)| (p.fingerprint(), index)),
    );
    keys.sort_unstable();
}

pub(crate) fn damage(
    before: &[Primitive],
    after: &[Primitive],
    keys: &mut DamageKeys,
) -> Vec<Bounds<Pixels>> {
    keyed(before, &mut keys.old);
    keyed(after, &mut keys.new);
    let (old, new, rects) = (&keys.old, &keys.new, &mut keys.rects);
    rects.clear();
    let (mut i, mut j) = (0, 0);
    while i < old.len() || j < new.len() {
        match (old.get(i), new.get(j)) {
            (Some(a), Some(b)) if a.0 == b.0 => {
                i += 1;
                j += 1;
            }
            (Some(a), Some(b)) if a.0 < b.0 => {
                rects.push(before[a.1].visible());
                i += 1;
            }
            (_, Some(b)) => {
                rects.push(after[b.1].visible());
                j += 1;
            }
            (Some(a), None) => {
                rects.push(before[a.1].visible());
                i += 1;
            }
            (None, None) => break,
        }
    }
    merge_into(rects, &mut keys.merged);
    keys.merged.clone()
}

const MOST_RECTS: usize = 16;

pub(super) fn merge(mut rects: Vec<Bounds<Pixels>>) -> Vec<Bounds<Pixels>> {
    let mut out = Vec::new();
    merge_into(&mut rects, &mut out);
    out
}

fn merge_into(rects: &mut Vec<Bounds<Pixels>>, out: &mut Vec<Bounds<Pixels>>) {
    out.clear();
    rects.retain(|r| !r.is_empty());
    if rects.len() > MOST_RECTS * MOST_RECTS {
        union_of(rects, out);
        return;
    }
    for &rect in rects.iter() {
        let mut rect = rect;
        while let Some(at) = out.iter().position(|o| o.intersects(&rect)) {
            rect = rect.union(&out.swap_remove(at));
        }
        out.push(rect);
    }
    if out.len() > MOST_RECTS {
        let all = out.iter().copied().reduce(|a, b| a.union(&b));
        out.clear();
        out.extend(all);
        return;
    }
    out.sort_by(|a, b| {
        (a.origin.y.0, a.origin.x.0)
            .partial_cmp(&(b.origin.y.0, b.origin.x.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
}

fn union_of(rects: &[Bounds<Pixels>], out: &mut Vec<Bounds<Pixels>>) {
    out.extend(rects.iter().copied().reduce(|a, b| a.union(&b)));
}

pub fn paint_order(scene: &[Primitive]) -> Vec<&Primitive> {
    let mut ordered: Vec<&Primitive> = scene.iter().collect();
    ordered.sort_by_key(|p| p.band);
    ordered
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gradient {
    pub angle: f32,
    pub to: Hsla,
    pub from_percentage: f32,
    pub to_percentage: f32,
}
