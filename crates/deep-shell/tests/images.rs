use std::path::Path;
use std::rc::Rc;
use std::sync::Arc;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, img, point, px, radians, rgb, size, svg, AnyElement, App, Context, DevicePixels,
    Dispatcher, ImageCache, ImageCacheError, ImageFrame, Offscreen, Paint, RenderImage, Resource,
    Transformation, Window, WindowBounds, WindowOptions,
};

const SIDE: u32 = 40;
const LEFT_HALF: &[u8] =
    br#"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><rect x="0" y="0" width="20" height="40" fill="black"/></svg>"#;
const RED: [u8; 4] = [0xD0, 0x20, 0x20, 0xFF];
const WHITE: [u8; 4] = [0xFF, 0xFF, 0xFF, 0xFF];

struct Shows(Rc<dyn Fn() -> AnyElement>);

impl Render for Shows {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().bg(rgb(0xFFFFFF)).child((self.0)())
    }
}

fn drawn_window(
    cx: &mut App,
    scale: f32,
    element: impl Fn() -> AnyElement + 'static,
) -> deep_shell::ui::WindowId {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(SIDE as f32), px(SIDE as f32)),
        ))),
        ..WindowOptions::default()
    };
    let element: Rc<dyn Fn() -> AnyElement> = Rc::new(element);
    let handle = cx
        .open_window(options, move |window, cx| {
            window.set_scale_factor(scale);
            cx.new(|_| Shows(element))
        })
        .expect("a window");
    cx.draw_window(handle.window_id()).expect("the first frame");
    handle.window_id()
}

fn rendered(element: impl Fn() -> AnyElement + 'static) -> Vec<u8> {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = drawn_window(cx, 1., element);
    let mut gpu = Offscreen::new([SIDE, SIDE]).expect("a GPU adapter");
    cx.update_window(id, |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, rgb(0xFFFFFF).into())
    });
    gpu.read()
}

fn pixel(image: &[u8], x: u32, y: u32) -> [u8; 4] {
    let at = ((y * SIDE + x) * 4) as usize;
    [image[at], image[at + 1], image[at + 2], image[at + 3]]
}

fn left_half_icon() -> deep_shell::ui::Svg {
    svg()
        .data(LEFT_HALF)
        .size(px(SIDE as f32))
        .text_color(rgb(0xD02020))
}

fn picture() -> Arc<RenderImage> {
    let bgra = [0x20, 0x60, 0xD0, 0xFF].repeat(4);
    Arc::new(RenderImage::new([ImageFrame::new(2, 2, bgra)]))
}

#[test]
fn an_svg_painted_in_a_text_color_shows_that_color_inside_its_shape_and_nothing_outside() {
    let image = rendered(|| left_half_icon().into_any_element());

    assert_eq!(pixel(&image, 10, 20), RED, "inside the shape");
    assert_eq!(pixel(&image, 30, 20), WHITE, "outside the shape");
}

#[test]
fn a_quarter_turned_svg_moves_its_shape_from_the_left_half_to_the_top_half() {
    let image = rendered(|| {
        left_half_icon()
            .with_transformation(Transformation::rotate(radians(std::f32::consts::FRAC_PI_2)))
            .into_any_element()
    });

    assert_eq!(
        pixel(&image, 30, 10),
        RED,
        "top right, inside the turned shape"
    );
    assert_eq!(
        pixel(&image, 10, 30),
        WHITE,
        "bottom left, where the unturned shape was"
    );
}

#[test]
fn an_svg_rasterizes_at_the_window_scale_factor() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = drawn_window(cx, 2., || left_half_icon().into_any_element());

    let sizes = cx
        .update_window(id, |window, _| {
            window
                .scene()
                .iter()
                .filter_map(|p| match &p.paint {
                    Paint::Image { image, .. } => Some(image.size(0)),
                    _ => None,
                })
                .collect::<Vec<_>>()
        })
        .expect("the window");
    assert_eq!(sizes, [size(DevicePixels(80), DevicePixels(80))]);
}

#[test]
fn an_img_of_a_bgra_render_image_shows_its_red_green_and_blue_in_readback() {
    let image = rendered(|| img(picture()).size(px(SIDE as f32)).into_any_element());

    assert_eq!(pixel(&image, 20, 20), [0xD0, 0x60, 0x20, 0xFF]);
}

struct OnePicture;

impl ImageCache for OnePicture {
    fn load(
        &mut self,
        resource: &Resource,
        _: &mut Window,
        _: &mut App,
    ) -> Option<Result<Arc<RenderImage>, ImageCacheError>> {
        match resource {
            Resource::Path(path) if path.as_ref() == Path::new("one.png") => Some(Ok(picture())),
            _ => Some(Err(ImageCacheError::Asset("only one.png".into()))),
        }
    }
}

#[test]
fn an_img_of_a_path_shows_the_picture_its_image_cache_loads_for_that_path() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let cache = cx.new(|_| OnePicture);
    let id = drawn_window(cx, 1., move || {
        div()
            .size_full()
            .flex()
            .child(
                img(Path::new("one.png").to_path_buf())
                    .image_cache(&cache)
                    .size(px(20.)),
            )
            .child(
                img(Path::new("two.png").to_path_buf())
                    .image_cache(&cache)
                    .size(px(20.)),
            )
            .into_any_element()
    });
    let mut gpu = Offscreen::new([SIDE, SIDE]).expect("a GPU adapter");
    cx.update_window(id, |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, rgb(0xFFFFFF).into())
    });
    let image = gpu.read();

    assert_eq!(pixel(&image, 10, 10), [0xD0, 0x60, 0x20, 0xFF], "one.png");
    assert_eq!(
        pixel(&image, 30, 10),
        WHITE,
        "two.png, which the cache refuses"
    );
}
