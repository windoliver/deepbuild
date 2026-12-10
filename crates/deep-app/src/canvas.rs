//! Issue #338: the canvas, drawn by the app's own views and by a panel's `Canvas`.
//!
//! A canvas draws items by ID. The Rust session page draws its line through [`line`]; a panel
//! draws through the `Canvas` element, whose items live in a `CanvasScene` it keeps across
//! renders and updates with `set(id, value)`. In a replica's build
//! (the `fixtures` feature), every item drawn in the last frame is recorded with its evaluated
//! value, which is what a replica's text snapshot lists, and with where it was drawn, which is
//! where a replica's input reaches it (#124). The shipped app records none (#2661).

#[cfg(feature = "fixtures")]
use std::collections::BTreeMap;

use deep_shell::ui::*;
use serde_json::{json, Value};

// The items a replica reads (#2661): only its build records them, and the shipped app keeps neither map.
#[cfg(feature = "fixtures")]
thread_local! {
    // cache: entries one per item drawn since the replica last cleared them, bytes those items' IDs and values
    static DRAWN: std::cell::RefCell<BTreeMap<String, Value>> = const { std::cell::RefCell::new(BTreeMap::new()) };
    // cache: entries one per item drawn since the replica last cleared them, bytes those items' IDs and bounds
    static PLACED: std::cell::RefCell<BTreeMap<String, Bounds<Pixels>>> =
        const { std::cell::RefCell::new(BTreeMap::new()) };
}

/// Forgets the items of earlier frames; call before the frame a snapshot reads.
#[cfg(feature = "fixtures")]
pub fn clear_items() {
    DRAWN.with(|drawn| drawn.borrow_mut().clear());
    PLACED.with(|placed| placed.borrow_mut().clear());
    crate::views::forget_drawn();
    crate::show::forget_placed();
}

/// The items drawn since [`clear_items`], by ID, with their evaluated values.
#[cfg(feature = "fixtures")]
pub fn items() -> Vec<(String, Value)> {
    DRAWN.with(|drawn| {
        drawn
            .borrow()
            .iter()
            .map(|(id, value)| (id.clone(), value.clone()))
            .collect()
    })
}

/// Where each item drawn since [`clear_items`] was drawn, in window points.
#[cfg(feature = "fixtures")]
pub fn placed() -> Vec<(String, Bounds<Pixels>)> {
    PLACED.with(|placed| {
        placed
            .borrow()
            .iter()
            .map(|(id, bounds)| (id.clone(), *bounds))
            .collect()
    })
}

/// Records the item `id` drawn at `bounds` for a replica, its value built only in a build that reads it (#2661).
pub(crate) fn record(id: &str, value: impl FnOnce() -> Value, bounds: Bounds<Pixels>) {
    #[cfg(feature = "fixtures")]
    {
        DRAWN.with(|drawn| {
            drawn.borrow_mut().insert(id.to_owned(), value());
        });
        PLACED.with(|placed| {
            placed.borrow_mut().insert(id.to_owned(), bounds);
        });
    }
    #[cfg(not(feature = "fixtures"))]
    let _ = (id, value, bounds);
}

/// A polyline through `values`, spread across the element's width and scaled to its height.
/// Its item is the values it drew.
pub fn line(id: &str, values: Vec<f64>, color: Hsla) -> Canvas<()> {
    let id = id.to_owned();
    canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            record(&id, || json!(values), bounds);
            paint_line(bounds, &values, color, window);
        },
    )
}

fn paint_line(bounds: Bounds<Pixels>, values: &[f64], color: Hsla, window: &mut Window) {
    // One value draws flat across the width, as two equal ones do, so a chart with one item isn't an empty box (#1455).
    let one;
    let values = match values {
        [] => return,
        [value] => {
            one = [*value, *value];
            &one[..]
        }
        values => values,
    };
    let low = values.iter().cloned().fold(f64::INFINITY, f64::min);
    let high = values.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let spread = if high > low { high - low } else { 1.0 };
    let w = f64::from(f32::from(bounds.size.width));
    let h = f64::from(f32::from(bounds.size.height));
    let points = values
        .iter()
        .enumerate()
        .map(|(index, value)| {
            let x = w * (index as f64 / (values.len() - 1) as f64);
            let y = h * (1.0 - ((value - low) / spread) * 0.84 - 0.08);
            [x, y]
        })
        .collect();
    // The canvas's stroke paint, 2 px wide: no view paints a line of its own (#380).
    let origin = [f32::from(bounds.origin.x), f32::from(bounds.origin.y)];
    deep_shell::ui::marks::paint(
        &deep_shell::ui::marks::stroke(points, 2.0),
        origin,
        color,
        window,
    );
}
