// The image crate 0.25.10's API as this workspace uses it (issue #4370), cut down to PNG and JPEG and
// ported onto png 0.18 and zune-jpeg 0.5 from upstream's src/ (https://github.com/image-rs/image),
// so every decode keeps image@0.25's pixels.
//
// Copyright (c) The image-rs Developers (https://github.com/image-rs/image).
// Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

use std::ffi::OsStr;
use std::fmt;
use std::io::{self, BufRead, Cursor, Seek};
use std::path::Path;

mod animation;
mod buffer;
pub mod codecs;
mod dynamic;
#[cfg(feature = "gpui")]
pub mod gpui;
#[cfg(feature = "shell")]
pub mod shell;
pub mod imageops;
pub mod metadata;
mod reader;

pub use animation::{AnimationDecoder, Delay, Frame, Frames};
pub use buffer::{
    GrayAlphaImage, GrayImage, ImageBuffer, Luma, LumaA, Pixel, Rgb, RgbImage, Rgba, RgbaImage,
};
pub use codecs::ImageEncoder;
pub use dynamic::{DynamicImage, Samples16};
pub use reader::{AnyDecoder, ImageDecoder, ImageReader, Limits};

pub type ImageResult<T> = Result<T, ImageError>;

#[derive(Debug)]
pub enum ImageError {
    Decoding(String),
    Encoding(String),
    Parameter(String),
    Limits(LimitError),
    Unsupported(String),
    IoError(io::Error),
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct LimitError {
    kind: LimitErrorKind,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum LimitErrorKind {
    DimensionError,
    InsufficientMemory,
}

impl LimitError {
    pub fn from_kind(kind: LimitErrorKind) -> Self {
        LimitError { kind }
    }

    pub fn kind(&self) -> LimitErrorKind {
        self.kind
    }
}

impl ImageError {
    pub(crate) fn limit(kind: LimitErrorKind) -> Self {
        ImageError::Limits(LimitError::from_kind(kind))
    }
}

impl fmt::Display for LimitError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.kind {
            LimitErrorKind::DimensionError => f.write_str("Image size exceeds limit"),
            LimitErrorKind::InsufficientMemory => f.write_str("Memory limit exceeded"),
        }
    }
}

impl fmt::Display for ImageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ImageError::Decoding(why) => write!(f, "Format error decoding: {why}"),
            ImageError::Encoding(why) => write!(f, "Format error encoding: {why}"),
            ImageError::Parameter(why) => write!(f, "{why}"),
            ImageError::Limits(e) => write!(f, "{e}"),
            ImageError::Unsupported(why) => write!(f, "{why}"),
            ImageError::IoError(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for ImageError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            ImageError::IoError(e) => Some(e),
            _ => None,
        }
    }
}

impl From<io::Error> for ImageError {
    fn from(e: io::Error) -> Self {
        ImageError::IoError(e)
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash)]
pub enum ImageFormat {
    Png,
    Jpeg,
}

impl ImageFormat {
    pub fn from_extension<S: AsRef<OsStr>>(ext: S) -> Option<Self> {
        match ext.as_ref().to_str()?.to_ascii_lowercase().as_str() {
            "jpg" | "jpeg" | "jfif" => Some(ImageFormat::Jpeg),
            "png" | "apng" => Some(ImageFormat::Png),
            _ => None,
        }
    }

    pub fn from_path<P: AsRef<Path>>(path: P) -> ImageResult<Self> {
        let path = path.as_ref();
        path.extension()
            .and_then(ImageFormat::from_extension)
            .ok_or_else(|| {
                ImageError::Unsupported(format!(
                    "The file extension of {} was not recognized as an image format",
                    path.display()
                ))
            })
    }

    pub(crate) fn guessed(start: &[u8]) -> Option<Self> {
        if start.starts_with(b"\x89PNG\r\n\x1a\n") {
            Some(ImageFormat::Png)
        } else if start.starts_with(&[0xff, 0xd8, 0xff]) {
            Some(ImageFormat::Jpeg)
        } else {
            None
        }
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash)]
pub enum ColorType {
    L8,
    La8,
    Rgb8,
    Rgba8,
    L16,
    La16,
    Rgb16,
    Rgba16,
}

impl ColorType {
    pub fn channel_count(self) -> u8 {
        match self {
            ColorType::L8 | ColorType::L16 => 1,
            ColorType::La8 | ColorType::La16 => 2,
            ColorType::Rgb8 | ColorType::Rgb16 => 3,
            ColorType::Rgba8 | ColorType::Rgba16 => 4,
        }
    }

    pub fn bytes_per_pixel(self) -> u8 {
        match self {
            ColorType::L8 | ColorType::La8 | ColorType::Rgb8 | ColorType::Rgba8 => {
                self.channel_count()
            }
            _ => self.channel_count() * 2,
        }
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash)]
pub enum ExtendedColorType {
    L8,
    La8,
    Rgb8,
    Rgba8,
    L16,
    La16,
    Rgb16,
    Rgba16,
}

impl ExtendedColorType {
    pub(crate) fn color(self) -> ColorType {
        match self {
            ExtendedColorType::L8 => ColorType::L8,
            ExtendedColorType::La8 => ColorType::La8,
            ExtendedColorType::Rgb8 => ColorType::Rgb8,
            ExtendedColorType::Rgba8 => ColorType::Rgba8,
            ExtendedColorType::L16 => ColorType::L16,
            ExtendedColorType::La16 => ColorType::La16,
            ExtendedColorType::Rgb16 => ColorType::Rgb16,
            ExtendedColorType::Rgba16 => ColorType::Rgba16,
        }
    }

    pub(crate) fn buffer_size(self, width: u32, height: u32) -> u64 {
        (u64::from(width) * u64::from(self.color().bytes_per_pixel()))
            .saturating_mul(u64::from(height))
    }
}

impl From<ColorType> for ExtendedColorType {
    fn from(c: ColorType) -> Self {
        match c {
            ColorType::L8 => ExtendedColorType::L8,
            ColorType::La8 => ExtendedColorType::La8,
            ColorType::Rgb8 => ExtendedColorType::Rgb8,
            ColorType::Rgba8 => ExtendedColorType::Rgba8,
            ColorType::L16 => ExtendedColorType::L16,
            ColorType::La16 => ExtendedColorType::La16,
            ColorType::Rgb16 => ExtendedColorType::Rgb16,
            ColorType::Rgba16 => ExtendedColorType::Rgba16,
        }
    }
}

pub fn open<P: AsRef<Path>>(path: P) -> ImageResult<DynamicImage> {
    ImageReader::open(path)?.decode()
}

pub fn load_from_memory(buffer: &[u8]) -> ImageResult<DynamicImage> {
    ImageReader::new(Cursor::new(buffer))
        .with_guessed_format()?
        .decode()
}

pub fn load_from_memory_with_format(
    buffer: &[u8],
    format: ImageFormat,
) -> ImageResult<DynamicImage> {
    load(Cursor::new(buffer), format)
}

pub fn load<R: BufRead + Seek>(r: R, format: ImageFormat) -> ImageResult<DynamicImage> {
    ImageReader::with_format(r, format).decode()
}
