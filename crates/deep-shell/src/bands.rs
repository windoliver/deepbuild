use crate::layout::Rect;
use crate::shell::ViewId;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Band {
    Canvas,
    Panel,
    Overlay,
    Card,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Layer {
    band: Band,
    pub view: ViewId,
    pub rect: Rect,
    pub opaque: bool,
}

impl Layer {
    pub fn canvas(view: ViewId, rect: Rect) -> Layer {
        Layer::in_band(Band::Canvas, view, rect)
    }

    pub fn panel(view: ViewId, rect: Rect) -> Layer {
        Layer::in_band(Band::Panel, view, rect)
    }

    pub fn overlay(view: ViewId, rect: Rect) -> Layer {
        Layer::in_band(Band::Overlay, view, rect)
    }

    pub(crate) fn card(view: ViewId, rect: Rect) -> Layer {
        Layer::in_band(Band::Card, view, rect)
    }

    fn in_band(band: Band, view: ViewId, rect: Rect) -> Layer {
        Layer {
            band,
            view,
            rect,
            opaque: true,
        }
    }

    pub fn band(&self) -> Band {
        self.band
    }
}

pub fn paint_order(layers: &mut [Layer]) {
    layers.sort_by_key(|layer| layer.band);
}

pub fn topmost_at(layers: &[Layer], x: f32, y: f32) -> Option<ViewId> {
    layers
        .iter()
        .filter(|layer| layer.rect.contains(x, y))
        .max_by_key(|layer| layer.band)
        .map(|layer| layer.view)
}
