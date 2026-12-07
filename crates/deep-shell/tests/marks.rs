use std::rc::Rc;

use deep_canvas_marks::path::Polyline;
use deep_shell::ui::marks::{self, Strip};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, canvas, div, point, px, rgb, size, App, Context, Dispatcher, Hsla, Offscreen,
    PathBuilder, Window, WindowBounds, WindowOptions,
};

const W: u32 = 100;
const H: u32 = 40;
const RED: [u8; 4] = [0xD0, 0x20, 0x20, 0xFF];
const WHITE: [u8; 4] = [0xFF, 0xFF, 0xFF, 0xFF];

type Painter = Rc<dyn Fn(&mut Window)>;

struct Card(Painter);

impl Render for Card {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let paint = self.0.clone();
        div()
            .size_full()
            .bg(rgb(0xFFFFFF))
            .child(canvas(|_, _, _| (), move |_, (), window, _| paint(window)).size_full())
    }
}

fn rendered(paint: impl Fn(&mut Window) + 'static) -> Vec<u8> {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(W as f32), px(H as f32)),
        ))),
        ..WindowOptions::default()
    };
    let painter: Painter = Rc::new(paint);
    let id = cx
        .open_window(options, move |_, cx| cx.new(|_| Card(painter)))
        .expect("a window")
        .window_id();
    cx.draw_window(id).expect("the first frame");
    let mut gpu = Offscreen::new([W, H]).expect("a GPU adapter");
    cx.update_window(id, |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, rgb(0xFFFFFF).into())
    });
    gpu.read()
}

fn pixel(image: &[u8], x: u32, y: u32) -> [u8; 4] {
    let at = ((y * W + x) * 4) as usize;
    [image[at], image[at + 1], image[at + 2], image[at + 3]]
}

fn red() -> Hsla {
    rgb(0xD02020).into()
}

#[test]
fn a_painted_stroke_mesh_fills_its_band_moved_by_the_offset_and_nothing_beyond() {
    let mesh = marks::stroke(vec![[10., 10.], [80., 10.]], 6.);
    let image = rendered(move |window| marks::paint(&mesh, [0., 10.], red(), window));
    for y in 17..23 {
        assert_eq!(pixel(&image, 50, y), RED, "row {y} lies inside the band");
    }
    for (x, y) in [(50, 15), (50, 24), (5, 20), (85, 20)] {
        assert_eq!(
            pixel(&image, x, y),
            WHITE,
            "({x}, {y}) lies outside the band"
        );
    }
}

#[test]
fn a_mesh_path_holds_its_triangles_in_order_moved_by_the_offset() {
    let mesh = marks::stroke(vec![[0., 0.], [10., 0.], [10., 10.]], 2.);
    let path = marks::path(&mesh, [3., 4.]).expect("a stroke has triangles");
    let mut want = PathBuilder::fill();
    for [a, b, c] in mesh.triangles() {
        let at = |p: [f32; 2]| point(px(p[0] + 3.), px(p[1] + 4.));
        want.move_to(at(a));
        want.line_to(at(b));
        want.line_to(at(c));
        want.close();
    }
    assert_eq!(
        path,
        want.build().expect("the stroke's triangles enclose area")
    );
    assert!(marks::path(&marks::stroke(vec![[0., 0.], [0., 0.]], 2.), [0., 0.]).is_none());
}

#[test]
fn a_painted_strip_fills_inside_its_stroke_edge_and_leaves_its_fringe_clear() {
    let lines = [Polyline {
        points: vec![[10., 20.], [90., 20.]],
        closed: false,
    }];
    let strip: Strip = marks::strip(&lines, 6., 1.);
    let reach = strip
        .corners
        .iter()
        .map(|(p, _)| (p[1] - 20.).abs())
        .fold(0., f32::max);
    assert_eq!(reach, 3. + 1.25, "the fringe reaches 1.25 px past the edge");
    let image = rendered(move |window| marks::paint_strip(&strip, [0., 0.], red(), window));
    for y in 17..23 {
        assert_eq!(pixel(&image, 50, y), RED, "row {y} lies inside the stroke");
    }
    for y in [15, 16, 23, 24] {
        assert_eq!(
            pixel(&image, 50, y),
            WHITE,
            "row {y} lies in the fringe or beyond"
        );
    }
}
