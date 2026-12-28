// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use crate::bands::Band;

use super::super::chrome_layers::{
    multiplies_per_element, next_capture, BackdropScale, Chrome, ChromeEffect, ChromeLayer,
    ChromeRefusal,
};
use super::super::element::SharedString;
use super::super::geometry::{Bounds, Corners, Pixels};
use super::super::scene::{Paint, Primitive};
use super::Window;

impl Window {
    pub fn paint_chrome_layer<R>(
        &mut self,
        bounds: Bounds<Pixels>,
        opacity: f32,
        radii: Corners<Pixels>,
        edge: Pixels,
        f: impl FnOnce(&mut Self) -> R,
    ) -> R {
        if multiplies_per_element() {
            return self.with_opacity(Some(opacity), f);
        }
        let previous = self.stacks.opacities.last().copied().unwrap_or(1.);
        let layer = ChromeLayer {
            opacity: opacity.clamp(0., 1.) * previous,
            radii,
            edge,
        };
        self.push_chrome(bounds, Chrome::LayerStart(layer));
        self.stacks.opacities.push(1.);
        let out = f(self);
        self.stacks.opacities.pop();
        self.push_chrome(bounds, Chrome::LayerEnd);
        out
    }

    #[allow(clippy::too_many_arguments)]
    pub fn paint_chrome_effect(
        &mut self,
        bounds: Bounds<Pixels>,
        name: SharedString,
        operator: SharedString,
        params: Vec<f32>,
        backdrop: Option<BackdropScale>,
        captured: Option<u64>,
        radii: Corners<Pixels>,
        edge: Pixels,
    ) -> Result<(), ChromeRefusal> {
        let drawn = bounds.intersect(&self.content_mask().bounds);
        let over = self.next.scene.iter().find_map(|p| match &p.paint {
            Paint::Chrome(Chrome::Guard(guard))
                if !drawn.is_empty() && drawn.intersects(&p.bounds) =>
            {
                Some(guard.clone())
            }
            _ => None,
        });
        if let Some(over) = over {
            return Err(ChromeRefusal { effect: name, over });
        }
        let effect = ChromeEffect {
            name,
            operator,
            params,
            backdrop,
            captured,
            radii,
            edge,
        };
        self.push_chrome(bounds, Chrome::Effect(effect));
        Ok(())
    }

    pub fn paint_chrome_backdrop(&mut self, bounds: Bounds<Pixels>, scale: BackdropScale) -> u64 {
        let key = next_capture();
        self.push_chrome(bounds, Chrome::Backdrop(scale, key));
        key
    }

    pub fn guard_from_chrome(&mut self, name: impl Into<SharedString>, bounds: Bounds<Pixels>) {
        self.push_chrome(bounds, Chrome::Guard(name.into()));
    }

    fn push_chrome(&mut self, bounds: Bounds<Pixels>, chrome: Chrome) {
        let band = self.stacks.bands.last().copied().unwrap_or(Band::Canvas);
        self.next.scene.push(Primitive {
            band,
            bounds,
            clip: self.content_mask().bounds,
            paint: Paint::Chrome(chrome),
            private: false,
        });
    }
}
