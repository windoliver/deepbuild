use std::borrow::Cow;
use std::io::{BufRead, Seek, Write};

use png::{BlendOp, DisposeOp};

use crate::animation::{AnimationDecoder, Delay, Frame, Frames};
use crate::buffer::{ImageBuffer, Pixel, Rgba, RgbaImage};
use crate::codecs::ImageEncoder;
use crate::dynamic::DynamicImage;
use crate::reader::{ImageDecoder, Limits};
use crate::{ColorType, ExtendedColorType, ImageError, ImageResult, LimitErrorKind};

pub struct PngDecoder<R: BufRead + Seek> {
    color_type: ColorType,
    reader: png::Reader<R>,
    limits: Limits,
}

fn from_png(err: png::DecodingError) -> ImageError {
    match err {
        png::DecodingError::IoError(e) => ImageError::IoError(e),
        e @ png::DecodingError::Format(_) => ImageError::Decoding(e.to_string()),
        e @ png::DecodingError::Parameter(_) => ImageError::Parameter(e.to_string()),
        png::DecodingError::LimitsExceeded => ImageError::limit(LimitErrorKind::InsufficientMemory),
    }
}

fn unsupported(what: impl std::fmt::Debug) -> ImageError {
    ImageError::Unsupported(format!(
        "The decoder for Png does not support the color type `{what:?}`"
    ))
}

impl<R: BufRead + Seek> PngDecoder<R> {
    pub fn new(r: R) -> ImageResult<PngDecoder<R>> {
        Self::with_limits(r, Limits::no_limits())
    }

    pub fn with_limits(r: R, limits: Limits) -> ImageResult<PngDecoder<R>> {
        let bytes = usize::try_from(limits.max_alloc.unwrap_or(u64::MAX)).unwrap_or(usize::MAX);
        let mut decoder = png::Decoder::new_with_limits(r, png::Limits { bytes });
        decoder.set_ignore_text_chunk(false);
        let info = decoder.read_header_info().map_err(from_png)?;
        limits.check_dimensions(info.width, info.height)?;
        decoder.set_transformations(png::Transformations::EXPAND);
        let reader = decoder.read_info().map_err(from_png)?;
        let color_type = match reader.output_color_type() {
            (png::ColorType::Grayscale, png::BitDepth::Eight) => ColorType::L8,
            (png::ColorType::Grayscale, png::BitDepth::Sixteen) => ColorType::L16,
            (png::ColorType::GrayscaleAlpha, png::BitDepth::Eight) => ColorType::La8,
            (png::ColorType::GrayscaleAlpha, png::BitDepth::Sixteen) => ColorType::La16,
            (png::ColorType::Rgb, png::BitDepth::Eight) => ColorType::Rgb8,
            (png::ColorType::Rgb, png::BitDepth::Sixteen) => ColorType::Rgb16,
            (png::ColorType::Rgba, png::BitDepth::Eight) => ColorType::Rgba8,
            (png::ColorType::Rgba, png::BitDepth::Sixteen) => ColorType::Rgba16,
            other => return Err(unsupported(other)),
        };
        Ok(PngDecoder {
            color_type,
            reader,
            limits,
        })
    }

    pub fn apng(self) -> ImageResult<ApngDecoder<R>> {
        Ok(ApngDecoder::new(self))
    }

    pub fn is_apng(&self) -> ImageResult<bool> {
        Ok(self.reader.info().animation_control.is_some())
    }
}

impl<R: BufRead + Seek> ImageDecoder for PngDecoder<R> {
    fn dimensions(&self) -> (u32, u32) {
        self.reader.info().size()
    }

    fn color_type(&self) -> ColorType {
        self.color_type
    }

    fn icc_profile(&mut self) -> ImageResult<Option<Vec<u8>>> {
        Ok(self.reader.info().icc_profile.as_ref().map(|x| x.to_vec()))
    }

    fn exif_metadata(&mut self) -> ImageResult<Option<Vec<u8>>> {
        Ok(self
            .reader
            .info()
            .exif_metadata
            .as_ref()
            .map(|x| x.to_vec()))
    }

    fn read_image(mut self, buf: &mut [u8]) -> ImageResult<()> {
        assert_eq!(u64::try_from(buf.len()), Ok(self.total_bytes()));
        self.reader.next_frame(buf).map_err(from_png)?;
        if self.color_type.bytes_per_pixel() != self.color_type.channel_count() {
            for c in buf.as_chunks_mut::<2>().0 {
                *c = u16::from_be_bytes(*c).to_ne_bytes();
            }
        }
        Ok(())
    }

    fn set_limits(&mut self, limits: Limits) -> ImageResult<()> {
        let info = self.reader.info();
        limits.check_dimensions(info.width, info.height)?;
        self.limits = limits;
        Ok(())
    }
}

pub struct ApngDecoder<R: BufRead + Seek> {
    inner: PngDecoder<R>,
    current: Option<RgbaImage>,
    previous: Option<RgbaImage>,
    dispose: DisposeOp,
    dispose_region: Option<(u32, u32, u32, u32)>,
    remaining: u32,
    has_thumbnail: bool,
}

fn copy_from(into: &mut RgbaImage, from: &RgbaImage, x: u32, y: u32) -> ImageResult<()> {
    let fits = |at: u32, side: u32, of: u32| at.checked_add(side).is_some_and(|end| end <= of);
    if !fits(x, from.width(), into.width()) || !fits(y, from.height(), into.height()) {
        return Err(ImageError::Parameter(
            "Image dimensions are too large".into(),
        ));
    }
    for (i, k, p) in from.enumerate_pixels() {
        into.put_pixel(i + x, k + y, *p);
    }
    Ok(())
}

fn framed<P: Pixel>(w: u32, h: u32, buffer: Vec<u8>) -> ImageBuffer<P> {
    ImageBuffer::from_raw(w, h, buffer).expect("a frame holds its pixels")
}

fn region(image: &RgbaImage, (px, py, w, h): (u32, u32, u32, u32)) -> RgbaImage {
    RgbaImage::from_fn(w, h, |x, y| *image.get_pixel(px + x, py + y))
}

impl<R: BufRead + Seek> ApngDecoder<R> {
    fn new(inner: PngDecoder<R>) -> Self {
        let info = inner.reader.info();
        let remaining = info.animation_control().map_or(0, |actl| actl.num_frames);
        let has_thumbnail = info.frame_control.is_none();
        ApngDecoder {
            inner,
            current: None,
            previous: None,
            dispose: DisposeOp::Background,
            dispose_region: None,
            remaining,
            has_thumbnail,
        }
    }

    fn frame_size(&self) -> ImageResult<usize> {
        self.inner
            .reader
            .output_buffer_size()
            .ok_or(ImageError::limit(LimitErrorKind::InsufficientMemory))
    }

    fn mix_next_frame(&mut self) -> ImageResult<Option<&RgbaImage>> {
        let (width, height) = self.inner.dimensions();
        if self.previous.is_none() {
            self.inner
                .limits
                .reserve_buffer(width, height, ColorType::Rgba8)?;
            self.previous = Some(RgbaImage::new(width, height));
        }
        if self.current.is_none() {
            self.inner
                .limits
                .reserve_buffer(width, height, ColorType::Rgba8)?;
            self.current = Some(RgbaImage::new(width, height));
        }
        self.remaining = match self.remaining.checked_sub(1) {
            None => return Ok(None),
            Some(next) => next,
        };
        let remaining = self.remaining;
        self.remaining = 0;
        if self.has_thumbnail {
            let mut limits = self.inner.limits.clone();
            let size = self.frame_size()?;
            limits.reserve_usize(size)?;
            let mut buffer = vec![0; size];
            self.inner
                .reader
                .next_frame(&mut buffer)
                .map_err(from_png)?;
            self.has_thumbnail = false;
        }
        if self.inner.color_type.bytes_per_pixel() != self.inner.color_type.channel_count() {
            return Err(unsupported(self.inner.color_type));
        }
        let previous = self.previous.as_mut().expect("made above");
        let current = self.current.as_mut().expect("made above");
        match self.dispose {
            DisposeOp::None => previous.clone_from(current),
            DisposeOp::Background => {
                previous.clone_from(current);
                match self.dispose_region {
                    Some((px, py, w, h)) => {
                        for y in py..py + h {
                            for x in px..px + w {
                                current.put_pixel(x, y, Rgba([0, 0, 0, 0]));
                            }
                        }
                    }
                    None => current.pixels_mut().for_each(|p| *p = Rgba([0, 0, 0, 0])),
                }
            }
            DisposeOp::Previous => {
                let at = self
                    .dispose_region
                    .expect("The first frame must not set dispose=Previous");
                copy_from(current, &region(previous, at), at.0, at.1)?;
            }
        }
        let mut limits = self.inner.limits.clone();
        let size = self.frame_size()?;
        limits.reserve_usize(size)?;
        let mut buffer = vec![0; size];
        self.inner
            .reader
            .next_frame(&mut buffer)
            .map_err(from_png)?;
        let info = self.inner.reader.info();
        let (w, h, px, py, blend) = match info.frame_control() {
            None => (info.width, info.height, 0, 0, BlendOp::Source),
            Some(fc) => {
                self.dispose = fc.dispose_op;
                (fc.width, fc.height, fc.x_offset, fc.y_offset, fc.blend_op)
            }
        };
        self.dispose_region = Some((px, py, w, h));
        limits.reserve_buffer(w, h, ColorType::Rgba8)?;
        let source = match self.inner.color_type {
            ColorType::L8 => DynamicImage::ImageLuma8(framed(w, h, buffer)).into_rgba8(),
            ColorType::La8 => DynamicImage::ImageLumaA8(framed(w, h, buffer)).into_rgba8(),
            ColorType::Rgb8 => DynamicImage::ImageRgb8(framed(w, h, buffer)).into_rgba8(),
            _ => framed(w, h, buffer),
        };
        let current = self.current.as_mut().expect("made above");
        match blend {
            BlendOp::Source => copy_from(current, &source, px, py)?,
            BlendOp::Over => {
                for (x, y, p) in source.enumerate_pixels() {
                    current.get_pixel_mut(x + px, y + py).blend(p);
                }
            }
        }
        self.remaining = remaining;
        Ok(Some(self.current.as_ref().expect("made above")))
    }
}

impl<'a, R: BufRead + Seek + 'a> AnimationDecoder<'a> for ApngDecoder<R> {
    fn into_frames(self) -> Frames<'a> {
        struct FrameIterator<R: BufRead + Seek>(ApngDecoder<R>);

        impl<R: BufRead + Seek> Iterator for FrameIterator<R> {
            type Item = ImageResult<Frame>;

            fn next(&mut self) -> Option<Self::Item> {
                let image = match self.0.mix_next_frame() {
                    Ok(Some(image)) => image.clone(),
                    Ok(None) => return None,
                    Err(err) => return Some(Err(err)),
                };
                let fc = self
                    .0
                    .inner
                    .reader
                    .info()
                    .frame_control()
                    .expect("an APNG frame has its control");
                let denom = match fc.delay_den {
                    0 => 100,
                    d => u32::from(d),
                };
                let delay = Delay::from_ratio(u32::from(fc.delay_num) * 1_000, denom);
                Some(Ok(Frame::from_parts(image, 0, 0, delay)))
            }
        }

        Frames::new(Box::new(FrameIterator(self)))
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Default)]
#[non_exhaustive]
pub enum CompressionType {
    Default,
    #[default]
    Fast,
    Best,
    Uncompressed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Default)]
#[non_exhaustive]
pub enum FilterType {
    NoFilter,
    Sub,
    Up,
    Avg,
    Paeth,
    #[default]
    Adaptive,
}

pub struct PngEncoder<W: Write> {
    w: W,
    compression: CompressionType,
    filter: FilterType,
}

impl<W: Write> PngEncoder<W> {
    pub fn new(w: W) -> PngEncoder<W> {
        PngEncoder {
            w,
            compression: CompressionType::default(),
            filter: FilterType::default(),
        }
    }

    pub fn new_with_quality(
        w: W,
        compression: CompressionType,
        filter: FilterType,
    ) -> PngEncoder<W> {
        PngEncoder {
            w,
            compression,
            filter,
        }
    }

    fn encode_inner(
        self,
        data: &[u8],
        width: u32,
        height: u32,
        color: ExtendedColorType,
    ) -> ImageResult<()> {
        let (ct, bits) = match color {
            ExtendedColorType::L8 => (png::ColorType::Grayscale, png::BitDepth::Eight),
            ExtendedColorType::L16 => (png::ColorType::Grayscale, png::BitDepth::Sixteen),
            ExtendedColorType::La8 => (png::ColorType::GrayscaleAlpha, png::BitDepth::Eight),
            ExtendedColorType::La16 => (png::ColorType::GrayscaleAlpha, png::BitDepth::Sixteen),
            ExtendedColorType::Rgb8 => (png::ColorType::Rgb, png::BitDepth::Eight),
            ExtendedColorType::Rgb16 => (png::ColorType::Rgb, png::BitDepth::Sixteen),
            ExtendedColorType::Rgba8 => (png::ColorType::Rgba, png::BitDepth::Eight),
            ExtendedColorType::Rgba16 => (png::ColorType::Rgba, png::BitDepth::Sixteen),
        };
        let compression = match self.compression {
            CompressionType::Default => png::Compression::Balanced,
            CompressionType::Best => png::Compression::High,
            CompressionType::Fast => png::Compression::Fast,
            CompressionType::Uncompressed => png::Compression::NoCompression,
        };
        let filter = match self.filter {
            FilterType::NoFilter => png::Filter::NoFilter,
            FilterType::Sub => png::Filter::Sub,
            FilterType::Up => png::Filter::Up,
            FilterType::Avg => png::Filter::Avg,
            FilterType::Paeth => png::Filter::Paeth,
            FilterType::Adaptive => png::Filter::Adaptive,
        };
        let info = png::Info::with_size(width, height);
        let io = |e: png::EncodingError| ImageError::IoError(e.into());
        let mut encoder = png::Encoder::with_info(self.w, info).map_err(io)?;
        encoder.set_color(ct);
        encoder.set_depth(bits);
        encoder.set_compression(compression);
        encoder.set_filter(filter);
        let mut writer = encoder.write_header().map_err(io)?;
        writer.write_image_data(data).map_err(io)
    }
}

impl<W: Write> ImageEncoder for PngEncoder<W> {
    #[track_caller]
    fn write_image(
        self,
        buf: &[u8],
        width: u32,
        height: u32,
        color_type: ExtendedColorType,
    ) -> ImageResult<()> {
        let expected = color_type.buffer_size(width, height);
        assert_eq!(
            expected,
            buf.len() as u64,
            "Invalid buffer length: expected {expected} got {} for {width}x{height} image",
            buf.len(),
        );
        if color_type.color().bytes_per_pixel() == color_type.color().channel_count() {
            return self.encode_inner(buf, width, height, color_type);
        }
        let swapped: Cow<'_, [u8]> = if cfg!(target_endian = "little") {
            Cow::Owned(
                buf.as_chunks::<2>()
                    .0
                    .iter()
                    .flat_map(|le| [le[1], le[0]])
                    .collect(),
            )
        } else {
            Cow::Borrowed(buf)
        };
        self.encode_inner(&swapped, width, height, color_type)
    }
}
