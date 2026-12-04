use gpui_kit::{GpuiFrame, GpuiImage};

use crate::RgbaImage;

pub fn frame(picture: RgbaImage) -> GpuiFrame {
    let (w, h) = picture.dimensions();
    GpuiFrame::new(
        GpuiImage::from_raw(w, h, picture.into_raw()).expect("a picture holds its pixels"),
    )
}

pub fn from_gpui(picture: GpuiImage) -> RgbaImage {
    let (w, h) = picture.dimensions();
    RgbaImage::from_raw(w, h, picture.into_raw()).expect("a picture holds its pixels")
}
