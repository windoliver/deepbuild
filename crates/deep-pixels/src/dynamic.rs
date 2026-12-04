use crate::buffer::{GrayAlphaImage, GrayImage, ImageBuffer, Pixel, RgbImage, RgbaImage};
use crate::metadata::Orientation;
use crate::reader::ImageDecoder;
use crate::{ColorType, ImageError, ImageResult, LimitErrorKind};

#[derive(Clone, Debug, PartialEq)]
pub struct Samples16 {
    width: u32,
    height: u32,
    color: ColorType,
    data: Vec<u16>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum DynamicImage {
    ImageLuma8(GrayImage),
    ImageLumaA8(GrayAlphaImage),
    ImageRgb8(RgbImage),
    ImageRgba8(RgbaImage),
    Image16(Samples16),
}

#[derive(Copy, Clone, PartialEq)]
enum Layout {
    Luma,
    LumaAlpha,
    Rgb,
    Rgba,
}

impl Layout {
    fn of(color: ColorType) -> Self {
        match color.channel_count() {
            1 => Layout::Luma,
            2 => Layout::LumaAlpha,
            3 => Layout::Rgb,
            _ => Layout::Rgba,
        }
    }

    fn channels(self) -> usize {
        match self {
            Layout::Luma => 1,
            Layout::LumaAlpha => 2,
            Layout::Rgb => 3,
            Layout::Rgba => 4,
        }
    }

    fn floats(self) -> usize {
        match self {
            Layout::Rgb | Layout::Luma => 3,
            Layout::Rgba | Layout::LumaAlpha => 4,
        }
    }
}

const SRGB_LUMINANCE: [f32; 3] = [
    f32::from_bits(1046069339),
    f32::from_bits(1060574716),
    f32::from_bits(1033097077),
];

trait Component: Copy {
    fn expand(self) -> f32;
    fn narrow(self) -> u8;
}

impl Component for u8 {
    fn expand(self) -> f32 {
        const R: f32 = 1.0 / u8::MAX as f32;
        self as f32 * R
    }

    fn narrow(self) -> u8 {
        self
    }
}

impl Component for u16 {
    fn expand(self) -> f32 {
        const R: f32 = 1.0 / u16::MAX as f32;
        self as f32 * R
    }

    fn narrow(self) -> u8 {
        ((u32::from(self) + 128) / 257) as u8
    }
}

#[cfg(any(
    all(
        any(target_arch = "x86", target_arch = "x86_64"),
        target_feature = "fma"
    ),
    all(target_arch = "aarch64", target_feature = "neon")
))]
fn multiply_accumulate(acc: f32, a: f32, b: f32) -> f32 {
    a.mul_add(b, acc)
}

#[cfg(not(any(
    all(
        any(target_arch = "x86", target_arch = "x86_64"),
        target_feature = "fma"
    ),
    all(target_arch = "aarch64", target_feature = "neon")
)))]
fn multiply_accumulate(acc: f32, a: f32, b: f32) -> f32 {
    acc + a * b
}

fn clamp(v: f32) -> u8 {
    (v * u8::MAX as f32).round() as u8
}

fn cast<T: Component>(from: Layout, into: Layout, data: &[T]) -> Vec<u8> {
    let (n, m) = (from.channels(), into.channels());
    let pixels = data.len() / n;
    let mut out = Vec::with_capacity(pixels * m);
    match (from, into) {
        _ if from == into => out.extend(data.iter().map(|c| c.narrow())),
        (Layout::Rgb, Layout::Rgba) | (Layout::Luma, Layout::LumaAlpha) => {
            for p in data.chunks_exact(n) {
                out.extend(p.iter().map(|c| c.narrow()));
                out.push(u8::MAX);
            }
        }
        (Layout::Rgba, Layout::Rgb) | (Layout::LumaAlpha, Layout::Luma) => {
            for p in data.chunks_exact(n) {
                out.extend(p[..m].iter().map(|c| c.narrow()));
            }
        }
        _ => {
            for p in data.chunks_exact(n) {
                let mut f = [0.0f32, 0.0, 0.0, 1.0];
                match from {
                    Layout::Luma | Layout::LumaAlpha => {
                        let l = p[0].expand();
                        f[..3].copy_from_slice(&[l, l, l]);
                        if from == Layout::LumaAlpha {
                            f[3] = p[1].expand();
                        }
                    }
                    Layout::Rgb | Layout::Rgba => {
                        for (v, c) in f.iter_mut().zip(p) {
                            *v = c.expand();
                        }
                    }
                }
                if from.floats() == 3 && into.floats() == 4 {
                    f[3] = 1.0;
                }
                match into {
                    Layout::Rgb => out.extend(f[..3].iter().map(|&v| clamp(v))),
                    Layout::Rgba => out.extend(f.iter().map(|&v| clamp(v))),
                    Layout::Luma | Layout::LumaAlpha => {
                        let mut luma = 0.0;
                        for (&c, coef) in f[..3].iter().zip(SRGB_LUMINANCE) {
                            luma = multiply_accumulate(luma, c, coef);
                        }
                        out.push(clamp(luma));
                        if into == Layout::LumaAlpha {
                            out.push(clamp(f[3]));
                        }
                    }
                }
            }
        }
    }
    out
}

pub(crate) fn reorient<T: Copy + Default>(
    (w, h): (u32, u32),
    channels: usize,
    data: &[T],
    o: Orientation,
) -> ((u32, u32), Vec<T>) {
    use Orientation::*;
    let turned = matches!(o, Rotate90 | Rotate270 | Rotate90FlipH | Rotate270FlipH);
    let (ow, oh) = if turned { (h, w) } else { (w, h) };
    let mut out = vec![T::default(); data.len()];
    for y in 0..h {
        for x in 0..w {
            let (dx, dy) = match o {
                NoTransforms => (x, y),
                Rotate90 => (h - y - 1, x),
                Rotate180 => (w - x - 1, h - y - 1),
                Rotate270 => (y, w - x - 1),
                FlipHorizontal => (w - x - 1, y),
                FlipVertical => (x, h - 1 - y),
                Rotate90FlipH => (y, x),
                Rotate270FlipH => (h - 1 - y, w - x - 1),
            };
            let from = (y as usize * w as usize + x as usize) * channels;
            let to = (dy as usize * ow as usize + dx as usize) * channels;
            out[to..to + channels].copy_from_slice(&data[from..from + channels]);
        }
    }
    ((ow, oh), out)
}

impl<P: Pixel> ImageBuffer<P> {
    pub(crate) fn oriented(&self, o: Orientation) -> Self {
        let ((w, h), data) = reorient(
            self.dimensions(),
            usize::from(P::CHANNEL_COUNT),
            self.samples(),
            o,
        );
        ImageBuffer::from_raw(w, h, data).expect("a turned picture keeps its pixels")
    }
}

fn cast_to<P: Pixel>(image: &DynamicImage) -> ImageBuffer<P> {
    let (w, h) = image.dimensions();
    let into = Layout::of(P::COLOR_TYPE);
    let data = match image {
        DynamicImage::ImageLuma8(b) => cast(Layout::Luma, into, b.samples()),
        DynamicImage::ImageLumaA8(b) => cast(Layout::LumaAlpha, into, b.samples()),
        DynamicImage::ImageRgb8(b) => cast(Layout::Rgb, into, b.samples()),
        DynamicImage::ImageRgba8(b) => cast(Layout::Rgba, into, b.samples()),
        DynamicImage::Image16(s) => cast(Layout::of(s.color), into, &s.data),
    };
    ImageBuffer::from_raw(w, h, data).expect("a cast keeps every pixel")
}

impl DynamicImage {
    pub fn from_decoder(decoder: impl ImageDecoder) -> ImageResult<Self> {
        let (w, h) = decoder.dimensions();
        let color = decoder.color_type();
        let total = usize::try_from(decoder.total_bytes())
            .ok()
            .filter(|&n| n <= isize::MAX as usize)
            .ok_or(ImageError::limit(LimitErrorKind::InsufficientMemory))?;
        let mismatch = || {
            ImageError::Parameter("The Image's dimensions are either too small or too large".into())
        };
        if color.bytes_per_pixel() == color.channel_count() {
            let mut buf = vec![0u8; total];
            decoder.read_image(&mut buf)?;
            Ok(match color {
                ColorType::L8 => {
                    DynamicImage::ImageLuma8(ImageBuffer::from_raw(w, h, buf).ok_or_else(mismatch)?)
                }
                ColorType::La8 => DynamicImage::ImageLumaA8(
                    ImageBuffer::from_raw(w, h, buf).ok_or_else(mismatch)?,
                ),
                ColorType::Rgb8 => {
                    DynamicImage::ImageRgb8(ImageBuffer::from_raw(w, h, buf).ok_or_else(mismatch)?)
                }
                _ => {
                    DynamicImage::ImageRgba8(ImageBuffer::from_raw(w, h, buf).ok_or_else(mismatch)?)
                }
            })
        } else {
            let mut data = vec![0u16; total / 2];
            decoder.read_image(bytemuck::cast_slice_mut(&mut data))?;
            let fits = usize::from(color.channel_count())
                .checked_mul(w as usize)
                .and_then(|n| n.checked_mul(h as usize))
                .is_some_and(|n| n <= data.len());
            if !fits {
                return Err(mismatch());
            }
            Ok(DynamicImage::Image16(Samples16 {
                width: w,
                height: h,
                color,
                data,
            }))
        }
    }

    pub fn dimensions(&self) -> (u32, u32) {
        match self {
            DynamicImage::ImageLuma8(b) => b.dimensions(),
            DynamicImage::ImageLumaA8(b) => b.dimensions(),
            DynamicImage::ImageRgb8(b) => b.dimensions(),
            DynamicImage::ImageRgba8(b) => b.dimensions(),
            DynamicImage::Image16(s) => (s.width, s.height),
        }
    }

    pub fn width(&self) -> u32 {
        self.dimensions().0
    }

    pub fn height(&self) -> u32 {
        self.dimensions().1
    }

    pub fn color(&self) -> ColorType {
        match self {
            DynamicImage::ImageLuma8(_) => ColorType::L8,
            DynamicImage::ImageLumaA8(_) => ColorType::La8,
            DynamicImage::ImageRgb8(_) => ColorType::Rgb8,
            DynamicImage::ImageRgba8(_) => ColorType::Rgba8,
            DynamicImage::Image16(s) => s.color,
        }
    }

    pub fn to_rgba8(&self) -> RgbaImage {
        match self {
            DynamicImage::ImageRgba8(b) => b.clone(),
            x => cast_to(x),
        }
    }

    pub fn into_rgba8(self) -> RgbaImage {
        match self {
            DynamicImage::ImageRgba8(b) => b,
            x => cast_to(&x),
        }
    }

    pub fn to_rgb8(&self) -> RgbImage {
        match self {
            DynamicImage::ImageRgb8(b) => b.clone(),
            x => cast_to(x),
        }
    }

    pub fn into_rgb8(self) -> RgbImage {
        match self {
            DynamicImage::ImageRgb8(b) => b,
            x => cast_to(&x),
        }
    }

    pub fn to_luma8(&self) -> GrayImage {
        match self {
            DynamicImage::ImageLuma8(b) => b.clone(),
            x => cast_to(x),
        }
    }

    pub fn apply_orientation(&mut self, orientation: Orientation) {
        *self = match self {
            DynamicImage::ImageLuma8(b) => DynamicImage::ImageLuma8(b.oriented(orientation)),
            DynamicImage::ImageLumaA8(b) => DynamicImage::ImageLumaA8(b.oriented(orientation)),
            DynamicImage::ImageRgb8(b) => DynamicImage::ImageRgb8(b.oriented(orientation)),
            DynamicImage::ImageRgba8(b) => DynamicImage::ImageRgba8(b.oriented(orientation)),
            DynamicImage::Image16(s) => {
                let ((width, height), data) = reorient(
                    (s.width, s.height),
                    usize::from(s.color.channel_count()),
                    &s.data,
                    orientation,
                );
                DynamicImage::Image16(Samples16 {
                    width,
                    height,
                    color: s.color,
                    data,
                })
            }
        };
    }
}

impl From<RgbaImage> for DynamicImage {
    fn from(b: RgbaImage) -> Self {
        DynamicImage::ImageRgba8(b)
    }
}
