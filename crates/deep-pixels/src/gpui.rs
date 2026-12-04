use crate::{ImageError, ImageResult, RgbImage, RgbaImage};

pub type GpuiImage = image::RgbaImage;
pub type GpuiFrame = image::Frame;

pub fn frame(picture: RgbaImage) -> GpuiFrame {
    image::Frame::new(into_gpui(picture))
}

pub fn into_gpui(picture: RgbaImage) -> GpuiImage {
    let (w, h) = picture.dimensions();
    image::RgbaImage::from_raw(w, h, picture.into_raw()).expect("a picture holds its pixels")
}

pub fn from_gpui(picture: GpuiImage) -> RgbaImage {
    let (w, h) = picture.dimensions();
    RgbaImage::from_raw(w, h, picture.into_raw()).expect("a picture holds its pixels")
}

pub fn jpeg(picture: &RgbImage, quality: u8) -> ImageResult<Vec<u8>> {
    let (w, h) = picture.dimensions();
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality)
        .encode(picture.samples(), w, h, image::ExtendedColorType::Rgb8)
        .map_err(|e| ImageError::Encoding(e.to_string()))?;
    Ok(out)
}
