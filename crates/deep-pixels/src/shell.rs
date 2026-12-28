use deep_shell::ui::{ImageFrame, Screenshot};

use crate::RgbaImage;

pub fn picture(shot: Screenshot) -> RgbaImage {
    let (w, h) = shot.dimensions();
    RgbaImage::from_raw(w, h, shot.into_raw()).expect("a capture holds its pixels")
}

pub fn frame(picture: RgbaImage) -> ImageFrame {
    let (w, h) = picture.dimensions();
    ImageFrame::new(w, h, picture.into_raw())
}
