//! Issue #390: the canvas's text in the app. A label or readout is shaped by the one shaper and
//! drawn by deep-text-gpui from the canvas's own atlas through the GPUI patch's tinted mask
//! sprite, never GPUI's text system (which stays for the chrome). Like every canvas item, it
//! records what it drew for a replica's snapshot: its text, where its box is and what its paint
//! did.

pub use deep_shell::ui::label::{measure, Label, Shaped};
use deep_shell::ui::*;
use serde_json::json;
use std::sync::Arc;

use crate::canvas::record;

/// The look's fallback faces, in its order (#417): what a label names none of draws from, so a caption in Simplified
/// Chinese (#2403), Arabic or emoji draws its glyphs, not empty boxes.
fn fallback() -> Vec<&'static str> {
    // fixed: the clean look's fallback font families, read on first use
    static FALLBACK: std::sync::LazyLock<Vec<&'static str>> = std::sync::LazyLock::new(|| {
        let look = deep_canvas_marks::look::shipped("clean").expect("the clean look ships");
        look["fallback"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|font| look["fonts"][font.as_str()?]["family"].as_str())
            // fixed: each fallback family's name, leaked once while FALLBACK is built
            .map(|family| &*Box::leak(family.to_owned().into_boxed_str()))
            .collect()
    });
    FALLBACK.clone()
}

pub fn body(text: impl Into<String>) -> Label {
    Label {
        size: f32::from(crate::chrome::sizes().body.size),
        ..Label::new(text)
    }
}

/// A label as a canvas element. Its box is the wider of its text and `widest`, the string a
/// readout must hold, such as a bound value's widest form, so a readout keeps its place as its
/// value changes; the text is drawn whole in it.
pub fn label(id: &str, label: Label, color: Hsla, widest: Option<&str>) -> Canvas<Arc<Shaped>> {
    let label = if label.fallback.is_empty() {
        Label {
            fallback: fallback(),
            ..label
        }
    } else {
        label
    };
    let id = id.to_owned();
    let widest = widest.map(str::to_owned);
    let own = measure(&label).width;
    let reserved = widest.as_deref().map_or(px(0.), |widest| {
        measure(&Label {
            text: widest.to_owned(),
            ..label.clone()
        })
        .width
    });
    let width = f32::from(own.max(reserved));
    let label = Label {
        width: Some(width),
        ..label
    };
    let height = measure(&label).height;
    let prepared = label.clone();
    canvas(
        // Glyphs placed before any label is painted, so a page goes up once a frame.
        move |_, window, _| {
            deep_shell::ui::label::prepare(&prepared, window.scale_factor());
            deep_shell::ui::label::shape(&prepared)
        },
        move |bounds, shaped, window, _| {
            let painted = deep_shell::ui::label::paint_label(bounds.origin, &label, color, window);
            use deep_shell::ui::label::Role as Font;
            let role = [Font::Body, Font::Mono, Font::Math]
                .into_iter()
                .find(|r| r.family() == label.family)
                .map(Font::name);
            record(
                &id,
                || {
                    json!({
                        "text": label.text,
                        "role": role,
                        "bound": label.bound,
                        "widest": widest,
                        "at": [f32::from(bounds.origin.x), f32::from(bounds.origin.y)],
                        "box": [width, f32::from(height)],
                        "width": shaped.width,
                        "lines": shaped.lines,
                        "ellipsized": shaped.ellipsized,
                        "sprites": painted.sprites,
                        "pages": painted.pages.iter().map(|(page, _)| *page).collect::<Vec<_>>(),
                    })
                },
                bounds,
            );
        },
    )
    .w(px(width))
    .h(height)
}
