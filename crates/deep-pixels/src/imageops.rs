use crate::buffer::{ImageBuffer, Pixel};
use crate::metadata::Orientation;

pub struct SubImage<'a, P> {
    image: &'a ImageBuffer<P>,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
}

impl<P: Pixel> SubImage<'_, P> {
    pub fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    pub fn to_image(&self) -> ImageBuffer<P> {
        ImageBuffer::from_fn(self.width, self.height, |x, y| {
            *self.image.get_pixel(self.x + x, self.y + y)
        })
    }
}

pub fn crop_imm<P: Pixel>(
    image: &ImageBuffer<P>,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
) -> SubImage<'_, P> {
    let (iwidth, iheight) = image.dimensions();
    let x = x.min(iwidth);
    let y = y.min(iheight);
    let height = height.min(iheight - y);
    let width = width.min(iwidth - x);
    SubImage {
        image,
        x,
        y,
        width,
        height,
    }
}

fn turned<P: Pixel>(image: &ImageBuffer<P>, o: Orientation) -> ImageBuffer<P> {
    image.oriented(o)
}

pub fn rotate90<P: Pixel>(image: &ImageBuffer<P>) -> ImageBuffer<P> {
    turned(image, Orientation::Rotate90)
}

pub fn rotate180<P: Pixel>(image: &ImageBuffer<P>) -> ImageBuffer<P> {
    turned(image, Orientation::Rotate180)
}

pub fn rotate270<P: Pixel>(image: &ImageBuffer<P>) -> ImageBuffer<P> {
    turned(image, Orientation::Rotate270)
}

pub fn flip_horizontal<P: Pixel>(image: &ImageBuffer<P>) -> ImageBuffer<P> {
    turned(image, Orientation::FlipHorizontal)
}

pub fn flip_vertical<P: Pixel>(image: &ImageBuffer<P>) -> ImageBuffer<P> {
    turned(image, Orientation::FlipVertical)
}

pub fn overlay<P: Pixel>(bottom: &mut ImageBuffer<P>, top: &ImageBuffer<P>, x: i64, y: i64) {
    let (bottom_width, bottom_height) = bottom.dimensions();
    let (top_width, top_height) = top.dimensions();
    if x > i64::from(bottom_width)
        || y > i64::from(bottom_height)
        || x.saturating_add(i64::from(top_width)) <= 0
        || y.saturating_add(i64::from(top_height)) <= 0
    {
        return;
    }
    let max_x = x
        .saturating_add(i64::from(top_width))
        .clamp(0, i64::from(bottom_width)) as u32;
    let max_y = y
        .saturating_add(i64::from(top_height))
        .clamp(0, i64::from(bottom_height)) as u32;
    let origin_bottom_x = x.clamp(0, i64::from(bottom_width)) as u32;
    let origin_bottom_y = y.clamp(0, i64::from(bottom_height)) as u32;
    let origin_top_x = x.saturating_mul(-1).clamp(0, i64::from(top_width)) as u32;
    let origin_top_y = y.saturating_mul(-1).clamp(0, i64::from(top_height)) as u32;
    for dy in 0..max_y - origin_bottom_y {
        for dx in 0..max_x - origin_bottom_x {
            let p = *top.get_pixel(origin_top_x + dx, origin_top_y + dy);
            bottom
                .get_pixel_mut(origin_bottom_x + dx, origin_bottom_y + dy)
                .blend(&p);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Rgba, RgbaImage};

    fn numbered(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_fn(w, h, |x, y| Rgba([x as u8, y as u8, 0, 255]))
    }

    #[test]
    fn a_quarter_turn_puts_the_top_left_pixel_at_the_top_right() {
        let turned = rotate90(&numbered(3, 2));
        assert_eq!(turned.dimensions(), (2, 3));
        assert_eq!(turned.get_pixel(1, 0).0, [0, 0, 0, 255]);
        assert_eq!(turned.get_pixel(0, 0).0, [0, 1, 0, 255]);
    }

    #[test]
    fn a_crop_past_the_edge_keeps_only_what_is_inside() {
        let cut = crop_imm(&numbered(4, 4), 3, 2, 5, 5).to_image();
        assert_eq!(cut.dimensions(), (1, 2));
        assert_eq!(cut.get_pixel(0, 1).0, [3, 3, 0, 255]);
    }

    #[test]
    fn a_half_clear_pixel_over_an_opaque_one_mixes_them() {
        let mut under = RgbaImage::from_pixel(2, 1, Rgba([0, 0, 255, 255]));
        overlay(
            &mut under,
            &RgbaImage::from_pixel(1, 1, Rgba([255, 0, 0, 128])),
            1,
            0,
        );
        assert_eq!(under.get_pixel(0, 0).0, [0, 0, 255, 255]);
        assert_eq!(under.get_pixel(1, 0).0, [128, 0, 127, 254]);
    }
}
