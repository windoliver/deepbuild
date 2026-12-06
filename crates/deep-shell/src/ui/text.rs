use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;

use deep_text::Shaped;

use super::app::App;
use super::element::{
    Element, ElementId, GlobalElementId, InspectorElementId, IntoElement, SharedString,
};
use super::geometry::{px, Bounds, Pixels, Size};
use super::layout::{AvailableSpace, LayoutId};
use super::style::{Style, TextStyle};
use super::window::{TextRun, Window};

pub struct Text {
    text: SharedString,
}

type Kept = Rc<RefCell<Option<(Option<Pixels>, Arc<Shaped>)>>>;

pub struct TextLayout {
    style: TextStyle,
    shaped: Kept,
}

impl Element for Text {
    type RequestLayoutState = TextLayout;
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        _: &mut App,
    ) -> (LayoutId, TextLayout) {
        let style = window.text_style();
        let rem = window.rem_size();
        let shaped: Kept = Rc::default();
        let (text, run_style, kept) = (self.text.clone(), style.clone(), shaped.clone());
        let layout =
            window.request_measured_layout(Style::default(), move |known, available, window, _| {
                let width = known.width.or(match available.width {
                    AvailableSpace::Definite(w) => Some(w),
                    _ => None,
                });
                let result = window.text.shape(&TextRun {
                    text: &text,
                    style: &run_style,
                    width,
                    rem,
                });
                let size = Size {
                    width: known.width.unwrap_or(px(result.width.ceil())),
                    height: known.height.unwrap_or(px(result.height.ceil())),
                };
                *kept.borrow_mut() = Some((width, result));
                size
            });
        (layout, TextLayout { style, shaped })
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut TextLayout,
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        layout: &mut TextLayout,
        _: &mut (),
        window: &mut Window,
        _: &mut App,
    ) {
        let rem = window.rem_size();
        let fits = layout
            .shaped
            .borrow()
            .as_ref()
            .filter(|(width, _)| *width == Some(bounds.size.width))
            .map(|(_, s)| s.clone());
        let shaped = fits.unwrap_or_else(|| {
            window.text.shape(&TextRun {
                text: &self.text,
                style: &layout.style,
                width: Some(bounds.size.width),
                rem,
            })
        });
        window.paint_text(&shaped, bounds.origin, layout.style.color());
    }
}

impl IntoElement for Text {
    type Element = Self;
    fn into_element(self) -> Self {
        self
    }
}

impl IntoElement for SharedString {
    type Element = Text;
    fn into_element(self) -> Text {
        Text { text: self }
    }
}

impl IntoElement for &'static str {
    type Element = Text;
    fn into_element(self) -> Text {
        Text { text: self.into() }
    }
}

impl IntoElement for String {
    type Element = Text;
    fn into_element(self) -> Text {
        Text { text: self.into() }
    }
}
