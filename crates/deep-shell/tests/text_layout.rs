use std::cell::RefCell;
use std::rc::Rc;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, point, px, size, App, Context, Dispatcher, Pixels, Point, StyledText, TextLayout,
    Window, WindowBounds, WindowOptions,
};

struct Paragraph {
    text: &'static str,
    width: f32,
    kept: Rc<RefCell<Option<TextLayout>>>,
}

impl Render for Paragraph {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let text = StyledText::new(self.text);
        *self.kept.borrow_mut() = Some(text.layout().clone());
        div().block().w(px(self.width)).child(text)
    }
}

fn laid_out(text: &'static str, width: f32) -> TextLayout {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let kept = Rc::new(RefCell::new(None));
    let shared = kept.clone();
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(400.), px(300.)),
        ))),
        ..WindowOptions::default()
    };
    let handle = cx
        .open_window(options, |_, cx| {
            cx.new(|_| Paragraph {
                text,
                width,
                kept: shared,
            })
        })
        .expect("a window");
    cx.draw_window(handle.window_id());
    kept.take().expect("the paragraph rendered")
}

fn positions(layout: &TextLayout, text: &str) -> Vec<(usize, Point<Pixels>)> {
    text.char_indices()
        .map(|(i, _)| (i, layout.position_for_index(i).expect("a laid-out index")))
        .collect()
}

fn inside(at: Point<Pixels>, layout: &TextLayout) -> Point<Pixels> {
    point(at.x + px(0.5), at.y + layout.line_height() / 2.)
}

#[test]
fn each_index_of_one_line_maps_to_a_position_that_maps_back_to_it() {
    let text = "alpha beta";
    let layout = laid_out(text, 300.);
    let at = positions(&layout, text);
    assert!(at.iter().all(|(_, p)| p.y == at[0].1.y), "{at:?}");
    assert!(at.windows(2).all(|w| w[0].1.x < w[1].1.x), "{at:?}");
    for (index, position) in at {
        assert_eq!(
            layout.index_for_position(inside(position, &layout)),
            Ok(index),
            "index {index} at {position:?}"
        );
    }
}

#[test]
fn a_wrapped_second_line_maps_its_indices_below_the_first_and_back() {
    let text = "alpha beta gamma delta";
    let layout = laid_out(text, 60.);
    let at = positions(&layout, text);
    let top = layout.bounds().top();
    let second = at
        .iter()
        .find(|(_, p)| p.y > top)
        .expect("the text wrapped onto a second line");
    assert_eq!(second.1.y, top + layout.line_height(), "{at:?}");
    assert_eq!(second.1.x, layout.bounds().left(), "{at:?}");
    for (index, position) in at {
        assert_eq!(
            layout.index_for_position(inside(position, &layout)),
            Ok(index),
            "index {index} at {position:?}"
        );
    }
}
