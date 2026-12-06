// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;

use deep_text::unicode::grapheme_starts;
use deep_text::Shaped;

use super::app::App;
use super::element::{
    Element, ElementId, GlobalElementId, InspectorElementId, IntoElement, SharedString,
};
use super::geometry::{point, px, Bounds, Pixels, Point, Size};
use super::layout::{AvailableSpace, LayoutId};
use super::style::{Style, TextStyle};
use super::window::{TextRun, Window};

pub struct StyledText {
    text: SharedString,
    layout: TextLayout,
}

impl StyledText {
    pub fn new(text: impl Into<SharedString>) -> Self {
        StyledText {
            text: text.into(),
            layout: TextLayout::default(),
        }
    }

    pub fn layout(&self) -> &TextLayout {
        &self.layout
    }
}

#[derive(Clone, Default)]
pub struct TextLayout(Rc<RefCell<Option<Laid>>>);

struct Laid {
    style: TextStyle,
    rem: Pixels,
    shaped: Option<Lines>,
    bounds: Option<Bounds<Pixels>>,
}

struct Lines {
    width: Option<Pixels>,
    shaped: Arc<Shaped>,
    starts: Vec<usize>,
}

impl Lines {
    fn byte(&self, grapheme: usize) -> usize {
        self.starts
            .get(grapheme)
            .copied()
            .unwrap_or(self.shaped.shown.len())
    }

    fn row_top(&self, baseline: f32) -> f32 {
        let height = self.shaped.line_height;
        (baseline / height).floor() * height
    }
}

impl TextLayout {
    fn shape(&self, text: &str, width: Option<Pixels>, window: &mut Window) -> Arc<Shaped> {
        let mut laid = self.0.borrow_mut();
        let laid = laid
            .as_mut()
            .expect("text is shaped after its layout is asked for");
        let shaped = window.text.shape(&TextRun {
            text,
            style: &laid.style,
            width,
            rem: laid.rem,
        });
        laid.shaped = Some(Lines {
            width,
            starts: grapheme_starts(&shaped.shown),
            shaped: shaped.clone(),
        });
        shaped
    }

    fn is_shaped_at(&self, width: Pixels) -> bool {
        let laid = self.0.borrow();
        let lines = laid.as_ref().and_then(|l| l.shaped.as_ref());
        lines.is_some_and(|l| l.width == Some(width))
    }

    pub fn index_for_position(&self, position: Point<Pixels>) -> Result<usize, usize> {
        let laid = self.0.borrow();
        let Some((lines, bounds)) = laid
            .as_ref()
            .and_then(|l| Some((l.shaped.as_ref()?, l.bounds?)))
        else {
            return Err(0);
        };
        let (x, y) = (
            (position.x - bounds.origin.x).0,
            (position.y - bounds.origin.y).0,
        );
        if y < 0. {
            return Err(0);
        }
        let row_top = lines.row_top(y);
        let mut row = lines
            .shaped
            .glyphs
            .iter()
            .filter(|g| lines.row_top(g.y) == row_top)
            .peekable();
        let Some(first) = row.peek() else {
            return Err(lines.shaped.shown.len());
        };
        if x < first.origin[0] {
            return Err(lines.byte(first.grapheme));
        }
        let mut last = first.grapheme;
        for glyph in row {
            if x < glyph.origin[0] + glyph.advance {
                return Ok(lines.byte(glyph.grapheme));
            }
            last = glyph.grapheme;
        }
        Err(lines.byte(last + 1))
    }

    pub fn position_for_index(&self, index: usize) -> Option<Point<Pixels>> {
        let laid = self.0.borrow();
        let laid = laid.as_ref()?;
        let (lines, bounds) = (laid.shaped.as_ref()?, laid.bounds?);
        if index > lines.shaped.shown.len() {
            return None;
        }
        let grapheme = lines.starts.partition_point(|&s| s < index);
        let glyphs = &lines.shaped.glyphs;
        let (x, baseline) = match glyphs.iter().find(|g| g.grapheme == grapheme) {
            Some(g) => (g.origin[0], g.y),
            None => match glyphs.iter().rev().find(|g| g.grapheme < grapheme) {
                Some(g) => (g.origin[0] + g.advance, g.y),
                None => return Some(bounds.origin),
            },
        };
        Some(point(
            bounds.origin.x + px(x),
            bounds.origin.y + px(lines.row_top(baseline)),
        ))
    }

    pub fn bounds(&self) -> Bounds<Pixels> {
        self.0
            .borrow()
            .as_ref()
            .and_then(|l| l.bounds)
            .unwrap_or_default()
    }

    pub fn line_height(&self) -> Pixels {
        self.0
            .borrow()
            .as_ref()
            .and_then(|l| l.shaped.as_ref())
            .map_or(px(0.), |l| px(l.shaped.line_height))
    }
}

impl Element for StyledText {
    type RequestLayoutState = ();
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
    ) -> (LayoutId, ()) {
        *self.layout.0.borrow_mut() = Some(Laid {
            style: window.text_style(),
            rem: window.rem_size(),
            shaped: None,
            bounds: None,
        });
        let (text, layout) = (self.text.clone(), self.layout.clone());
        let id =
            window.request_measured_layout(Style::default(), move |known, available, window, _| {
                let width = known.width.or(match available.width {
                    AvailableSpace::Definite(w) => Some(w),
                    _ => None,
                });
                let shaped = layout.shape(&text, width, window);
                Size {
                    width: known.width.unwrap_or(px(shaped.width.ceil())),
                    height: known.height.unwrap_or(px(shaped.height.ceil())),
                }
            });
        (id, ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        _: &mut App,
    ) {
        if !self.layout.is_shaped_at(bounds.size.width) {
            self.layout
                .shape(&self.text, Some(bounds.size.width), window);
        }
        if let Some(laid) = self.layout.0.borrow_mut().as_mut() {
            laid.bounds = Some(bounds);
        }
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        _: &mut App,
    ) {
        let drawn = self.layout.0.borrow().as_ref().and_then(|l| {
            let lines = l.shaped.as_ref()?;
            Some((lines.shaped.clone(), l.style.color()))
        });
        let Some((shaped, color)) = drawn else {
            return;
        };
        window.paint_text(&shaped, bounds.origin, color);
    }
}

impl IntoElement for StyledText {
    type Element = Self;
    fn into_element(self) -> Self {
        self
    }
}
