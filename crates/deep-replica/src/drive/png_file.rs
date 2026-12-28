use std::path::Path;

use image::RgbaImage;

use super::{fail, sha256, Fail};

pub(super) fn write_png(path: &Path, image: &RgbaImage) -> Result<String, Fail> {
    use image::ImageEncoder as _;
    let mut bytes = Vec::new();
    image::codecs::png::PngEncoder::new(&mut bytes)
        .write_image(
            image.as_raw(),
            image.width(),
            image.height(),
            image::ExtendedColorType::Rgba8,
        )
        .map_err(|e| fail("blocked", format!("PNG: {e}")))?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| fail("blocked", format!("{}: {e}", dir.display())))?;
    }
    std::fs::write(path, &bytes)
        .map_err(|e| fail("blocked", format!("{}: {e}", path.display())))?;
    Ok(sha256(&bytes))
}
