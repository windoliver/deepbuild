//! The window a scenario leaves, on macOS (canvas primitives: Band; Question card): drawn
//! headless with GPUI's offscreen Metal renderer at scale 1. Each document on screen is its writer
//! layer's picture, rasterized as render-back rasterizes it with no ground, masked to its panel,
//! and an agent's layer is outlined with its name; layers compose by band and the shell's question
//! card composes last, opaque, in its slot. The planted compositor (#393 criterion 8) sorts every
//! layer and the card by order key alone, ignoring bands.

use std::rc::Rc;
use std::sync::Arc;

use deep_canvas::document::entries_in;
use deep_canvas::show::Band;
use deep_canvas_marks::scene::Rgb;
use deep_shell::ui::label::Label;
use deep_shell::ui::test::TestWindowExt;
use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::hub::presented::of_layer;
use crate::hub::{Hub, Planted};
use crate::snapshot::Unfit;

/// The card's own order key in the shell's band: what an order-key-only sort compares it by.
const CARD_ORDER: &str = "a0";
/// The outline around an agent's layer and the height of its name tab, in px.
const OUTLINE_PX: f32 = 1.;
const NAME_TAB: f32 = 18.;
/// The full-screen button's glyph: four corner ticks, inset this far, this long and this thick.
const TICK_INSET: f32 = 9.;
const TICK_LONG: f32 = 6.;
const TICK_THICK: f32 = 2.;

pub(crate) fn hsla(c: Rgb) -> Hsla {
    Rgba {
        r: f32::from(c[0]) / 255.,
        g: f32::from(c[1]) / 255.,
        b: f32::from(c[2]) / 255.,
        a: 1.,
    }
    .into()
}

pub(crate) fn bounds(b: [f64; 4]) -> Bounds<Pixels> {
    Bounds {
        origin: point(px(b[0] as f32), px(b[1] as f32)),
        size: size(px(b[2] as f32), px(b[3] as f32)),
    }
}

/// One thing the window composes.
enum Entry {
    /// A writer layer's picture in its panel, outlined with `name` when it's an agent's, and
    /// the canvas's full-screen button over it.
    Layer {
        picture: Arc<RenderImage>,
        panel: [f64; 4],
        name: Option<String>,
        button: Option<[f64; 4]>,
        /// The app's own prompt over the panel, never the piece's: its words, its button's word
        /// and its button. #552's Join while no one has clicked it (a piece that reads `match.me`
        /// adds the courtesy line), or #278's Start while the first player may press it.
        prompt: Option<(String, &'static str, [f64; 4], Option<[f64; 4]>)>,
        overlay: Vec<String>,
    },
    Card,
}

/// The prompt's widest card, in points.
const PROMPT_WIDTH: f32 = 520.;

/// The prompt's words as the window lays them out in its card, and its button's word.
fn prompt_labels(text: &str, word: &str) -> [Label; 2] {
    [
        Label {
            width: Some(PROMPT_WIDTH - 32.),
            ..Label::new(text.to_string())
        },
        Label {
            weight: 600,
            ..Label::new(word.to_string())
        },
    ]
}

struct Scene {
    ground: Rgb,
    ink: Rgb,
    muted: Rgb,
    entries: Vec<Entry>,
    card: Option<(String, Vec<String>, [f64; 4])>,
}

impl Scene {
    fn labels(&self) -> Vec<Label> {
        let mut out: Vec<Label> = self
            .entries
            .iter()
            .filter_map(|e| match e {
                Entry::Layer { name: Some(n), .. } => Some(Label::new(n.clone())),
                _ => None,
            })
            .collect();
        for e in &self.entries {
            if let Entry::Layer {
                prompt: Some((text, word, _, find)),
                ..
            } = e
            {
                let [words, word] = prompt_labels(text, word);
                out.push(words);
                out.extend((!word.text.is_empty()).then_some(word));
                out.extend(find.map(|_| find_label()));
            }
            if let Entry::Layer { overlay, .. } = e {
                out.extend(overlay.iter().cloned().map(Label::new));
            }
        }
        if let Some((question, options, _)) = &self.card {
            out.push(Label {
                weight: 600,
                ..Label::new(question.clone())
            });
            out.extend(options.iter().map(|o| Label::new(o.clone())));
        }
        out
    }
}

struct View {
    scene: Rc<Scene>,
}

fn paint_entry(scene: &Scene, entry: &Entry, window: &mut Window) {
    match entry {
        Entry::Layer {
            picture,
            panel,
            name,
            button,
            prompt,
            overlay,
        } => {
            let below = (*button).map_or(0., |b| (b[1] + b[3] - panel[1]) as f32);
            let panel = bounds(*panel);
            window.with_content_mask(Some(ContentMask { bounds: panel }), |w| {
                let _ = w.paint_image(panel, panel, Corners::default(), picture.clone(), 0, false);
                if let Some(name) = name {
                    w.paint_quad(quad(
                        panel,
                        px(0.),
                        transparent_black(),
                        px(OUTLINE_PX),
                        hsla(scene.muted),
                        BorderStyle::Solid,
                    ));
                    let label = Label::new(name.clone());
                    let tab = name_tab(panel, &label);
                    w.paint_quad(deep_shell::ui::fill(tab, hsla(scene.muted)));
                    deep_shell::ui::label::paint_label(
                        panel.origin + point(px(6.), px(1.)),
                        &label,
                        hsla(scene.ground),
                        w,
                    );
                }
                if let Some(b) = button {
                    full_screen_button(scene, bounds(*b), w);
                }
                if let Some((text, word, b, find)) = prompt {
                    prompt_card(scene, text, word, *b, *find, w);
                }
                overlay_card(scene, overlay, panel, below, w);
            });
        }
        Entry::Card => {
            let Some((question, options, rect)) = &scene.card else {
                return;
            };
            let card = bounds(*rect);
            // Opaque and on top: the shell draws it, and nothing covers it.
            plate(scene, card, 8., scene.ink, window);
            let q = Label {
                weight: 600,
                width: Some(rect[2] as f32 - 32.),
                ..Label::new(question.clone())
            };
            deep_shell::ui::label::paint_label(
                card.origin + point(px(16.), px(16.)),
                &q,
                hsla(scene.ink),
                window,
            );
            let mut x = 16.;
            for option in options {
                let label = Label::new(option.clone());
                let w = f32::from(deep_shell::ui::label::measure(&label).width) + 24.;
                let button = Bounds {
                    origin: card.origin + point(px(x), px(rect[3] as f32 - 48.)),
                    size: size(px(w), px(32.)),
                };
                plate(scene, button, 6., scene.muted, window);
                deep_shell::ui::label::paint_label(
                    button.origin + point(px(12.), px(8.)),
                    &label,
                    hsla(scene.ink),
                    window,
                );
                x += w + 8.;
            }
        }
    }
}

fn plate(scene: &Scene, at: Bounds<Pixels>, radius: f32, line: Rgb, window: &mut Window) {
    window.paint_quad(quad(
        at,
        px(radius),
        hsla(scene.ground),
        px(1.),
        hsla(line),
        BorderStyle::Solid,
    ));
}

fn name_tab(panel: Bounds<Pixels>, label: &Label) -> Bounds<Pixels> {
    let width = deep_shell::ui::label::measure(label).width + px(12.);
    Bounds {
        origin: panel.origin,
        size: size(width, px(NAME_TAB)),
    }
}

fn readout_boxes(scene: &deep_canvas_scene3d::scene::Scene) -> Vec<(String, [f64; 4])> {
    let mut out: Vec<(String, [f64; 4])> = Vec::new();
    for label in &scene.readouts {
        let Some([x, y, _]) = scene.camera.project(label.pos) else {
            continue;
        };
        let [w, h] = label.quad;
        let b = [x - w / 2., y - h / 2., w, h];
        match out.iter_mut().find(|(id, _)| *id == label.id) {
            Some((_, a)) => {
                let (x1, y1) = (
                    (a[0] + a[2]).max(b[0] + b[2]),
                    (a[1] + a[3]).max(b[1] + b[3]),
                );
                a[0] = a[0].min(b[0]);
                a[1] = a[1].min(b[1]);
                a[2] = x1 - a[0];
                a[3] = y1 - a[1];
            }
            None => out.push((label.id.clone(), b)),
        }
    }
    out
}

/// The app's own prompt over a panel (#552's Join, #278's Start), never the piece's: a ground
/// card of its words above its button, both outlined in ink, the button's word centred in it.
fn prompt_card(
    scene: &Scene,
    text: &str,
    word: &str,
    b: [f64; 4],
    find: Option<[f64; 4]>,
    window: &mut Window,
) {
    let [words, word] = prompt_labels(text, word);
    let height = f32::from(deep_shell::ui::label::measure(&words).height) + 32.;
    let right = find.map_or(b[0] + b[2], |f| f[0] + f[2]);
    let centre = ((b[0] + right) / 2.) as f32;
    let card = Bounds {
        origin: point(
            px(centre - PROMPT_WIDTH / 2.),
            px(b[1] as f32 - 12. - height),
        ),
        size: size(px(PROMPT_WIDTH), px(height)),
    };
    let button = (!word.text.is_empty()).then_some((bounds(b), 6.));
    for (r, radius) in [(card, 8.)].into_iter().chain(button) {
        plate(scene, r, radius, scene.ink, window);
    }
    deep_shell::ui::label::paint_label(
        card.origin + point(px(16.), px(16.)),
        &words,
        hsla(scene.ink),
        window,
    );
    if word.text.is_empty() {
        return;
    }
    for (r, label) in [(b, word)]
        .into_iter()
        .chain(find.map(|f| (f, find_label())))
    {
        if r != b {
            plate(scene, bounds(r), 6., scene.ink, window);
        }
        let w = f32::from(deep_shell::ui::label::measure(&label).width);
        let mid = (r[0] + r[2] / 2.) as f32;
        let at = point(px(mid - w / 2.), px(r[1] as f32 + 8.));
        deep_shell::ui::label::paint_label(at, &label, hsla(scene.ink), window);
    }
}

fn find_label() -> Label {
    Label {
        weight: 600,
        ..Label::new(crate::net::FIND_LABEL.to_string())
    }
}

const OVERLAY_ROW: f32 = 20.;

fn overlay_card(
    scene: &Scene,
    lines: &[String],
    panel: Bounds<Pixels>,
    below: f32,
    window: &mut Window,
) {
    if lines.is_empty() {
        return;
    }
    let labels: Vec<Label> = lines.iter().cloned().map(Label::new).collect();
    let widths = labels
        .iter()
        .map(|l| f32::from(deep_shell::ui::label::measure(l).width));
    let width = widths.fold(0., f32::max) + 24.;
    let card = Bounds {
        origin: panel.origin + point(panel.size.width - px(width + 12.), px(below + 12.)),
        size: size(px(width), px(OVERLAY_ROW * labels.len() as f32 + 16.)),
    };
    plate(scene, card, 6., scene.muted, window);
    for (row, label) in labels.iter().enumerate() {
        let at = card.origin + point(px(12.), px(8. + OVERLAY_ROW * row as f32));
        deep_shell::ui::label::paint_label(at, label, hsla(scene.ink), window);
    }
}

/// The full-screen button (#383): a ground square outlined in muted, four ink corner ticks.
fn full_screen_button(scene: &Scene, b: Bounds<Pixels>, window: &mut Window) {
    plate(scene, b, 6., scene.muted, window);
    let (w, h) = (f32::from(b.size.width), f32::from(b.size.height));
    for (sx, sy) in [(0., 0.), (1., 0.), (0., 1.), (1., 1.)] {
        let c = b.origin
            + point(
                px(TICK_INSET + sx * (w - 2. * TICK_INSET)),
                px(TICK_INSET + sy * (h - 2. * TICK_INSET)),
            );
        for (long, thick) in [(TICK_LONG, TICK_THICK), (TICK_THICK, TICK_LONG)] {
            let tick = Bounds {
                origin: c - point(px(sx * long), px(sy * thick)),
                size: size(px(long), px(thick)),
            };
            window.paint_quad(deep_shell::ui::fill(tick, hsla(scene.ink)));
        }
    }
}

impl Render for View {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let prepared = self.scene.clone();
        let scene = self.scene.clone();
        let ground = hsla(scene.ground);
        div().size_full().bg(ground).child(
            canvas(
                move |_, window, _| {
                    for label in prepared.labels() {
                        deep_shell::ui::label::prepare(&label, window.scale_factor());
                    }
                },
                move |_, _, window, _| {
                    for entry in &scene.entries {
                        paint_entry(&scene, entry, window);
                    }
                },
            )
            .size_full(),
        )
    }
}

/// A straight RGBA raster as the BGRA picture GPUI paints.
pub(crate) fn picture(mut rgba: Vec<u8>, size: [u16; 2]) -> Option<Arc<RenderImage>> {
    for p in rgba.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
    }
    let frame = image::RgbaImage::from_raw(u32::from(size[0]), u32::from(size[1]), rgba)?;
    Some(Arc::new(RenderImage::new([image::shell::frame(frame)])))
}

pub(crate) fn refused(code: &str) -> Value {
    json!({"ok": false, "code": code})
}

/// Draws the window the scenario's calls left and writes it to `out` as a PNG: each document at
/// `t` (flicks), on a display of `scale` device pixels per point (#1162: the reference window
/// is 1512 × 982 points at 2×).
pub fn draw(hub: &mut Hub<'_>, replies: Vec<Value>, out: &str, t: i64, scale: f64) -> Value {
    let [w, h] = hub.scenario.window.expect("screen has a window");
    let palette = hub.look.light.clone();
    let role = |name: &str| palette.get(name).copied().unwrap_or([0; 3]);
    let record = hub.record();
    let mut keyed: Vec<(String, Entry)> = Vec::new();
    let mut items = Vec::new();
    let mut placeholders = Vec::new();
    let mut badges = Vec::new();
    let mut started = std::collections::BTreeSet::new();
    let held = (hub.look.clone(), hub.look_def.clone());
    for row in hub.bands() {
        (hub.look, hub.look_def) = held.clone();
        let Some(doc) = row.doc.as_ref() else {
            keyed.push((CARD_ORDER.into(), Entry::Card));
            continue;
        };
        let alone = |r: &crate::hub::Row| r.doc["layers"].as_object().is_none_or(|l| l.len() < 2);
        // A shared document draws one band row per writer layer: that layer's items that draw.
        let items_of_layer = |document: &Value| {
            let mut own = crate::shared::drawable(document);
            if let Some(Value::Object(items)) = own.get_mut("items") {
                items.retain(|_, i| i["layer"].as_str() == Some(row.layer.as_str()));
            }
            own
        };
        let stamped = match hub.shown(doc) {
            Some(k) => items_of_layer(&hub.expanded(&hub.shared[doc].at(k).0)),
            None => {
                let current = hub
                    .current(doc)
                    .expect("a layer on screen has a current revision");
                let expanded = hub.expanded(&current.doc);
                let mut placed = hub.arranged(doc, &expanded).into_owned();
                match alone(current) {
                    true => crate::packs::lengths_as_drawn(&mut placed),
                    false => placed = items_of_layer(&placed),
                }
                placed
            }
        };
        let whole = hub.current(doc).is_some_and(alone);
        let through_session =
            hub.shown(doc).is_none() && (whole || !deep_canvas_scene3d::scene::has_3d(&stamped));
        let panel_id = hub.scenario.docs[doc].clone();
        let lowest = started.insert(panel_id.clone());
        let panel = hub
            .slot(&panel_id)
            .expect("a document's panel is in the scenario");
        // The canvas's scope (#383): the display's rect once full screen, and its button. A view
        // popped out into its own window keeps its slot here, with no button.
        let (panel, button) = match hub.placed(&panel_id) {
            Some(_) => (panel, None),
            None => match hub.panel_scope(&panel_id) {
                Ok(s) => (s.scope.rect(), s.scope.button()),
                Err(_) => (panel, None),
            },
        };
        let in_window = |b: [f64; 4]| [panel[0] + b[0], panel[1] + b[1], b[2], b[3]];
        let size = crate::snapshot::px([panel[2] * scale, panel[3] * scale]);
        let session_drawn = (through_session.then(|| hub.window_drawn(doc, &panel_id, t)))
            .flatten()
            .map(|drawn| match whole {
                true => drawn,
                false => of_layer(&drawn, &stamped, &row.layer),
            });
        let Value::Object(stamped) = stamped else {
            unreachable!("a document is an object")
        };
        // #552: a copy `match` put on the panel draws through its own match.me, as it stood
        // after the match's last step; a shared piece no match has put there draws this copy
        // played alone, its logic baked on its own track.
        let unshared = hub.shown(doc).is_none();
        let shown = hub.scopes.get(&panel_id).and_then(|s| s.join.shown.clone());
        let mut alone = || {
            let doc_value = Value::Object(stamped.clone());
            let net = deep_net::Config::of(&doc_value).is_some()
                || deep_net::server::Server::of(&doc_value).is_some();
            let track = hub.track_json(doc);
            net.then(|| hub.copy_form(doc, &track, &Value::Null).ok())
                .flatten()
        };
        let (stamped, t, current) = match shown.or_else(|| alone().map(|f| (f, t))) {
            Some((Value::Object(form), at)) => (form, at, false),
            _ => (stamped, t, unshared),
        };
        hub.take_look(&Value::Object(stamped.clone()));
        let mut reason = None;
        let device = scale;
        let rgba = if deep_canvas_scene3d::scene::has_3d(&Value::Object(stamped.clone())) {
            // A 3D writer layer draws natively on the GPU (#378), its frame scaled to fit the
            // panel from the top left as a 2D layer's is.
            let dim = |i: usize| stamped["size"][i].as_f64().unwrap_or(1.0).max(1.0);
            let scale = (f64::from(size[0]) / dim(0)).min(f64::from(size[1]) / dim(1));
            let drawn_size = [
                (dim(0) * scale).round().clamp(1.0, f64::from(size[0])) as u16,
                (dim(1) * scale).round().clamp(1.0, f64::from(size[1])) as u16,
            ];
            if hub.gpu3().is_none() {
                return refused("unsupported_platform");
            }
            // #1729: its assets and maps from the evidence store, as render-back reads them.
            let mut live = Value::Object(stamped.clone());
            if current {
                live = hub.with_outputs(doc, &live).into_owned();
            }
            hub.settle_camera(&panel_id, t, Some(t));
            if let Some(pose) = hub.turned_pose(&panel_id, &live, t) {
                deep_canvas_scene3d::follow::posed(&mut live, &pose);
            }
            hub.lens_into(&panel_id, &mut live, t);
            let named = row.band == Band::Agent && row.outline && row.name.is_some();
            let badge = named
                && hub.scenario.module_planted.as_deref()
                    != Some(crate::screen::BADGE_OVER_READOUT);
            let drawn = hub.raising(|hub| {
                let mut frame = hub.evaluate3d(&live, t, drawn_size)?;
                if badge {
                    let edge = f64::from(NAME_TAB) * device;
                    frame.staged.scene.stack_below(&live, edge);
                }
                let unsupported = || Unfit {
                    code: "unsupported_platform",
                    path: String::new(),
                };
                let gpu = hub.gpu3().ok_or_else(unsupported)?;
                let drawn = gpu.draw(&frame).ok_or_else(unsupported)?;
                Ok((frame, drawn))
            });
            match drawn {
                Err(u) => {
                    reason = Some(u);
                    deep_gpu::meter::placeholder_picture(size.map(u32::from))
                }
                Ok((frame, mut drawn)) => {
                    let scene = frame.staged.scene;
                    for (id, b) in scene.boxes().into_iter().chain(readout_boxes(&scene)) {
                        let at = in_window(b.map(|v| v / device));
                        items.push(json!({"id": id, "layer": row.layer, "box": at}));
                    }
                    if session_drawn.is_some() {
                        let as_session = hub.scenario.module_planted.as_deref()
                            == Some(crate::screen::SESSION_ITEMS);
                        let form = (!as_session)
                            .then(|| hub.window_form(doc, &panel_id, t))
                            .flatten()
                            .map(|(form, _)| hub.with_outputs(doc, &form).into_owned());
                        let own = form.and_then(|f| hub.items2d(&f, t).ok().flatten());
                        let over = match as_session {
                            true => session_drawn.as_ref(),
                            false => own.as_ref(),
                        };
                        if let Some(d) = over {
                            let over = hub.renderer.raster(d, drawn_size, None);
                            crate::snapshot::over(&mut drawn, &over);
                            let to_points = d.scale(drawn_size) / device;
                            for (id, b) in d.boxes() {
                                let at = in_window(b.map(|v| v * to_points));
                                items.push(json!({"id": id, "layer": row.layer, "box": at}));
                            }
                        }
                        // #903: then the tour's pointer.
                        if let Some(form) = hub.played_form(doc) {
                            hub.pointer_over(&form, t, &mut drawn, drawn_size);
                        }
                    }
                    // #1217: the panel's measure, the viewer's own, over its frame.
                    hub.measure_over(&panel_id, &scene, &mut drawn, drawn_size);
                    hub.axes_onto(&panel_id, &mut drawn, drawn_size);
                    let (pw, dw) = (usize::from(size[0]) * 4, usize::from(drawn_size[0]) * 4);
                    let mut rgba = vec![0u8; pw * usize::from(size[1])];
                    for (y, line) in drawn.chunks_exact(dw).enumerate() {
                        rgba[y * pw..y * pw + dw].copy_from_slice(line);
                    }
                    rgba
                }
            }
        } else {
            // #903: a document its session draws shows its tour's pointer over its layers.
            let toured = session_drawn.as_ref().and_then(|_| hub.played_form(doc));
            let mut drawn = match session_drawn {
                Some(d) => d,
                None => match hub.renderer.prepare(
                    &stamped,
                    t,
                    &hub.look,
                    &record,
                    &hub.scenario.evidence,
                ) {
                    Ok(d) => d,
                    Err(_) => continue,
                },
            };
            let scale = drawn.scale(size) / scale;
            for (id, b) in drawn.boxes() {
                let at = in_window(b.map(|v| v * scale));
                items.push(json!({"id": id, "layer": row.layer, "box": at}));
            }
            if lowest {
                drawn.lay_on_page();
            }
            let mut rgba = hub.renderer.raster(&drawn, size, None);
            if let Some(form) = toured {
                hub.pointer_over(&form, t, &mut rgba, size);
            }
            hub.camera_over(&panel_id, doc, &mut rgba, size);
            rgba
        };
        let Some(picture) = picture(rgba, size) else {
            return refused("no_picture");
        };
        // The order key the planted compositor sorts a layer by: its highest item order.
        let key = entries_in(stamped.get("items"))
            .filter_map(|(_, i)| i.get("order").and_then(Value::as_str))
            .max()
            .unwrap_or("")
            .to_string();
        let name = (row.band == Band::Agent && row.outline)
            .then(|| row.name.clone())
            .flatten();
        if let Some(name) = &name {
            let tab = name_tab(bounds(panel), &Label::new(name.clone()));
            let at = [tab.origin.x, tab.origin.y, tab.size.width, tab.size.height];
            badges.push(
                json!({"doc": doc, "layer": row.layer, "name": name, "box": at.map(f32::from)}),
            );
        }
        // The app's own prompt, its button in window points: #552's Join while no one has
        // clicked it, or #278's Start while the first player may press it.
        let prompt = (hub.window_prompt(&panel_id))
            .map(|(text, word, b, find)| (text, word, in_window(b), find.map(in_window)));
        let mut overlay = hub.window_overlay(&panel_id);
        if let Some(u) = reason {
            placeholders
                .push(json!({"doc": doc, "layer": row.layer, "code": u.code, "path": u.path}));
            overlay.push(match u.path.as_str() {
                "" => u.code.to_string(),
                path => format!("{} at {path}", u.code),
            });
        }
        keyed.push((
            key,
            Entry::Layer {
                picture,
                panel,
                name,
                button,
                prompt,
                overlay,
            },
        ));
    }
    (hub.look, hub.look_def) = held;
    if hub.scenario.planted == Some(Planted::SortsByOrderKeyAlone) {
        keyed.sort_by(|a, b| a.0.cmp(&b.0));
    }
    let scene = Rc::new(Scene {
        ground: role("ground"),
        ink: role("ink"),
        muted: role("muted"),
        entries: keyed.into_iter().map(|(_, e)| e).collect(),
        card: hub.card_slot(),
    });
    let mut cx = match hub.gpu3().map(|gpu| gpu.device().clone()) {
        Some(on) => deep_replica::headless_context_with(move || {
            Ok(Some(Offscreen::on(&on.device, &on.queue, [1, 1])))
        }),
        None => deep_replica::headless_context(),
    };
    let view = View {
        scene: scene.clone(),
    };
    let Ok((handle, _)) = cx.update(|cx| {
        open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds {
                    origin: Point::default(),
                    size: size(px(w as f32), px(h as f32)),
                })),
                focus: false,
                show: false,
                ..Default::default()
            },
            cx,
            |_, cx| cx.new(|_| view),
        )
    }) else {
        return refused("no_window");
    };
    cx.simulate_scale_factor_change(handle, scale as f32);
    // Two frames: the first uploads the pictures and glyph pages, the second draws from them warm.
    for _ in 0..2 {
        if cx
            .update_window(handle, |_, window, cx| window.render_frame(cx))
            .is_err()
        {
            return refused("no_frame");
        }
    }
    let Some(image) = cx.capture_screenshot(handle).ok().and_then(|shot| {
        let (w, h) = shot.dimensions();
        image::RgbaImage::from_raw(w, h, shot.into_raw())
    }) else {
        return refused("no_capture");
    };
    if let Err(u) = hub.work_unfailed() {
        return crate::with(refused(u.code), json!({"path": u.path}));
    }
    let _ = cx.update_window(handle, |_, window, _| window.remove_window());
    if image.save(out).is_err() {
        return refused("not_written");
    }
    let mut reply = json!({
        "ok": true,
        "width": image.width(),
        "height": image.height(),
        "replies": replies,
        "items": items,
        "badges": badges,
    });
    if !placeholders.is_empty() {
        reply["placeholders"] = json!(placeholders);
    }
    reply
}
