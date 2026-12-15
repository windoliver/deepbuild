use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, point, px, rgb, size, AnyView, App, Context, Dispatcher, Entity, Hsla, Offscreen,
    Style, Window, WindowBounds, WindowHandle, WindowOptions,
};

const WIDTH: u32 = 120;
const ROW: f32 = 20.;
const ROWS: usize = 6;

struct Row {
    index: usize,
}

impl Render for Row {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .id(("row", self.index))
            .w_full()
            .h(px(ROW))
            .hover(|s| s.bg(rgb(0x2050D0)))
            .child(format!("Row {}", self.index))
    }
}

struct List {
    rows: Vec<Entity<Row>>,
}

impl Render for List {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex()
            .flex_col()
            .size_full()
            .bg(rgb(0xF2F2F0))
            .child(
                div()
                    .absolute()
                    .top(px(2.))
                    .left(px(80.))
                    .size(px(30.))
                    .bg(rgb(0xD02020)),
            )
            .children(
                self.rows.iter().map(|row| {
                    AnyView::from(row.clone()).cached(Style::default().w_full().h(px(ROW)))
                }),
            )
    }
}

fn white() -> Hsla {
    rgb(0xFFFFFF).into()
}

fn list_window(cx: &mut App) -> WindowHandle<List> {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(WIDTH as f32), px(ROW * ROWS as f32)),
        ))),
        ..WindowOptions::default()
    };
    cx.open_window(options, |_, cx| {
        let rows = (0..ROWS).map(|index| cx.new(|_| Row { index })).collect();
        cx.new(|_| List { rows })
    })
    .expect("a window")
}

fn pixel(image: &[u8], x: u32, y: u32) -> [u8; 4] {
    let at = ((y * WIDTH + x) * 4) as usize;
    [image[at], image[at + 1], image[at + 2], image[at + 3]]
}

fn height() -> u32 {
    (ROW * ROWS as f32) as u32
}

fn full_render(cx: &mut App, handle: WindowHandle<List>) -> Vec<u8> {
    let mut gpu = Offscreen::new([WIDTH, height()]).expect("a GPU adapter");
    cx.update_window(handle.window_id(), |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, white())
    });
    gpu.read()
}

#[test]
fn a_drawn_frame_puts_each_box_color_inside_its_bounds_and_glyph_ink_on_its_text() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = list_window(cx);
    cx.draw_window(handle.window_id()).expect("the first frame");
    let image = full_render(cx, handle);

    assert_eq!(
        pixel(&image, 95, 17),
        [0xD0, 0x20, 0x20, 0xFF],
        "inside the red box"
    );
    assert_eq!(
        pixel(&image, 60, 17),
        [0xF2, 0xF2, 0xF0, 0xFF],
        "the list background beside it"
    );
    assert_eq!(
        pixel(&image, 95, 40),
        [0xF2, 0xF2, 0xF0, 0xFF],
        "below the red box"
    );

    let ink = (0..ROW as u32)
        .flat_map(|y| (0..40).map(move |x| (x, y)))
        .filter(|&(x, y)| pixel(&image, x, y)[0] < 0x90)
        .count();
    assert!(ink > 20, "row 0's label left {ink} dark pixels");
}

#[test]
fn repainting_only_the_damaged_rects_over_the_last_frame_matches_a_full_repaint() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = list_window(cx);
    let id = handle.window_id();
    cx.draw_window(id).expect("the first frame");
    let mut gpu = Offscreen::new([WIDTH, height()]).expect("a GPU adapter");
    cx.update_window(id, |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, white())
    });

    cx.update_window(id, |window, cx| {
        window.simulate_mouse_move(point(px(20.), px(ROW * 3. + 5.)), cx)
    });
    let frame = cx.draw_window(id).expect("the hover draws a frame");
    assert!(!frame.damage.is_empty());
    cx.update_window(id, |window, _| {
        gpu.render_damage(
            window.scene(),
            &frame.damage,
            1.,
            &window.text.atlas,
            white(),
        )
    });
    let patched = gpu.read();

    assert_eq!(
        pixel(&patched, 60, (ROW * 3.) as u32 + 2),
        [0x20, 0x50, 0xD0, 0xFF],
        "the hovered row shows its hover color"
    );
    let full = full_render(cx, handle);
    let differing = full
        .chunks(4)
        .zip(patched.chunks(4))
        .filter(|(a, b)| a != b)
        .count();
    assert_eq!(
        differing, 0,
        "{differing} pixels differ from a full repaint"
    );
}
