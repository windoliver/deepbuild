use std::borrow::Cow;
use std::io::{BufRead, Seek, Write};

use crate::codecs::ImageEncoder;
use crate::reader::{ImageDecoder, Limits};
use crate::{ColorType, ExtendedColorType, ImageError, ImageResult, LimitErrorKind};

pub struct PngDecoder<R: BufRead + Seek> {
    color_type: ColorType,
    reader: png::Reader<R>,
}

fn from_png(err: png::DecodingError) -> ImageError {
    match err {
        png::DecodingError::IoError(e) => ImageError::IoError(e),
        e @ png::DecodingError::Format(_) => ImageError::Decoding(e.to_string()),
        e @ png::DecodingError::Parameter(_) => ImageError::Parameter(e.to_string()),
        png::DecodingError::LimitsExceeded => {
            ImageError::Limits(LimitErrorKind::InsufficientMemory)
        }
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
        Ok(PngDecoder { color_type, reader })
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
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[non_exhaustive]
pub enum CompressionType {
    Fast,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Default)]
#[non_exhaustive]
pub enum FilterType {
    NoFilter,
    Sub,
    #[default]
    Adaptive,
}

pub struct PngEncoder<W: Write> {
    w: W,
    filter: FilterType,
}

impl<W: Write> PngEncoder<W> {
    pub fn new(w: W) -> PngEncoder<W> {
        PngEncoder {
            w,
            filter: FilterType::default(),
        }
    }

    pub fn new_with_quality(w: W, _: CompressionType, filter: FilterType) -> PngEncoder<W> {
        PngEncoder { w, filter }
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
        let filter = match self.filter {
            FilterType::NoFilter => png::Filter::NoFilter,
            FilterType::Sub => png::Filter::Sub,
            FilterType::Adaptive => png::Filter::Adaptive,
        };
        let info = png::Info::with_size(width, height);
        let io = |e: png::EncodingError| ImageError::IoError(e.into());
        let mut encoder = png::Encoder::with_info(self.w, info).map_err(io)?;
        encoder.set_color(ct);
        encoder.set_depth(bits);
        encoder.set_compression(png::Compression::Fast);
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
        if color_type.bytes_per_pixel() == color_type.channel_count() {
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
