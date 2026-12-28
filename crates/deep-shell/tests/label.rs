use std::cell::RefCell;
use std::rc::Rc;

use deep_shell::ui::label::{self, Label, Painted};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, canvas, div, point, px, rgb, size, App, Context, Dispatcher, Hsla, Offscreen, Paint,
    Pixels, Point, Window, WindowBounds, WindowId, WindowOptions,
};

const W: u32 = 240;
const H: u32 = 160;

type Shown = Rc<RefCell<Vec<(Label, Point<Pixels>)>>>;
type Kept = Rc<RefCell<Vec<Painted>>>;

struct Card {
    shown: Shown,
    kept: Kept,
}

impl Render for Card {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let (shown, kept) = (self.shown.clone(), self.kept.clone());
        div().size_full().bg(rgb(0xFFFFFF)).child(
            canvas(
                |_, _, _| (),
                move |_, (), window, _| {
                    let black: Hsla = rgb(0x000000).into();
                    *kept.borrow_mut() = shown
                        .borrow()
                        .iter()
                        .map(|(label, at)| label::paint_label(*at, label, black, window))
                        .collect();
                },
            )
            .size_full(),
        )
    }
}

struct Stage {
    app: Rc<RefCell<App>>,
    id: WindowId,
    gpu: Offscreen,
    shown: Shown,
    kept: Kept,
}

impl Stage {
    fn new() -> Stage {
        let app = App::start(Dispatcher::test());
        let shown: Shown = Rc::default();
        let kept: Kept = Rc::default();
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds(
                point(px(0.), px(0.)),
                size(px(W as f32), px(H as f32)),
            ))),
            ..WindowOptions::default()
        };
        let (s, k) = (shown.clone(), kept.clone());
        let id = app
            .borrow_mut()
            .open_window(options, move |_, cx| cx.new(|_| Card { shown: s, kept: k }))
            .expect("a window")
            .window_id();
        Stage {
            app,
            id,
            gpu: Offscreen::new([W, H]).expect("a GPU adapter"),
            shown,
            kept,
        }
    }

    fn frame(&mut self, labels: Vec<(Label, Point<Pixels>)>) -> (Vec<Painted>, Vec<u8>) {
        *self.shown.borrow_mut() = labels;
        let cx = &mut *self.app.borrow_mut();
        cx.update_window(self.id, |window, _| window.refresh());
        cx.draw_window(self.id);
        let gpu = &mut self.gpu;
        let id = self.id;
        cx.update_window(id, |window, _| {
            label::upload(&gpu.renderer, id);
            gpu.render(window.scene(), 1., &window.text.atlas, rgb(0xFFFFFF).into())
        });
        (self.kept.borrow().clone(), self.gpu.read())
    }

    fn scene_has(&self, kind: fn(&Paint) -> bool) -> bool {
        self.app
            .borrow_mut()
            .update_window(self.id, |window, _| {
                window.scene().iter().any(|p| kind(&p.paint))
            })
            .unwrap_or(false)
    }
}

fn dark(image: &[u8], x: u32, y: u32) -> bool {
    image[((y * W + x) * 4) as usize] < 0x80
}

fn ink(image: &[u8], x: std::ops::Range<u32>, y: std::ops::Range<u32>) -> usize {
    y.flat_map(|y| x.clone().map(move |x| (x, y)))
        .filter(|&(x, y)| dark(image, x, y))
        .count()
}

fn sized(text: &str, size: f32) -> Label {
    Label {
        size,
        ..Label::new(text)
    }
}

#[test]
fn a_painted_label_inks_only_its_measured_box_and_a_warm_repaint_rasterizes_and_uploads_nothing() {
    let mut stage = Stage::new();
    let hello = sized("Hello", 20.);
    let at = point(px(10.), px(10.));
    let (painted, image) = stage.frame(vec![(hello.clone(), at)]);
    let measured = label::measure(&hello);
    let (x1, y1) = (
        10 + f32::from(measured.width).ceil() as u32,
        10 + f32::from(measured.height).ceil() as u32,
    );
    assert!(painted[0].sprites >= 5, "{painted:?}");
    assert!(painted[0].rasterized > 0, "{painted:?}");
    assert_eq!(painted[0].uploaded, 1, "{painted:?}");
    assert_eq!(painted[0].upload_whole_pages, 1, "{painted:?}");
    let inside = ink(&image, 10..x1, 10..y1);
    assert!(
        inside > 40,
        "the label left {inside} dark pixels in its box"
    );
    let all = ink(&image, 0..W, 0..H);
    let near = ink(&image, 8..x1 + 2, 8..y1 + 2);
    assert_eq!(
        all, near,
        "every dark pixel lies within 2 px of the label's box"
    );

    let before = label::rasterized();
    let (warm, again) = stage.frame(vec![(hello, at)]);
    assert_eq!(label::rasterized(), before);
    assert_eq!(warm[0].rasterized, 0, "{warm:?}");
    assert_eq!(warm[0].uploaded, 0, "{warm:?}");
    assert_eq!(warm[0].upload_bytes, 0, "{warm:?}");
    assert_eq!(warm[0].sprites, painted[0].sprites);
    assert_eq!(
        ink(&again, 0..W, 0..H),
        all,
        "the warm frame draws the same ink"
    );
}

fn a_second_label_on_a_held_page() -> (Painted, usize) {
    let mut stage = Stage::new();
    let first = (sized("Hello", 20.), point(px(10.), px(10.)));
    stage.frame(vec![first.clone()]);
    let second = (sized("Quartz", 20.), point(px(10.), px(80.)));
    let (painted, image) = stage.frame(vec![first, second]);
    (painted[1].clone(), ink(&image, 10..120, 80..110))
}

#[test]
fn a_label_adding_glyphs_to_a_held_page_uploads_just_their_rects_and_draws() {
    let (second, inked) = a_second_label_on_a_held_page();
    assert!(!second.upload_rects.is_empty(), "{second:?}");
    assert_eq!(second.upload_whole_pages, 0, "{second:?}");
    assert_eq!(second.uploaded, 0, "{second:?}");
    let rect_bytes: u32 = second.upload_rects.iter().map(|(_, r)| r[2] * r[3]).sum();
    assert_eq!(second.upload_bytes, rect_bytes as usize);
    assert!(inked > 40, "the second label left {inked} dark pixels");
}

#[test]
fn the_planted_whole_page_upload_sends_a_held_page_whole_when_a_label_adds_to_it() {
    label::plant_whole_page_upload(true);
    let (second, inked) = a_second_label_on_a_held_page();
    label::plant_whole_page_upload(false);
    assert!(second.upload_rects.is_empty(), "{second:?}");
    assert_eq!(second.upload_whole_pages, 1, "{second:?}");
    assert!(inked > 40, "the second label left {inked} dark pixels");
}

#[test]
fn a_frame_counts_labels_of_one_text_font_size_and_weight_as_one_run() {
    label::begin_frame();
    label::shape(&sized("one", 13.));
    label::shape(&sized("one", 13.));
    label::shape(&sized("two", 13.));
    label::shape(&sized("one", 14.));
    assert_eq!(label::frame_runs(), 3);
    label::begin_frame();
    assert_eq!(label::frame_runs(), 0);
}

#[test]
fn a_glyph_above_64_device_px_or_while_zooming_draws_as_a_filled_outline_with_its_counter_open() {
    let mut stage = Stage::new();
    let (painted, image) = stage.frame(vec![(sized("o", 120.), point(px(20.), px(0.)))]);
    assert_eq!(painted[0].sprites, 0, "{painted:?}");
    assert!(stage.scene_has(|p| matches!(p, Paint::Path { .. })));
    assert!(!stage.scene_has(|p| matches!(p, Paint::Glyph { .. })));
    let dark_at: Vec<(u32, u32)> = (0..H)
        .flat_map(|y| (0..W).map(move |x| (x, y)))
        .filter(|&(x, y)| dark(&image, x, y))
        .collect();
    assert!(
        dark_at.len() > 400,
        "the o left {} dark pixels",
        dark_at.len()
    );
    let x = dark_at.iter().map(|p| p.0);
    let y = dark_at.iter().map(|p| p.1);
    let (cx, cy) = (
        (x.clone().min().unwrap() + x.max().unwrap()) / 2,
        (y.clone().min().unwrap() + y.max().unwrap()) / 2,
    );
    assert!(
        !dark(&image, cx, cy),
        "the o's counter at ({cx}, {cy}) is filled"
    );

    label::zooming(true);
    let (small, _) = stage.frame(vec![(sized("o", 13.), point(px(20.), px(0.)))]);
    label::zooming(false);
    assert_eq!(small[0].sprites, 0, "{small:?}");
    assert!(stage.scene_has(|p| matches!(p, Paint::Path { .. })));
}
