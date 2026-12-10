use std::io::{BufRead, Seek};
use std::marker::PhantomData;

use zune_core::bytestream::ZCursor;
use zune_core::colorspace::ColorSpace;
use zune_core::options::DecoderOptions;

use crate::metadata::Orientation;
use crate::reader::{ImageDecoder, Limits};
use crate::{ColorType, ImageError, ImageResult, LimitErrorKind};

pub struct JpegDecoder<R> {
    input: Vec<u8>,
    orig_color_space: ColorSpace,
    width: u16,
    height: u16,
    limits: Limits,
    orientation: Option<Orientation>,
    reader: PhantomData<R>,
}

fn from_jpeg(err: zune_jpeg::errors::DecodeErrors) -> ImageError {
    use zune_jpeg::errors::DecodeErrors::*;
    match err {
        Unsupported(desc) => ImageError::Unsupported(format!("{desc:?}")),
        LargeDimensions(_) => ImageError::limit(LimitErrorKind::DimensionError),
        err => ImageError::Decoding(err.to_string()),
    }
}

fn supported(orig: ColorSpace) -> ColorSpace {
    match orig {
        ColorSpace::RGB | ColorSpace::RGBA | ColorSpace::Luma | ColorSpace::LumaA => orig,
        _ => ColorSpace::RGB,
    }
}

fn header_options() -> DecoderOptions {
    DecoderOptions::default()
        .set_strict_mode(false)
        .set_max_width(usize::MAX)
        .set_max_height(usize::MAX)
}

impl<R: BufRead + Seek> JpegDecoder<R> {
    pub fn new(mut r: R) -> ImageResult<JpegDecoder<R>> {
        let mut input = Vec::new();
        r.read_to_end(&mut input)?;
        let mut decoder = zune_jpeg::JpegDecoder::new_with_options(
            ZCursor::new(input.as_slice()),
            header_options(),
        );
        decoder.decode_headers().map_err(from_jpeg)?;
        let (width, height) = decoder.dimensions().expect("headers were decoded");
        let width: u16 = width.try_into().expect("a JPEG side fits 16 bits");
        let height: u16 = height.try_into().expect("a JPEG side fits 16 bits");
        let orig_color_space = decoder.input_colorspace().expect("headers were decoded");
        Ok(JpegDecoder {
            input,
            orig_color_space,
            width,
            height,
            limits: Limits::no_limits(),
            orientation: None,
            reader: PhantomData,
        })
    }

    fn headers(&self) -> ImageResult<zune_jpeg::JpegDecoder<ZCursor<&[u8]>>> {
        let mut decoder = zune_jpeg::JpegDecoder::new_with_options(
            ZCursor::new(self.input.as_slice()),
            header_options(),
        );
        decoder.decode_headers().map_err(from_jpeg)?;
        Ok(decoder)
    }
}

impl<R: BufRead + Seek> ImageDecoder for JpegDecoder<R> {
    fn dimensions(&self) -> (u32, u32) {
        (u32::from(self.width), u32::from(self.height))
    }

    fn color_type(&self) -> ColorType {
        match supported(self.orig_color_space) {
            ColorSpace::RGBA => ColorType::Rgba8,
            ColorSpace::Luma => ColorType::L8,
            ColorSpace::LumaA => ColorType::La8,
            _ => ColorType::Rgb8,
        }
    }

    fn icc_profile(&mut self) -> ImageResult<Option<Vec<u8>>> {
        Ok(self.headers()?.icc_profile())
    }

    fn exif_metadata(&mut self) -> ImageResult<Option<Vec<u8>>> {
        let exif = self.headers()?.exif().cloned();
        self.orientation = Some(
            exif.as_ref()
                .and_then(|exif| Orientation::from_exif_chunk(exif))
                .unwrap_or(Orientation::NoTransforms),
        );
        Ok(exif)
    }

    fn orientation(&mut self) -> ImageResult<Orientation> {
        if self.orientation.is_none() {
            let _ = self.exif_metadata()?;
        }
        Ok(self.orientation.expect("set by exif_metadata"))
    }

    fn read_image(self, buf: &mut [u8]) -> ImageResult<()> {
        let advertised = self.total_bytes();
        let actual = buf.len() as u64;
        if actual != advertised {
            return Err(ImageError::Decoding(format!(
                "Length of the decoded data {actual} doesn't match the advertised dimensions of the image that imply length {advertised}"
            )));
        }
        let options = DecoderOptions::default()
            .jpeg_set_out_colorspace(supported(self.orig_color_space))
            .set_strict_mode(false)
            .set_max_width(
                self.limits
                    .max_image_width
                    .map_or(usize::MAX, |w| w as usize),
            )
            .set_max_height(
                self.limits
                    .max_image_height
                    .map_or(usize::MAX, |h| h as usize),
            );
        let mut decoder =
            zune_jpeg::JpegDecoder::new_with_options(ZCursor::new(self.input.as_slice()), options);
        decoder.decode_into(buf).map_err(from_jpeg)
    }

    fn set_limits(&mut self, limits: Limits) -> ImageResult<()> {
        let (width, height) = self.dimensions();
        limits.check_dimensions(width, height)?;
        self.limits = limits;
        Ok(())
    }
}
