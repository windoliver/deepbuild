use deep_canvas::film_audit::{self as audit, Readable};
use deep_canvas_scene3d::reading::{self, Text, Viewer};
use deep_canvas_scene3d::scene::Scene;
use serde_json::{json, Value};

use super::{time_of, Audited};
use crate::hub::Hub;

pub(super) const SMALL: &str = "film.text_small";
pub(super) const CARD: &str = "film.card_unreadable";
pub(super) const UNREACHABLE: &str = "film.block_unreachable";

fn error(code: &str, ids: &[&str], t: i64, what: String, fix: &str) -> Value {
    json!({"check": audit::FILM_AUDIT, "code": code, "severity": "error", "ids": ids, "t": t,
           "what": what, "fix": fix})
}

impl Hub<'_> {
    fn sampled(&self, drawn: &Value) -> Vec<(i64, Scene)> {
        let start = time_of(drawn, drawn.pointer("/transport/start")).unwrap_or(0);
        let span = time_of(drawn, drawn.pointer("/transport/span")).unwrap_or(0);
        let times = [start, start + span / 2, start + span];
        let scenes = times
            .iter()
            .filter_map(|t| Some((*t, self.lens_scene(drawn, *t)?)));
        scenes.collect()
    }

    fn card_issue(
        &self,
        drawn: &Value,
        at: (i64, &Scene),
        block: (&Text, usize),
        limits: &Readable,
    ) -> Option<Value> {
        let ((t, scene), (text, n)) = (at, block);
        let id = reading::block_id(&text.item, n);
        let ids = [text.item.as_str(), id.as_str()];
        if !crate::input::lens::stops(drawn).contains(&(text.item.clone(), n)) {
            let what = format!(
                "no key reaches `{id}`, a block of `{}`, so its card never opens without a pointer",
                text.item
            );
            return Some(error(
                UNREACHABLE,
                &ids,
                t,
                what,
                "give every block of the text a place in the Tab order",
            ));
        }
        let viewer = Viewer {
            pointer: None,
            focus: Some((text.item.clone(), n)),
        };
        let Some(open) = reading::open(drawn, scene, &viewer, self.smallest_text()) else {
            let what = format!("`{id}` lies off the frame, so its card never opens");
            return Some(error(
                CARD,
                &ids,
                t,
                what,
                "keep the text's blocks in view while it is read",
            ));
        };
        let safe = drawn["safe"].as_f64().unwrap_or(24.0);
        let frame = [0, 1].map(|k| drawn["size"][k].as_f64().unwrap_or(0.0));
        let [x, y, w, h] = open.card;
        let inside = x >= safe && y >= safe && x + w <= frame[0] - safe && y + h <= frame[1] - safe;
        let role = |name: &str| self.look.light.get(name).copied();
        let contrast = role("ink")
            .zip(role("ground"))
            .map_or(f64::MAX, |(ink, ground)| {
                deep_canvas_marks::look::contrast(ink, ground)
            });
        if open.size >= limits.min_size && inside && contrast >= limits.min_contrast {
            return None;
        }
        let what = format!("the card of `{id}` sets its text at {} px, with contrast {contrast:.2}{}: the readable rule asks {} px and {} inside the safe area",
            open.size, if inside { "" } else { ", across the safe area's edge" }, limits.min_size, limits.min_contrast);
        let mut issue = error(
            CARD,
            &ids,
            t,
            what,
            "raise the lens's `card_size`, or the look's ink and ground contrast",
        );
        issue["size"] = json!(open.size);
        Some(issue)
    }

    pub(super) fn lens_audit(&self, drawn: &Value, input: &Value, found: &mut Audited) {
        let texts = reading::texts(drawn);
        let sampled = if texts.is_empty() {
            Vec::new()
        } else {
            self.sampled(drawn)
        };
        let Some((t, scene)) = sampled.first() else {
            if let Some(text) = texts.first() {
                let why = format!("`{}` sits in an inset of a scene this build can't evaluate, so its size on the frame wasn't read", text.item);
                found
                    .blocked
                    .push(json!({"code": "film.scene_unread", "ids": [text.item], "why": why}));
            }
            return;
        };
        let sizes = self.look.sizes.as_ref();
        let look_min = sizes.and_then(|s| s.text.values().map(|r| r.size).reduce(f64::min));
        let limits = Readable::from_input(input, look_min.unwrap_or(0.0));
        for text in &texts {
            if text.lensed {
                let blocks = 1..=text.blocks().len();
                let issues: Vec<Value> = blocks
                    .filter_map(|n| self.card_issue(drawn, (*t, scene), (text, n), &limits))
                    .collect();
                if issues.is_empty() {
                    found
                        .lens
                        .push(json!({"item": text.item, "blocks": text.ids()}));
                }
                found.issues.extend(issues);
                continue;
            }
            let sizes = sampled
                .iter()
                .filter_map(|(t, scene)| Some((text.size_on_frame(scene)?, *t)));
            let Some((size, at)) = sizes.reduce(|a, b| if b.0 > a.0 { b } else { a }) else {
                continue;
            };
            if size < limits.min_size {
                let what = format!("`{}` draws {size:.2} px tall on the frame, under the {} px the readable rule asks, and has no reading lens",
                    text.item, limits.min_size);
                let mut issue = error(
                    SMALL,
                    &[&text.item],
                    at,
                    what,
                    "bring the text nearer the camera, or set its `reading` to `lens`",
                );
                issue["size"] = json!(size);
                issue["min_size"] = json!(limits.min_size);
                found.issues.push(issue);
            }
        }
    }
}
