use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, linear_color_stop, linear_gradient, point, px, rgb, size, App, Context,
    Dispatcher, Offscreen, Window, WindowBounds, WindowOptions,
};

const WIDTH: u32 = 100;
const HEIGHT: u32 = 20;

struct Band {
    angle: f32,
}

impl Render for Band {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().bg(linear_gradient(
            self.angle,
            linear_color_stop(rgb(0xFF0000), 0.),
            linear_color_stop(rgb(0x0000FF), 1.),
        ))
    }
}

fn drawn(angle: f32) -> Vec<u8> {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(WIDTH as f32), px(HEIGHT as f32)),
        ))),
        ..WindowOptions::default()
    };
    let handle = cx
        .open_window(options, |_, cx| cx.new(|_| Band { angle }))
        .expect("a window");
    cx.draw_window(handle.window_id()).expect("the first frame");
    let mut gpu = Offscreen::new([WIDTH, HEIGHT]).expect("a GPU adapter");
    cx.update_window(handle.window_id(), |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, rgb(0xFFFFFF).into())
    });
    gpu.read()
}

fn pixel(image: &[u8], x: u32, y: u32) -> [u8; 4] {
    let at = ((y * WIDTH + x) * 4) as usize;
    [image[at], image[at + 1], image[at + 2], image[at + 3]]
}

fn near(got: [u8; 4], want: [u8; 4]) -> bool {
    got.iter().zip(want).all(|(g, w)| g.abs_diff(w) <= 3)
}

#[test]
fn a_ninety_degree_linear_gradient_runs_from_its_first_stop_at_the_left_to_its_last_at_the_right() {
    let image = drawn(90.);
    let (left, middle, right) = (
        pixel(&image, 0, 10),
        pixel(&image, 50, 10),
        pixel(&image, 99, 10),
    );
    assert!(near(left, [0xFF, 0x00, 0x00, 0xFF]), "left edge {left:?}");
    assert!(
        near(right, [0x00, 0x00, 0xFF, 0xFF]),
        "right edge {right:?}"
    );
    assert!(near(middle, [0x80, 0x00, 0x80, 0xFF]), "middle {middle:?}");
    let (top, bottom) = (pixel(&image, 50, 0), pixel(&image, 50, 19));
    assert!(
        near(top, bottom),
        "a column is one color: {top:?} {bottom:?}"
    );
}
