use super::app::App;
use super::element::{
    AnyElement, Element, ElementId, GlobalElementId, InspectorElementId, IntoElement,
};
use super::geometry::{Bounds, Pixels};
use super::layout::LayoutId;
use super::window::Window;
use crate::bands::Band;

pub fn banded(band: Band, child: impl IntoElement) -> Banded {
    Banded {
        band,
        child: child.into_any_element(),
    }
}

pub struct Banded {
    band: Band,
    child: AnyElement,
}

impl Element for Banded {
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
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (self.child.request_layout(window, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let child = &mut self.child;
        window.with_band(self.band, |window| child.prepaint(window, cx));
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let child = &mut self.child;
        window.with_band(self.band, |window| child.paint(window, cx));
    }
}
