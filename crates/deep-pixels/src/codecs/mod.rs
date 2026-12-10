pub mod jpeg;
pub mod png;

use crate::{ExtendedColorType, ImageResult};

pub trait ImageEncoder {
    fn write_image(
        self,
        buf: &[u8],
        width: u32,
        height: u32,
        color_type: ExtendedColorType,
    ) -> ImageResult<()>;
}
