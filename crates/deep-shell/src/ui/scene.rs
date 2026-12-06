use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use crate::bands::Band;

use super::color::Hsla;
use super::geometry::{Bounds, Corners, DevicePixels, Edges, Pixels, Point, Size};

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
        radii: Corners<Pixels>,
        grayscale: bool,
    },
    Path {
        color: Hsla,
        triangles: Arc<[Point<Pixels>]>,
    },
    Surface {
        id: u64,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Primitive {
    pub band: Band,
    pub bounds: Bounds<Pixels>,
    pub clip: Bounds<Pixels>,
    pub paint: Paint,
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
                border_color,
                border,
                radii,
            } => {
                f(1.);
                color(background, &mut f);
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
                image, grayscale, ..
            } => {
                f(4.);
                f(image.id as f32);
                f(f32::from(u8::from(*grayscale)));
            }
            Paint::Path {
                color: c,
                triangles,
            } => {
                f(5.);
                color(c, &mut f);
                for p in triangles.iter() {
                    f(p.x.0);
                    f(p.y.0);
                }
            }
            Paint::Surface { id } => {
                f(6.);
                f(*id as f32);
            }
        }
        (self.band as u8).hash(&mut h);
        h.finish()
    }
}

pub fn damage(before: &[Primitive], after: &[Primitive]) -> Vec<Bounds<Pixels>> {
    let mut left: HashMap<u64, Vec<usize>> = HashMap::new();
    for (index, p) in before.iter().enumerate() {
        left.entry(p.fingerprint()).or_default().push(index);
    }
    let mut rects = Vec::new();
    for p in after {
        let same = left.get_mut(&p.fingerprint()).and_then(|list| list.pop());
        if same.is_none() {
            rects.push(p.visible());
        }
    }
    for list in left.values() {
        rects.extend(list.iter().map(|&i| before[i].visible()));
    }
    merge(rects)
}

fn merge(rects: Vec<Bounds<Pixels>>) -> Vec<Bounds<Pixels>> {
    let mut out: Vec<Bounds<Pixels>> = Vec::new();
    for rect in rects.into_iter().filter(|r| !r.is_empty()) {
        let mut rect = rect;
        while let Some(at) = out.iter().position(|o| o.intersects(&rect)) {
            rect = rect.union(&out.swap_remove(at));
        }
        out.push(rect);
    }
    out.sort_by(|a, b| {
        (a.origin.y.0, a.origin.x.0)
            .partial_cmp(&(b.origin.y.0, b.origin.x.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    out
}

pub fn paint_order(scene: &[Primitive]) -> Vec<&Primitive> {
    let mut ordered: Vec<&Primitive> = scene.iter().collect();
    ordered.sort_by_key(|p| p.band);
    ordered
}
