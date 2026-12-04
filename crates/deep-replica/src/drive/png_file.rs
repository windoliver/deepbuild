use std::path::Path;

use deep_pixels::RgbaImage;

use super::{fail, sha256, Fail};

pub(super) fn write_png(path: &Path, image: &RgbaImage) -> Result<String, Fail> {
    use deep_pixels::ImageEncoder as _;
    let mut bytes = Vec::new();
    deep_pixels::codecs::png::PngEncoder::new(&mut bytes)
        .write_image(
            image.as_raw(),
            image.width(),
            image.height(),
            deep_pixels::ExtendedColorType::Rgba8,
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
