use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::Path;

use crate::codecs::jpeg::JpegDecoder;
use crate::codecs::png::PngDecoder;
use crate::metadata::Orientation;
use crate::{ColorType, DynamicImage, ImageError, ImageFormat, ImageResult, LimitErrorKind};

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub struct Limits {
    pub max_image_width: Option<u32>,
    pub max_image_height: Option<u32>,
    pub max_alloc: Option<u64>,
}

impl Default for Limits {
    fn default() -> Limits {
        Limits {
            max_image_width: None,
            max_image_height: None,
            max_alloc: Some(512 * 1024 * 1024),
        }
    }
}

impl Limits {
    pub fn no_limits() -> Limits {
        Limits {
            max_image_width: None,
            max_image_height: None,
            max_alloc: None,
        }
    }

    pub fn check_dimensions(&self, width: u32, height: u32) -> ImageResult<()> {
        let over = |max: Option<u32>, v: u32| max.is_some_and(|max| v > max);
        if over(self.max_image_width, width) || over(self.max_image_height, height) {
            return Err(ImageError::limit(LimitErrorKind::DimensionError));
        }
        Ok(())
    }

    pub fn reserve(&mut self, amount: u64) -> ImageResult<()> {
        if let Some(max_alloc) = self.max_alloc.as_mut() {
            if *max_alloc < amount {
                return Err(ImageError::limit(LimitErrorKind::InsufficientMemory));
            }
            *max_alloc -= amount;
        }
        Ok(())
    }

    pub(crate) fn reserve_usize(&mut self, amount: usize) -> ImageResult<()> {
        match u64::try_from(amount) {
            Ok(n) => self.reserve(n),
            Err(_) if self.max_alloc.is_some() => {
                Err(ImageError::limit(LimitErrorKind::InsufficientMemory))
            }
            Err(_) => Ok(()),
        }
    }

    pub(crate) fn reserve_buffer(
        &mut self,
        width: u32,
        height: u32,
        color: ColorType,
    ) -> ImageResult<()> {
        self.reserve(u64::from(width) * u64::from(height) * u64::from(color.bytes_per_pixel()))
    }
}

pub trait ImageDecoder {
    fn dimensions(&self) -> (u32, u32);

    fn color_type(&self) -> ColorType;

    fn icc_profile(&mut self) -> ImageResult<Option<Vec<u8>>> {
        Ok(None)
    }

    fn exif_metadata(&mut self) -> ImageResult<Option<Vec<u8>>> {
        Ok(None)
    }

    fn orientation(&mut self) -> ImageResult<Orientation> {
        Ok(self
            .exif_metadata()?
            .and_then(|chunk| Orientation::from_exif_chunk(&chunk))
            .unwrap_or(Orientation::NoTransforms))
    }

    fn total_bytes(&self) -> u64 {
        let (w, h) = self.dimensions();
        (u64::from(w) * u64::from(h)).saturating_mul(u64::from(self.color_type().bytes_per_pixel()))
    }

    fn read_image(self, buf: &mut [u8]) -> ImageResult<()>
    where
        Self: Sized;

    fn set_limits(&mut self, limits: Limits) -> ImageResult<()> {
        let (w, h) = self.dimensions();
        limits.check_dimensions(w, h)
    }
}

pub enum AnyDecoder<R: BufRead + Seek> {
    Png(Box<PngDecoder<R>>),
    Jpeg(JpegDecoder<R>),
}

impl<R: BufRead + Seek> ImageDecoder for AnyDecoder<R> {
    fn dimensions(&self) -> (u32, u32) {
        match self {
            AnyDecoder::Png(d) => d.dimensions(),
            AnyDecoder::Jpeg(d) => d.dimensions(),
        }
    }

    fn color_type(&self) -> ColorType {
        match self {
            AnyDecoder::Png(d) => d.color_type(),
            AnyDecoder::Jpeg(d) => d.color_type(),
        }
    }

    fn icc_profile(&mut self) -> ImageResult<Option<Vec<u8>>> {
        match self {
            AnyDecoder::Png(d) => d.icc_profile(),
            AnyDecoder::Jpeg(d) => d.icc_profile(),
        }
    }

    fn exif_metadata(&mut self) -> ImageResult<Option<Vec<u8>>> {
        match self {
            AnyDecoder::Png(d) => d.exif_metadata(),
            AnyDecoder::Jpeg(d) => d.exif_metadata(),
        }
    }

    fn orientation(&mut self) -> ImageResult<Orientation> {
        match self {
            AnyDecoder::Png(d) => d.orientation(),
            AnyDecoder::Jpeg(d) => d.orientation(),
        }
    }

    fn read_image(self, buf: &mut [u8]) -> ImageResult<()> {
        match self {
            AnyDecoder::Png(d) => (*d).read_image(buf),
            AnyDecoder::Jpeg(d) => d.read_image(buf),
        }
    }

    fn set_limits(&mut self, limits: Limits) -> ImageResult<()> {
        match self {
            AnyDecoder::Png(d) => d.set_limits(limits),
            AnyDecoder::Jpeg(d) => d.set_limits(limits),
        }
    }
}

#[derive(Clone)]
enum Format {
    BuiltIn(ImageFormat),
    Extension(String),
}

pub struct ImageReader<R: BufRead + Seek> {
    inner: R,
    format: Option<Format>,
    limits: Limits,
}

impl<R: BufRead + Seek> ImageReader<R> {
    pub fn new(buffered_reader: R) -> Self {
        ImageReader {
            inner: buffered_reader,
            format: None,
            limits: Limits::default(),
        }
    }

    pub fn with_format(buffered_reader: R, format: ImageFormat) -> Self {
        ImageReader {
            inner: buffered_reader,
            format: Some(Format::BuiltIn(format)),
            limits: Limits::default(),
        }
    }

    pub fn format(&self) -> Option<ImageFormat> {
        match &self.format {
            Some(Format::BuiltIn(f)) => Some(*f),
            Some(Format::Extension(ext)) => ImageFormat::from_extension(ext),
            None => None,
        }
    }

    pub fn set_format(&mut self, format: ImageFormat) {
        self.format = Some(Format::BuiltIn(format));
    }

    pub fn limits(&mut self, limits: Limits) {
        self.limits = limits;
    }

    pub fn with_guessed_format(mut self) -> io::Result<Self> {
        let mut start = [0; 16];
        let cur = self.inner.stream_position()?;
        let len = io::copy(
            &mut self.inner.by_ref().take(16),
            &mut io::Cursor::new(&mut start[..]),
        )?;
        self.inner.seek(SeekFrom::Start(cur))?;
        if let Some(format) = ImageFormat::guessed(&start[..len as usize]) {
            self.format = Some(Format::BuiltIn(format));
        }
        Ok(self)
    }

    fn make_decoder(
        format: Option<Format>,
        reader: R,
        limits_for_png: Limits,
    ) -> ImageResult<AnyDecoder<R>> {
        let format = match format {
            None => {
                return Err(ImageError::Unsupported(
                    "The image format could not be determined".into(),
                ))
            }
            Some(Format::BuiltIn(f)) => f,
            Some(Format::Extension(ext)) => ImageFormat::from_extension(&ext).ok_or_else(|| {
                ImageError::Unsupported(format!(
                    "The file extension .{ext} was not recognized as an image format"
                ))
            })?,
        };
        Ok(match format {
            ImageFormat::Png => {
                AnyDecoder::Png(Box::new(PngDecoder::with_limits(reader, limits_for_png)?))
            }
            ImageFormat::Jpeg => AnyDecoder::Jpeg(JpegDecoder::new(reader)?),
        })
    }

    pub fn into_decoder(self) -> ImageResult<AnyDecoder<R>> {
        let mut decoder = Self::make_decoder(self.format, self.inner, self.limits.clone())?;
        decoder.set_limits(self.limits)?;
        Ok(decoder)
    }

    pub fn into_dimensions(self) -> ImageResult<(u32, u32)> {
        self.into_decoder().map(|d| d.dimensions())
    }

    pub fn decode(self) -> ImageResult<DynamicImage> {
        let mut limits = self.limits;
        let mut decoder = Self::make_decoder(self.format, self.inner, limits.clone())?;
        limits.reserve(decoder.total_bytes())?;
        decoder.set_limits(limits)?;
        DynamicImage::from_decoder(decoder)
    }
}

impl ImageReader<BufReader<File>> {
    pub fn open<P: AsRef<Path>>(path: P) -> io::Result<Self> {
        let path = path.as_ref();
        let format = path
            .extension()
            .filter(|ext| !ext.is_empty())
            .map(|ext| Format::Extension(ext.to_string_lossy().into_owned()));
        Ok(ImageReader {
            inner: BufReader::new(File::open(path)?),
            format,
            limits: Limits::default(),
        })
    }
}
