use std::fmt;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::marker::PhantomData;
use std::ops::{Deref, DerefMut, Index, IndexMut};
use std::path::Path;

use crate::codecs::png::PngEncoder;
use crate::codecs::ImageEncoder;
use crate::{ColorType, ImageError, ImageFormat, ImageResult};

pub trait Pixel: Copy + PartialEq + fmt::Debug + bytemuck::Pod {
    const CHANNEL_COUNT: u8;
    const COLOR_TYPE: ColorType;

    fn channels(&self) -> &[u8];

    fn channels_mut(&mut self) -> &mut [u8];

    fn blend(&mut self, other: &Self);
}

macro_rules! pixel {
    ($name:ident, $n:expr, $color:expr) => {
        #[derive(Copy, Clone, Debug, PartialEq, Eq, Hash, Default)]
        #[repr(transparent)]
        pub struct $name<T>(pub [T; $n]);

        unsafe impl bytemuck::Zeroable for $name<u8> {}
        unsafe impl bytemuck::Pod for $name<u8> {}

        impl<T> From<[T; $n]> for $name<T> {
            fn from(c: [T; $n]) -> Self {
                $name(c)
            }
        }

        impl<T> Index<usize> for $name<T> {
            type Output = T;
            fn index(&self, i: usize) -> &T {
                &self.0[i]
            }
        }

        impl<T> IndexMut<usize> for $name<T> {
            fn index_mut(&mut self, i: usize) -> &mut T {
                &mut self.0[i]
            }
        }

        impl Pixel for $name<u8> {
            const CHANNEL_COUNT: u8 = $n;
            const COLOR_TYPE: ColorType = $color;

            fn channels(&self) -> &[u8] {
                &self.0
            }

            fn channels_mut(&mut self) -> &mut [u8] {
                &mut self.0
            }

            fn blend(&mut self, other: &Self) {
                blend(&mut self.0, &other.0);
            }
        }
    };
}

pixel!(Rgba, 4, ColorType::Rgba8);
pixel!(Rgb, 3, ColorType::Rgb8);
pixel!(Luma, 1, ColorType::L8);
pixel!(LumaA, 2, ColorType::La8);

fn blend<const N: usize>(bottom: &mut [u8; N], top: &[u8; N]) {
    if N != 4 {
        *bottom = *top;
        return;
    }
    if top[3] == 0 {
        return;
    }
    if top[3] == u8::MAX {
        *bottom = *top;
        return;
    }
    let max = f32::from(u8::MAX);
    let [bg_r, bg_g, bg_b, bg_a] = [0, 1, 2, 3].map(|i| f32::from(bottom[i]) / max);
    let [fg_r, fg_g, fg_b, fg_a] = [0, 1, 2, 3].map(|i| f32::from(top[i]) / max);
    let alpha_final = bg_a + fg_a - bg_a * fg_a;
    if alpha_final == 0.0 {
        return;
    }
    let (bg_r_a, bg_g_a, bg_b_a) = (bg_r * bg_a, bg_g * bg_a, bg_b * bg_a);
    let (fg_r_a, fg_g_a, fg_b_a) = (fg_r * fg_a, fg_g * fg_a, fg_b * fg_a);
    let out = [
        (fg_r_a + bg_r_a * (1.0 - fg_a)) / alpha_final,
        (fg_g_a + bg_g_a * (1.0 - fg_a)) / alpha_final,
        (fg_b_a + bg_b_a * (1.0 - fg_a)) / alpha_final,
        alpha_final,
    ];
    for (c, v) in bottom.iter_mut().zip(out) {
        *c = (max * v) as u8;
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Default)]
pub struct ImageBuffer<P> {
    width: u32,
    height: u32,
    data: Vec<u8>,
    pixel: PhantomData<P>,
}

pub type RgbaImage = ImageBuffer<Rgba<u8>>;
pub type RgbImage = ImageBuffer<Rgb<u8>>;
pub type GrayImage = ImageBuffer<Luma<u8>>;
pub type GrayAlphaImage = ImageBuffer<LumaA<u8>>;

fn buffer_len(channels: u8, width: u32, height: u32) -> Option<usize> {
    usize::from(channels)
        .checked_mul(width as usize)?
        .checked_mul(height as usize)
}

impl<P: Pixel> ImageBuffer<P> {
    pub fn new(width: u32, height: u32) -> Self {
        let len = buffer_len(P::CHANNEL_COUNT, width, height)
            .expect("Buffer length in `ImageBuffer::new` overflows usize");
        ImageBuffer {
            width,
            height,
            data: vec![0; len],
            pixel: PhantomData,
        }
    }

    pub fn from_raw(width: u32, height: u32, data: Vec<u8>) -> Option<Self> {
        buffer_len(P::CHANNEL_COUNT, width, height)
            .is_some_and(|len| len <= data.len())
            .then_some(ImageBuffer {
                width,
                height,
                data,
                pixel: PhantomData,
            })
    }

    pub fn from_pixel(width: u32, height: u32, pixel: P) -> Self {
        let mut image = Self::new(width, height);
        image.pixels_mut().for_each(|p| *p = pixel);
        image
    }

    pub fn from_fn(width: u32, height: u32, mut f: impl FnMut(u32, u32) -> P) -> Self {
        let mut image = Self::new(width, height);
        for (x, y, p) in image.enumerate_pixels_mut() {
            *p = f(x, y);
        }
        image
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    pub fn as_raw(&self) -> &Vec<u8> {
        &self.data
    }

    pub fn into_raw(self) -> Vec<u8> {
        self.data
    }

    fn len(&self) -> usize {
        usize::from(P::CHANNEL_COUNT) * self.width as usize * self.height as usize
    }

    pub(crate) fn samples(&self) -> &[u8] {
        &self.data[..self.len()]
    }

    fn all(&self) -> &[P] {
        bytemuck::cast_slice(self.samples())
    }

    fn all_mut(&mut self) -> &mut [P] {
        let len = self.len();
        bytemuck::cast_slice_mut(&mut self.data[..len])
    }

    fn index_of(&self, x: u32, y: u32) -> Option<usize> {
        (x < self.width && y < self.height).then(|| y as usize * self.width as usize + x as usize)
    }

    #[track_caller]
    fn checked(&self, x: u32, y: u32) -> usize {
        self.index_of(x, y).unwrap_or_else(|| {
            panic!(
                "Image index {:?} out of bounds {:?}",
                (x, y),
                (self.width, self.height)
            )
        })
    }

    #[track_caller]
    pub fn get_pixel(&self, x: u32, y: u32) -> &P {
        &self.all()[self.checked(x, y)]
    }

    pub fn get_pixel_checked(&self, x: u32, y: u32) -> Option<&P> {
        self.index_of(x, y).map(|i| &self.all()[i])
    }

    #[track_caller]
    pub fn get_pixel_mut(&mut self, x: u32, y: u32) -> &mut P {
        let i = self.checked(x, y);
        &mut self.all_mut()[i]
    }

    #[track_caller]
    pub fn put_pixel(&mut self, x: u32, y: u32, pixel: P) {
        *self.get_pixel_mut(x, y) = pixel;
    }

    pub fn pixels(&self) -> std::slice::Iter<'_, P> {
        self.all().iter()
    }

    pub fn pixels_mut(&mut self) -> std::slice::IterMut<'_, P> {
        self.all_mut().iter_mut()
    }

    pub fn enumerate_pixels(&self) -> impl Iterator<Item = (u32, u32, &P)> {
        let w = self.width.max(1) as usize;
        self.all()
            .iter()
            .enumerate()
            .map(move |(i, p)| ((i % w) as u32, (i / w) as u32, p))
    }

    pub fn enumerate_pixels_mut(&mut self) -> impl Iterator<Item = (u32, u32, &mut P)> {
        let w = self.width.max(1) as usize;
        self.all_mut()
            .iter_mut()
            .enumerate()
            .map(move |(i, p)| ((i % w) as u32, (i / w) as u32, p))
    }

    pub fn save<Q: AsRef<Path>>(&self, path: Q) -> ImageResult<()> {
        let format = ImageFormat::from_path(path.as_ref())?;
        self.save_with_format(path, format)
    }

    pub fn save_with_format<Q: AsRef<Path>>(
        &self,
        path: Q,
        format: ImageFormat,
    ) -> ImageResult<()> {
        let file = &mut BufWriter::new(File::create(path)?);
        self.write_to(file, format)
    }

    pub fn write_to<W: Write>(&self, writer: &mut W, format: ImageFormat) -> ImageResult<()> {
        match format {
            ImageFormat::Png => PngEncoder::new(writer).write_image(
                self.samples(),
                self.width,
                self.height,
                P::COLOR_TYPE.into(),
            ),
            ImageFormat::Jpeg => Err(ImageError::Unsupported(
                "this build encodes no JPEG through a buffer".into(),
            )),
        }
    }
}

impl<P> Deref for ImageBuffer<P> {
    type Target = [u8];

    fn deref(&self) -> &[u8] {
        &self.data
    }
}

impl<P> DerefMut for ImageBuffer<P> {
    fn deref_mut(&mut self) -> &mut [u8] {
        &mut self.data
    }
}
