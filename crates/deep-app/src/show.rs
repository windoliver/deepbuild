//! Issue #806: the app's canvas panel. The hub presents each revision an agent's deep_show or a `deep show` makes
//! current: the document's panel and every layer on it, back to front, each with its owner, band, outline, name, the
//! items it holds and its picture, rasterized by the canvas core and kept in the evidence store by hash. The panel
//! takes what was presented from the hub as the app (`canvas.drawn`), composes the layers in their bands inside the
//! panel's rect, outlines an agent's layer with its session's name, and draws the question card's slot last, which
//! nothing covers. What it drew is what it reports: one entry per presented revision.
//!
//! Issue #1454: the real window's panel follows the hub every 100 ms, as the hub expects of an open app ([`follow`]), and
//! a session's page shows that session's revisions, fitted to the page.
//!
//! Issue #995: after each presented revision the panel keeps only the pictures a shown revision uses.
//!
//! Issue #1485: a picture is decoded in a background task, never on the panel's entity, and a revision waits for its
//! pictures while the panel shows the one it replaces, so a big picture never stalls the app.
//!
//! Issue #1498: on a session's page your pointer reaches the core's interaction scope, in the panel's px: a drag pans,
//! a click selects, a double press flies in and ⌥-drag selects text, and a view the core presents again takes the
//! panel's place at once. Each drawn item is a canvas item where it was drawn, and the core's text selection is
//! outlined over the pictures, never filled and never in them.
//!
//! Issue #2494: a layer that holds 3D items comes with no picture: it names its revision's canonical document, and
//! the panel draws it through a GPU-layer view ([`crate::scene_view`]), its slot painted in place under the layer's
//! outline and name.

use std::cell::{Cell, RefCell};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::Arc;

use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::hub::{HubClient, HubError};
use crate::scene_view::{Clock, Played, SceneView, Session};
use crate::select::{Page, Surface};
use deep_canvas::gauge::{Gauge, Place};
use deep_shell::ui::label::{measure, paint_label, Label};

/// One layer as the panel composes it: its panel's bounds, its page's sheet in a dark window, its picture and its name.
type Composed = (
    [f32; 4],
    Option<Hsla>,
    Option<Arc<RenderImage>>,
    Option<String>,
);

/// One layer on a panel, as the hub presented it.
#[derive(Clone, Debug)]
pub struct Layer {
    pub layer: String,
    pub doc: Option<String>,
    pub owner: Value,
    pub band: String,
    pub outline: bool,
    pub name: Option<String>,
    pub items: Vec<String>,
    pub picture: Option<String>,
    pub played: Option<Played>,
    pub seen: Option<Session>,
    pub keys: Option<i64>,
}

/// #1498: an item a presented revision draws: its ID, its value and its box in the panel's px.
#[derive(Clone, Debug)]
pub struct Item {
    pub id: String,
    pub value: Value,
    pub rect: [f32; 4],
    pub rows: Vec<crate::sourced::Placed>,
    pub source_lines: Vec<crate::sourced::Placed>,
}

/// One presented revision: its document, revision, the panel's rect and the layers on it.
#[derive(Clone, Debug)]
pub struct Presented {
    pub doc: String,
    pub rev: u64,
    pub panel: Option<String>,
    pub rect: [f32; 4],
    pub layers: Vec<Layer>,
    /// The session that drew it, none when it's yours.
    pub session: Option<String>,
    /// #1498: the items it draws, where they are drawn.
    pub items: Vec<Item>,
}

/// Four numbers, as `[x, y, w, h]`.
pub(crate) fn rect_of(v: &Value) -> Option<[f32; 4]> {
    let r: Vec<f32> = v
        .as_array()?
        .iter()
        .map(|n| n.as_f64().map(|n| n as f32))
        .collect::<Option<_>>()?;
    <[f32; 4]>::try_from(r.as_slice()).ok()
}

impl Presented {
    pub fn from_json(v: &Value) -> Option<Presented> {
        let layers = v["layers"]
            .as_array()?
            .iter()
            .map(|l| {
                Some(Layer {
                    layer: l["layer"].as_str()?.to_string(),
                    doc: l["doc"].as_str().map(str::to_string),
                    owner: l["owner"].clone(),
                    band: l["band"].as_str()?.to_string(),
                    outline: l["outline"].as_bool().unwrap_or(false),
                    name: l["name"].as_str().map(str::to_string),
                    items: l["items"]
                        .as_array()
                        .map(|a| {
                            a.iter()
                                .filter_map(|i| i.as_str().map(str::to_string))
                                .collect()
                        })
                        .unwrap_or_default(),
                    picture: l["picture"].as_str().map(str::to_string),
                    played: Played::of(l),
                    seen: Session::of(&l["seen"]),
                    keys: (l["keys"] == true).then(|| l["from"].as_i64().unwrap_or(0)),
                })
            })
            .collect::<Option<_>>()?;
        let items = v["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|i| {
                Some(Item {
                    id: i["id"].as_str()?.to_string(),
                    value: i["value"].clone(),
                    rect: rect_of(&i["box"])?,
                    rows: crate::sourced::placed(&i["rows"]),
                    source_lines: crate::sourced::placed(&i["source_lines"]),
                })
            })
            .collect();
        Some(Presented {
            doc: v["doc"].as_str()?.to_string(),
            rev: v["rev"].as_u64()?,
            panel: v["panel"].as_str().map(str::to_string),
            rect: rect_of(&v["rect"])?,
            layers,
            session: v["session"].as_str().map(str::to_string),
            items,
        })
    }

    /// What the panel drew, as the app reports it.
    pub fn drawn_json(&self) -> Value {
        json!({
            "doc": self.doc,
            "rev": self.rev,
            "layers": self.layers.iter().map(|l| json!({
                "layer": l.layer, "owner": l.owner, "band": l.band, "outline": l.outline, "name": l.name, "items": l.items,
            })).collect::<Vec<_>>(),
        })
    }
}

/// The panel's link to the hub: what was presented since the last time it asked.
pub struct Presentations {
    client: HubClient,
}

impl Presentations {
    pub fn open(socket: &Path, token_file: &Path) -> Result<Presentations, HubError> {
        let token = std::fs::read_to_string(token_file)?;
        let mut client = HubClient::connect(socket)?;
        client.covers_app()?;
        client.hello_app(token.trim())?;
        Ok(Presentations { client })
    }

    /// The revisions presented since the last call, in order.
    pub fn take(
        &mut self,
        refused: &[Value],
        scale: Option<f32>,
    ) -> Result<Vec<Presented>, HubError> {
        let mut drawn = match refused {
            [] => json!({}),
            refused => json!({ "refused": refused }),
        };
        if let Some(scale) = scale {
            drawn["scale"] = json!(scale);
        }
        let reply = self.client.call("canvas.drawn", drawn)?;
        Ok(reply["presented"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Presented::from_json)
            .collect())
    }

    /// One of your calls on the canvas (input, an ask, the window), played by the hub's canvas core.
    pub fn user(&mut self, call: Value) -> Result<Value, HubError> {
        self.client.call("canvas.user", json!({ "call": call }))
    }
}

/// A picture the panel holds: its hash and its pixels.
struct Picture {
    sha: String,
    image: Arc<RenderImage>,
}

struct PlayedView {
    doc: String,
    layer: String,
    played: Played,
    view: Rc<RefCell<SceneView>>,
    reported: Option<String>,
}

struct PlayedPage {
    on: (Option<String>, Page),
    view: Option<Rc<RefCell<SceneView>>>,
    keyed: Option<String>,
}

impl PlayedView {
    fn draws(&self) -> bool {
        self.view.borrow().draws_items()
    }

    fn plays(&self) -> bool {
        !self.played.flat || self.draws()
    }
}

/// #1431: the panel's pictures (`CanvasPanel.pictures`), decoded in the heap: only those a shown or waiting revision
/// uses, one a panel's layer, so the bounds hold while the panels and their layers do.
// copy-exception: a gauge's key, read in the footprint record, never drawn
pub static PICTURES: Gauge = Gauge::new("CanvasPanel::pictures", Place::Heap, 256, 1_024_000_000);

/// The bytes a decoded picture holds.
fn picture_bytes(image: &RenderImage) -> u64 {
    image.as_bytes(0).map_or(0, |b| b.len() as u64)
}

impl Drop for CanvasPanel {
    fn drop(&mut self) {
        let bytes = self.pictures.iter().map(|p| picture_bytes(&p.image)).sum();
        PICTURES.sub(self.pictures.len() as u64, bytes);
    }
}

/// The panel's view: the newest presented revision of each document, composed in its bands.
pub struct CanvasPanel {
    evidence: PathBuf,
    shown: Vec<Presented>,
    /// The session whose page shows the panel; with none, every revision draws.
    session: Option<String>,
    // cache: entries 256, bytes 1_024_000_000
    pictures: Vec<Picture>,
    /// Revisions whose pictures are being decoded, the first and the newest of each panel, and the pictures in decoding.
    waiting: Vec<Presented>,
    decoding: BTreeSet<String>,
    views: Vec<PlayedView>,
    keyed: BTreeMap<String, (Clock, Session)>,
    /// #1485's fixture: the pictures the last frame painted, in paint order.
    #[cfg(feature = "canvas-fixture")]
    pub(crate) painted: Vec<String>,
    #[cfg(feature = "canvas-fixture")]
    pub(crate) reasons: Vec<(String, String)>,
    /// #1498: where the panel's area was last drawn in the window, the core's text selection on the session's page
    /// as boxes in the panel's px, and whether your press on it is down.
    area: Rc<Cell<Option<Bounds<Pixels>>>>,
    outline: Vec<[f32; 4]>,
    pressing: bool,
    pressed: Option<(Option<String>, String)>,
    played: Option<PlayedPage>,
    viewer: crate::viewer::Viewer,
    focus: Option<FocusHandle>,
    shifted: crate::shifts::Shifted<(Option<String>, Page)>,
    /// #1815: the item ⌘F's match is in, as `outline` gives a selection's boxes.
    found: Option<[f32; 4]>,
    scale: Option<f32>,
}

/// #1498: where a session's page drew its panel: the session, the presented rect, and that rect in the window.
#[derive(Clone, Debug)]
pub struct Placed {
    pub session: String,
    pub rect: [f32; 4],
    pub at: Bounds<Pixels>,
}

thread_local! {
    static PLACED: RefCell<Option<Placed>> = const { RefCell::new(None) };
}

/// #1498: where the session's page drew its panel in the last frame.
pub fn placed() -> Option<Placed> {
    PLACED.with(|p| p.borrow().clone())
}

/// Forgets the earlier frames' placement, as [`crate::canvas::clear_items`] forgets their items.
#[cfg(feature = "fixtures")]
pub(crate) fn forget_placed() {
    PLACED.with(|p| *p.borrow_mut() = None);
}

impl CanvasPanel {
    pub fn new(evidence: PathBuf) -> CanvasPanel {
        let store = evidence.clone();
        deep_canvas_scene3d::terrain::set_reader(Box::new(move |sha: &str| {
            std::fs::read(store.join(sha.get(..2)?).join(sha.get(2..)?)).ok()
        }));
        CanvasPanel {
            evidence,
            shown: Vec::new(),
            session: None,
            pictures: Vec::new(),
            waiting: Vec::new(),
            decoding: BTreeSet::new(),
            views: Vec::new(),
            keyed: BTreeMap::new(),
            #[cfg(feature = "canvas-fixture")]
            painted: Vec::new(),
            #[cfg(feature = "canvas-fixture")]
            reasons: Vec::new(),
            area: Rc::new(Cell::new(None)),
            outline: Vec::new(),
            pressing: false,
            pressed: None,
            played: None,
            viewer: Default::default(),
            focus: None,
            shifted: Default::default(),
            found: None,
            scale: None,
        }
    }

    /// #1498: the newest revision the session's page shows, or waits on.
    fn page(&self) -> Option<&Presented> {
        let session = self.session.as_deref()?;
        (self.waiting.iter().rev())
            .chain(self.shown.iter().rev())
            .find(|p| p.session.as_deref() == Some(session))
    }

    fn takers(&self) -> impl Iterator<Item = &Presented> {
        let shown = (self.shown.iter().rev()).chain(self.waiting.iter().rev());
        shown.filter(|p| match &self.session {
            Some(session) => of(p, session),
            None => self.views_of(p).next().is_some(),
        })
    }

    fn target(&self) -> Option<&Presented> {
        let pressed = |p: &&Presented| {
            (self.pressed.as_ref())
                .is_some_and(|(session, doc)| p.session == *session && p.doc == *doc)
        };
        let own = |p: &&Presented| p.session == self.session;
        (self.takers().find(pressed))
            .or_else(|| self.takers().find(own))
            .or_else(|| self.takers().next())
    }

    fn aimed(&self) -> Option<(Option<String>, Page)> {
        let p = self.target()?;
        let (panel, doc) = (p.panel.clone(), p.doc.clone());
        Some((p.session.clone(), Page { panel, doc }))
    }

    fn aim(&mut self, cx: &mut Context<Self>) -> Option<(Option<String>, Page)> {
        let aimed = self.aimed();
        let another = |played: &PlayedPage| aimed.as_ref() != Some(&played.on);
        if self.played.as_ref().is_some_and(another) {
            self.let_go_shifts(cx);
            let reply = (self.leaves()).and_then(|call| crate::record::call("canvas.user", call));
            self.left(reply, cx);
        }
        aimed
    }

    pub(crate) fn opens(&mut self, session: Option<&str>, cx: &mut Context<Self>) {
        if self.session.as_deref() == session {
            return;
        }
        self.let_go_shifts(cx);
        if let Some(call) = self.leaves() {
            crate::record::call_off(self, "canvas.user", call, cx, Self::left);
        }
    }

    fn leaves(&mut self) -> Option<Value> {
        self.viewer.frees();
        self.pressing = false;
        let PlayedPage { on, view, keyed } = self.played.take()?;
        let mut event = json!({"type": "behind"});
        let keyed = keyed.and_then(|doc| self.key_time_of(&doc));
        if let Some(at) = view.map(|view| view.borrow().now()).or(keyed) {
            event["at"] = json!(at);
        }
        let on = Surface::Page(on.0, on.1);
        Some(crate::select::said(Some(&on), event, false))
    }

    fn left(&mut self, reply: Option<Value>, cx: &mut Context<Self>) {
        let presented = reply.and_then(|reply| Presented::from_json(&reply["presented"]));
        let shown = |p: &Presented| (self.shown.iter()).any(|s| s.doc == p.doc && same_place(s, p));
        if let Some(p) = presented.filter(shown) {
            self.present(p, cx);
        }
    }

    fn under(&self, at: Point<Pixels>, area: Bounds<Pixels>) -> Option<&Presented> {
        let over = |p: &&Presented| bounds(p.rect, area).contains(&at);
        let own = |p: &&Presented| p.session == self.session;
        (self.takers().filter(over).find(|p| self.inked(p, at, area)))
            .or_else(|| self.takers().filter(over).find(own))
            .or_else(|| self.takers().find(over))
    }

    fn inked(&self, p: &Presented, at: Point<Pixels>, area: Bounds<Pixels>) -> bool {
        let panel = bounds(p.rect, area);
        let share = [
            (at.x - panel.origin.x) / panel.size.width,
            (at.y - panel.origin.y) / panel.size.height,
        ];
        self.layers_of(p).any(|l| {
            let view = self.view_of(p, l);
            if view.is_some_and(|v| !v.played.flat) {
                return true;
            }
            let played = view.and_then(|v| v.view.borrow().page());
            let image = played.or_else(|| self.image(self.pictured(p, l)?));
            image.is_some_and(|image| opaque(&image, share))
        })
    }

    /// #1498: your pointer on the session's page, to the core in the panel's px: the view it presents again takes the
    /// panel's place, and its text selection's outline is drawn over the pictures.
    fn pointer(
        &mut self,
        (kind, button): (&str, &str),
        at: Point<Pixels>,
        mods: &Modifiers,
        cx: &mut Context<Self>,
    ) {
        let Some(area) = self.area.get() else {
            return;
        };
        if kind == "down" && !self.viewer.locked() {
            let under = (self.under(at, area)).map(|p| (p.session.clone(), p.doc.clone()));
            self.pressed = under.or(self.pressed.take());
        }
        let Some((session, on)) = self.aim(cx) else {
            return;
        };
        let rect = self.target().map_or([0.; 4], |p| p.rect);
        let frame = (self.clocks()).find_map(|v| v.view.borrow().shown_t());
        let now = self.now();
        let panel = bounds(rect, area);
        let k = f64::from(f32::from(panel.size.width) / rect[2].max(1.));
        let pointed = [f64::from(f32::from(at.x)), f64::from(f32::from(at.y))];
        let travel = self.viewer.moved(pointed);
        if kind == "move" && self.viewer.locked() {
            let Some([dx, dy]) = travel else {
                return;
            };
            let event = json!({"type": "motion", "delta": [dx / k, dy / k], "at": now});
            self.send(session, on, event, cx);
            return;
        }
        if kind == "down" {
            if !panel.contains(&at) {
                return;
            }
            self.pressing = true;
        } else if !self.pressing {
            return;
        }
        if kind == "up" {
            self.pressing = false;
        }
        let k = f32::from(panel.size.width) / rect[2].max(1.);
        let x = rect[0] + f32::from(at.x - panel.origin.x) / k;
        let y = rect[1] + f32::from(at.y - panel.origin.y) / k;
        let held = [
            (mods.alt, "alt"),
            (mods.shift, "shift"),
            (mods.platform, "cmd"),
            (mods.control, "ctrl"),
        ];
        let mods: Vec<&str> = held.iter().filter(|(on, _)| *on).map(|(_, k)| *k).collect();
        let mut event = json!({"type": kind, "pos": [x, y], "mods": mods, "button": button});
        if let Some(t) = frame {
            event["t"] = json!(t);
        }
        if let Some(now) = now {
            event["at"] = json!(now);
        }
        let sent = self.send(session, on.clone(), event, cx);
        if let (Some(_), "down", Some(now)) = (sent, kind, now) {
            self.viewer.hold(&on, now);
        }
    }

    fn send(
        &mut self,
        session: Option<String>,
        on: Page,
        event: Value,
        cx: &mut Context<Self>,
    ) -> Option<Value> {
        let view = self.clocks().next().map(|v| v.view.clone());
        let keyed = self.key_doc().map(str::to_owned);
        let page = (session.clone(), on.clone());
        self.played = Some(PlayedPage {
            on: page,
            view,
            keyed,
        });
        let reply = crate::select::input(&Surface::Page(session, on), event)?;
        self.took(&reply);
        if let Some(p) = Presented::from_json(&reply["presented"]) {
            self.present(p, cx);
        }
        if let Some(outline) = reply["outline"].as_array() {
            self.outline = outline.iter().filter_map(rect_of).collect();
        }
        cx.notify();
        Some(reply)
    }

    fn clocks(&self) -> impl Iterator<Item = &PlayedView> {
        self.target_views().filter(|v| v.plays())
    }

    fn now(&self) -> Option<i64> {
        (self.clocks().next()).map(|v| v.view.borrow().now())
    }

    fn key(&mut self, key: &Keystroke, phase: &str, cx: &mut Context<Self>) {
        if let Some(at) = self.aim(cx) {
            let mut shifted = std::mem::take(&mut self.shifted);
            shifted.settle(&at, |on, code, phase| {
                self.send_key_to(on, code, "Shift", phase, cx)
            });
            self.shifted = shifted;
        }
        if let Some((code, name)) = crate::viewer::code(&key.key) {
            self.send_key(&code, &name, phase, cx);
        }
    }

    fn let_go_shifts(&mut self, cx: &mut Context<Self>) {
        let mut shifted = std::mem::take(&mut self.shifted);
        shifted.left(|on, code, phase| self.send_key_to(on, code, "Shift", phase, cx));
        self.shifted = shifted;
    }

    fn shift_to(&mut self, now: Shifts, cx: &mut Context<Self>) {
        let Some(at) = self.aim(cx) else {
            return;
        };
        let mut shifted = std::mem::take(&mut self.shifted);
        shifted.to(&at, now, |on, code, phase| {
            self.send_key_to(on, code, "Shift", phase, cx)
        });
        self.shifted = shifted;
    }

    fn send_key(&mut self, code: &str, name: &str, phase: &str, cx: &mut Context<Self>) -> bool {
        let Some(at) = self.aim(cx) else {
            return false;
        };
        self.send_key_to(&at, code, name, phase, cx)
    }

    fn send_key_to(
        &mut self,
        (session, on): &(Option<String>, Page),
        code: &str,
        name: &str,
        phase: &str,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(now) = self.now().or_else(|| self.key_time()) else {
            return false;
        };
        let event = json!({"type": "key", "code": code, "key": name, "phase": phase, "at": now});
        let sent = self.send(session.clone(), on.clone(), event, cx).is_some();
        if sent && self.viewer.locked() {
            self.viewer.hold(on, now);
        }
        sent
    }

    #[cfg(target_os = "macos")]
    pub fn pad(&mut self, mut event: Value, cx: &mut Context<Self>) {
        let Some((session, on)) = self.aim(cx) else {
            return;
        };
        match self.now() {
            Some(now) => event["at"] = json!(now),
            None if event["connected"].is_boolean() => {}
            None => return,
        }
        self.send(session, on, event, cx);
    }

    fn read_camera(&mut self, cx: &mut Context<Self>) {
        let Some((session, on)) = self.aim(cx) else {
            return;
        };
        let Some(now) = self.now() else {
            return;
        };
        if !(self.target_views()).all(|v| v.view.borrow().caught_up) {
            return;
        }
        let panel = &on;
        match self.viewer.next((session.as_deref(), panel), now) {
            crate::viewer::Next::Read(call) => {
                let reply = crate::record::call("canvas.user", call);
                self.viewer.answered(reply.is_some());
                if let Some(reply) = &reply {
                    self.took(reply);
                }
                cx.notify();
            }
            crate::viewer::Next::Wake(wait) => {
                cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(wait).await;
                    let _ = this.update(cx, |_, cx| cx.notify());
                })
                .detach();
            }
            crate::viewer::Next::Rest => {}
        }
    }

    /// Whether `session` has anything to show, as its page asks.
    pub fn shows(&self, session: &str) -> bool {
        self.shown.iter().any(|p| of(p, session))
    }

    pub fn takes(&self, window: &Window) -> (Option<String>, bool, bool) {
        let keys = self.focus.as_ref().is_some_and(|f| f.is_focused(window));
        (self.session.clone(), keys, self.viewer.locked())
    }

    /// The session whose page draws the panel.
    pub fn show_session(&mut self, session: &str) -> &mut Self {
        if self.session.as_deref() != Some(session) {
            self.viewer.again();
            (self.session, self.pressed) = (Some(session.to_owned()), None);
        }
        self
    }

    /// #1815: its texts are content the page's ⌘F searches, in the order they were presented.
    pub(crate) fn find(&mut self) {
        let mut found = None;
        for item in self.page().map_or(&[][..], |p| &p.items) {
            let text = item.value["text"].as_str().unwrap_or_default();
            if crate::find::here(text).is_some() {
                found = Some(item.rect);
            }
        }
        self.found = found;
    }

    /// Takes one presented revision: the pictures the panel doesn't hold yet are decoded in the background, and once
    /// they are its panel shows it, replacing what it showed before, which stays on the panel until then.
    pub fn present(&mut self, p: Presented, cx: &mut Context<Self>) {
        self.viewer.again();
        let missing: Vec<String> = (self.layers_of(&p))
            .filter_map(|l| l.picture.clone())
            .filter(|sha| !self.pictures.iter().any(|h| &h.sha == sha))
            .collect();
        let mut first = !missing.is_empty();
        self.waiting.retain(|w| {
            !same_place(w, &p) || (w.doc == p.doc && std::mem::replace(&mut first, false))
        });
        if missing.is_empty() {
            self.show(vec![p]);
            return;
        }
        // #1485's wrong program, the merge base's: each picture decoded here, on the UI thread.
        #[cfg(feature = "canvas-fixture")]
        if crate::canvas_fixture::in_place() {
            for sha in missing {
                let image = picture(&self.evidence, &sha);
                self.decoded(sha, image);
            }
            self.show(vec![p]);
            return;
        }
        self.waiting.push(p);
        for sha in missing {
            if !self.decoding.insert(sha.clone()) {
                continue;
            }
            let evidence = self.evidence.clone();
            cx.spawn(async move |panel, cx| {
                let at = sha.clone();
                let image = cx
                    .background_spawn(async move { picture(&evidence, &at) })
                    .await;
                let _ = panel.update(cx, |panel, cx| {
                    panel.decoded(sha, image);
                    cx.notify();
                });
            })
            .detach();
        }
    }

    /// Whether a picture is still being decoded.
    pub fn decoding(&self) -> bool {
        !self.decoding.is_empty()
    }

    /// #1431: how many pictures the panel holds.
    pub fn held(&self) -> usize {
        self.pictures.len()
    }

    /// A picture's decoding ended: every waiting revision none of whose pictures is still in decoding, nor of an older
    /// one of its place, is shown, a picture that didn't decode drawn as none. One no revision uses any more, as a
    /// later one took its revision's place while it decoded, is let go at once (#1431: the panel holds what it shows).
    fn decoded(&mut self, sha: String, image: Option<Arc<RenderImage>>) {
        self.decoding.remove(&sha);
        let used = (self.shown.iter().chain(&self.waiting)).any(|p| {
            p.layers
                .iter()
                .any(|l| l.picture.as_deref() == Some(sha.as_str()))
        });
        if let Some(image) = image.filter(|_| used) {
            PICTURES.add(1, picture_bytes(&image));
            self.pictures.push(Picture { sha, image });
        }
        let (mut ready, mut waiting) = (Vec::new(), Vec::new());
        for w in std::mem::take(&mut self.waiting) {
            let decoded =
                |l: &Layer| (l.picture.as_ref()).is_none_or(|s| !self.decoding.contains(s));
            let next = !waiting.iter().any(|older| same_place(older, &w));
            match next && w.layers.iter().all(decoded) {
                true => ready.push(w),
                false => waiting.push(w),
            }
        }
        self.waiting = waiting;
        self.show(ready);
    }

    /// Shows each revision on its panel, replacing what it showed before, and lets go of every picture no shown or
    /// waiting revision uses.
    fn show(&mut self, ready: Vec<Presented>) {
        for p in ready {
            self.shown.retain(|s| !same_place(s, &p));
            self.shown.push(p);
        }
        let (shown, waiting) = (&self.shown, &self.waiting);
        let used = |sha: &str| {
            (shown.iter().chain(waiting))
                .any(|p| p.layers.iter().any(|l| l.picture.as_deref() == Some(sha)))
        };
        self.pictures.retain(|h| {
            let keep = used(&h.sha);
            if !keep {
                PICTURES.sub(1, picture_bytes(&h.image));
            }
            keep
        });
        self.keep_views();
        self.keep_key_clocks();
    }

    fn keep_key_clocks(&mut self) {
        let mut held = std::mem::take(&mut self.keyed);
        let mut keyed = BTreeMap::new();
        for p in &self.shown {
            for l in self.layers_of(p) {
                let (Some(from), doc) = (l.keys, doc_of(p, l)) else {
                    continue;
                };
                let (mut clock, session) = (keyed.remove(doc).or_else(|| held.remove(doc)))
                    .unwrap_or_else(|| (Clock::default(), l.seen.unwrap_or_default()));
                clock.take(from, &session);
                keyed.insert(doc.to_owned(), (clock, session));
            }
        }
        self.keyed = keyed;
    }

    fn key_doc(&self) -> Option<&str> {
        let p = self.target()?;
        let own = |l: &Layer| l.keys.is_some() && doc_of(p, l) == p.doc;
        self.layers_of(p).any(own).then_some(p.doc.as_str())
    }

    fn key_time_of(&self, doc: &str) -> Option<i64> {
        let (clock, session) = self.keyed.get(doc)?;
        Some(clock.now(session))
    }

    fn key_time(&self) -> Option<i64> {
        self.key_time_of(self.key_doc()?)
    }

    fn keep_views(&mut self) {
        let mut wanted: Vec<(&str, &Layer, &Played)> = Vec::new();
        for p in self.shown.iter().rev() {
            for l in self.layers_of(p) {
                let doc = doc_of(p, l);
                let newer = (wanted.iter()).any(|(d, w, _)| (*d, &w.layer) == (doc, &l.layer));
                if let (Some(played), false) = (&l.played, newer) {
                    wanted.push((doc, l, played));
                }
            }
        }
        let mut held = std::mem::take(&mut self.views);
        let mut views = Vec::new();
        for (doc, l, played) in wanted {
            let same = |v: &PlayedView| {
                (v.doc.as_str(), &v.layer, v.played.flat) == (doc, &l.layer, played.flat)
            };
            let mut view = match held.iter().position(same) {
                Some(at) => held.swap_remove(at),
                None => {
                    let mut view = SceneView::new(self.evidence.clone(), played.flat);
                    view.steer(l.seen.unwrap_or_default());
                    PlayedView {
                        doc: doc.to_owned(),
                        layer: l.layer.clone(),
                        played: Played {
                            flat: played.flat,
                            ..Played::default()
                        },
                        view: Rc::new(RefCell::new(view)),
                        reported: None,
                    }
                }
            };
            if view.played != *played {
                view.view.borrow_mut().show(played);
                (view.played, view.reported) = (played.clone(), None);
            }
            views.push(view);
        }
        self.views = views;
    }

    fn layers_of<'a>(&self, p: &'a Presented) -> impl Iterator<Item = &'a Layer> {
        let whole = self.session.is_none();
        (p.layers.iter()).filter(move |l| whole || doc_of(p, l) == p.doc)
    }

    fn view_of(&self, p: &Presented, l: &Layer) -> Option<&PlayedView> {
        #[cfg(feature = "canvas-fixture")]
        if crate::canvas_fixture::paints_nothing_for_the_layer() {
            return None;
        }
        let flat = l.played.as_ref()?.flat;
        let held =
            |v: &&PlayedView| v.layer == l.layer && v.doc == doc_of(p, l) && v.played.flat == flat;
        self.views.iter().find(held)
    }

    fn pictured<'a>(&self, p: &Presented, l: &'a Layer) -> Option<&'a str> {
        let mut played = (self.views.iter()).filter(|v| v.played.flat && v.doc == doc_of(p, l));
        l.picture.as_deref().filter(|_| !played.any(|v| v.draws()))
    }

    fn views_of<'a>(&'a self, p: &'a Presented) -> impl Iterator<Item = &'a PlayedView> {
        (self.layers_of(p)).filter_map(move |l| self.view_of(p, l))
    }

    fn target_views(&self) -> impl Iterator<Item = &PlayedView> {
        (self.target().into_iter()).flat_map(move |p| self.views_of(p))
    }

    fn drawn(&self) -> impl Iterator<Item = &Presented> {
        let session = self.session.as_deref();
        (self.shown.iter()).filter(move |p| session.is_none_or(|session| of(p, session)))
    }

    pub fn refused(&self) -> Vec<Value> {
        let refused = (self.shown.iter())
            .flat_map(|p| p.layers.iter().map(move |l| (p, l)))
            .filter(|(p, l)| doc_of(p, l) == p.doc)
            .filter_map(|(p, l)| {
                let view = self.view_of(p, l).filter(|v| !v.played.flat)?;
                let reason = view.view.borrow().reason()?.recorded;
                (view.reported.as_ref() != Some(&reason)).then(
                    || json!({"doc": p.doc, "rev": p.rev, "layer": l.layer, "reason": reason}),
                )
            })
            .collect();
        #[cfg(feature = "canvas-fixture")]
        let refused = match crate::canvas_fixture::records_nothing() {
            true => Vec::new(),
            false => refused,
        };
        refused
    }

    pub fn recorded(&mut self, refused: &[Value]) {
        for r in refused {
            let held =
                |v: &&mut PlayedView| r["doc"] == v.doc.as_str() && r["layer"] == v.layer.as_str();
            if let Some(view) = self.views.iter_mut().find(held) {
                view.reported = r["reason"].as_str().map(str::to_owned);
            }
        }
    }

    pub(crate) fn took(&mut self, reply: &Value) {
        self.viewer.took(&reply["state"]);
        let Some(session) = Session::of(&reply["state"]) else {
            return;
        };
        for view in self.target_views() {
            view.view.borrow_mut().steer(session);
        }
        let doc = self.target().map(|p| p.doc.clone());
        if let Some((clock, held)) = doc.and_then(|doc| self.keyed.get_mut(&doc)) {
            clock.steer(held, &session);
            *held = session;
        }
    }

    /// #2494's fixture: the GPU-layer slots the last frame painted, in paint order: each one's layer, the frame it
    /// holds and its view.
    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    pub(crate) fn slots(&self) -> Vec<(String, u64, Rc<RefCell<SceneView>>)> {
        self.drawn()
            .flat_map(|p| self.views_of(p))
            .filter(|v| !v.played.flat)
            .filter_map(|v| Some((v.layer.clone(), v.view.borrow().latched?, v.view.clone())))
            .collect()
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    pub(crate) fn finished(&self) -> Vec<(String, u64, std::time::Instant)> {
        let finished = |v: &PlayedView| {
            let done = v.view.borrow().finished();
            done.into_iter()
                .map(|(frame, at)| (v.layer.clone(), frame, at))
                .collect::<Vec<_>>()
        };
        self.views.iter().flat_map(finished).collect()
    }

    fn image(&self, sha: &str) -> Option<Arc<RenderImage>> {
        self.pictures
            .iter()
            .find(|h| h.sha == sha)
            .map(|h| h.image.clone())
    }
}

/// Whether a session's page shows `p`: its own revisions, and yours.
fn of(p: &Presented, session: &str) -> bool {
    p.session.as_deref().is_none_or(|drew| drew == session)
}

fn same_place(a: &Presented, b: &Presented) -> bool {
    a.rect == b.rect && a.session == b.session
}

fn doc_of<'a>(p: &'a Presented, l: &'a Layer) -> &'a str {
    l.doc.as_deref().unwrap_or(&p.doc)
}

fn opaque(image: &RenderImage, [x, y]: [f32; 2]) -> bool {
    let size = image.size(0);
    let [w, h] = [size.width.0, size.height.0].map(|side| usize::try_from(side).unwrap_or(0));
    let at = |share: f32, side: usize| ((share * side as f32) as usize).min(side.saturating_sub(1));
    let alpha = (at(y, h) * w + at(x, w)) * 4 + 3;
    (image.as_bytes(0))
        .and_then(|bytes| bytes.get(alpha))
        .is_some_and(|a| *a > 0)
}

/// Takes what the hub presents every 100 ms, off the main thread, for as long as the app runs. A hub that isn't
/// answering is tried again each second, and the window redraws with each revision.
pub fn follow(panel: Entity<CanvasPanel>, cx: &mut App) {
    cx.spawn(async move |cx| {
        let mut hub: Option<Presentations> = None;
        loop {
            let wait = if hub.is_some() { 100 } else { 1000 };
            cx.background_executor()
                .timer(std::time::Duration::from_millis(wait))
                .await;
            let (refused, scale) = cx.update(|cx| {
                let panel = panel.read(cx);
                (panel.refused(), panel.scale)
            });
            let (kept, took, refused) = cx
                .background_spawn(async move {
                    let socket = crate::hub::address();
                    let mut hub = hub
                        .or_else(|| Presentations::open(&socket, &crate::hub::token(&socket)).ok());
                    let took = hub.as_mut().map(|hub| hub.take(&refused, scale));
                    (hub, took, refused)
                })
                .await;
            hub = kept;
            match took {
                Some(Ok(presented)) if !(presented.is_empty() && refused.is_empty()) => {
                    cx.update(|cx| {
                        panel.update(cx, |panel, cx| {
                            panel.recorded(&refused);
                            presented.into_iter().for_each(|p| panel.present(p, cx))
                        });
                        cx.refresh_windows();
                    })
                }
                Some(Err(_)) => hub = None,
                _ => {}
            }
        }
    })
    .detach();
}

/// A PNG from the evidence store as the BGRA picture GPUI paints; one whose header passes 64 MiB of pixels isn't
/// decoded.
fn picture(evidence: &Path, sha: &str) -> Option<Arc<RenderImage>> {
    #[cfg(feature = "canvas-fixture")]
    crate::canvas_fixture::planted_decode();
    let bytes = std::fs::read(evidence.join(sha.get(..2)?).join(sha.get(2..)?)).ok()?;
    let mut reader =
        image::ImageReader::with_format(std::io::Cursor::new(bytes), image::ImageFormat::Png);
    let mut limits = image::Limits::default();
    limits.max_alloc = Some(64 << 20);
    reader.limits(limits);
    let mut rgba = reader.decode().ok()?.into_rgba8();
    for p in rgba.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
    }
    Some(Arc::new(RenderImage::new([image::shell::frame(rgba)])))
}

/// A panel's rect inside `area`: at its place from `area`'s corner, shrunk to fit when `area` is smaller, never grown.
fn bounds(r: [f32; 4], area: Bounds<Pixels>) -> Bounds<Pixels> {
    let (w, h) = (f32::from(area.size.width), f32::from(area.size.height));
    let fit = (w / (r[0] + r[2]).max(1.))
        .min(h / (r[1] + r[3]).max(1.))
        .min(1.);
    let fit = if crate::plain::planted("canvas-zooms-with-scale") {
        fit * f32::from(crate::chrome::scale()) / f32::from(crate::chrome::ACTUAL)
    } else {
        fit
    };
    Bounds {
        origin: area.origin + point(px(r[0] * fit), px(r[1] * fit)),
        size: size(px(r[2] * fit), px(r[3] * fit)),
    }
}

fn in_panel(rect: [f32; 4], panel: Bounds<Pixels>) -> impl Fn([f32; 4]) -> Bounds<Pixels> {
    let k = f32::from(panel.size.width) / rect[2].max(1.);
    move |r| Bounds {
        origin: panel.origin + point(px((r[0] - rect[0]) * k), px((r[1] - rect[1]) * k)),
        size: size(px(r[2] * k), px(r[3] * k)),
    }
}

impl Render for CanvasPanel {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let keys = self.focus.as_ref().is_some_and(|f| f.is_focused(window));
        let held = self.shifted.held();
        if crate::shifts::kept(held, keys) != held {
            self.let_go_shifts(cx);
        }
        #[cfg(feature = "canvas-fixture")]
        let keeps = crate::canvas_fixture::keeps_old_picture() && self.scale.is_some();
        #[cfg(not(feature = "canvas-fixture"))]
        let keeps = false;
        if !keeps {
            self.scale = Some(window.scale_factor());
        }
        cx.defer_in(window, |this, _, cx| this.read_camera(cx));
        let (of_window, chrome) = (crate::chrome::of(window), crate::chrome::chrome(false));
        let sheet = of_window.dark.then_some(chrome.ground);
        let mut layers: Vec<Composed> = Vec::new();
        // #2494: each composed layer's view, and why it draws nothing when it can't.
        let mut views = Vec::new();
        for p in self.drawn() {
            for (at, l) in self.layers_of(p).enumerate() {
                let name = (l.band == "agent" && l.outline)
                    .then(|| l.name.clone())
                    .flatten();
                let picture = self.pictured(p, l).and_then(|s| self.image(s));
                layers.push((p.rect, sheet.filter(|_| at == 0), picture, name));
                views.push(self.view_of(p, l).map(|v| {
                    let why = v.view.borrow().reason().filter(|_| !v.played.flat);
                    let pictured = v.played.flat && !v.draws();
                    (v.view.clone(), why, v.layer.clone(), pictured)
                }));
            }
        }
        #[cfg(feature = "canvas-fixture")]
        {
            self.painted = (self.drawn())
                .flat_map(|p| self.layers_of(p).filter_map(|l| self.pictured(p, l)))
                .filter(|sha| self.image(sha).is_some())
                .map(str::to_owned)
                .collect();
        }
        #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
        {
            self.reasons = (self.drawn().flat_map(|p| self.views_of(p)))
                .filter(|v| !v.played.flat)
                .filter_map(|v| {
                    let why = v.view.borrow().reason()?;
                    Some((v.layer.clone(), why.recorded))
                })
                .collect();
        }
        let names = layers.iter().filter_map(|(.., n)| n.clone());
        let names = names.chain(
            (views.iter().flatten())
                .filter_map(|(_, why, ..)| why.as_ref().map(|w| w.shown.clone())),
        );
        let names: Vec<Label> = names.map(Label::new).collect();
        let (muted, ground) = (chrome.ink_secondary, chrome.ground);
        let hover = chrome.hover;
        let s = crate::chrome::sizes();
        // #1498: the session's page, its items where they are drawn and its text selection's outline.
        let page = self.page().map(|p| {
            (
                p.rect,
                p.items.clone(),
                self.session.clone().unwrap_or_default(),
            )
        });
        let own = self.session.as_ref().map_or(&[][..], |_| &self.outline);
        let (outline, focus, area) = (own.to_vec(), of_window.focus, self.area.clone());
        let markers = self.target().map(|p| {
            let camera = (self.views_of(p)).find_map(|v| v.view.borrow().camera());
            let given = &self.viewer.markers;
            let seen = camera.map(|camera| crate::axes::seen_by(given, &camera));
            (p.rect, seen.unwrap_or_else(|| given.clone()))
        });
        let found = self.found;
        let listed = page.clone();
        let keys = self.focus.get_or_insert_with(|| cx.focus_handle()).clone();
        let press = |button: &'static str| {
            cx.listener(move |this: &mut Self, e: &MouseDownEvent, window, cx| {
                if let Some(focus) = &this.focus {
                    window.focus(focus, cx);
                }
                this.pointer(("down", button), e.position, &e.modifiers, cx)
            })
        };
        let release = |button: &'static str| {
            cx.listener(move |this: &mut Self, e: &MouseUpEvent, _, cx| {
                this.pointer(("up", button), e.position, &e.modifiers, cx)
            })
        };
        div()
            .size_full()
            .track_focus(&keys)
            .on_key_down(cx.listener(|this, e: &KeyDownEvent, _, cx| {
                if !e.is_held {
                    this.key(&e.keystroke, "down", cx)
                }
            }))
            .on_key_up(cx.listener(|this, e: &KeyUpEvent, _, cx| this.key(&e.keystroke, "up", cx)))
            .on_modifiers_changed(
                cx.listener(|this, e: &ModifiersChangedEvent, _, cx| this.shift_to(e.shifts, cx)),
            )
            .on_mouse_down(MouseButton::Left, press("primary"))
            .on_mouse_down(MouseButton::Right, press("secondary"))
            .on_mouse_move(cx.listener(|this, e: &MouseMoveEvent, _, cx| {
                this.pointer(("move", "primary"), e.position, &e.modifiers, cx)
            }))
            .on_mouse_up(MouseButton::Left, release("primary"))
            .on_mouse_up(MouseButton::Right, release("secondary"))
            .on_mouse_up_out(MouseButton::Left, release("primary"))
            .on_mouse_up_out(MouseButton::Right, release("secondary"))
            .child(
                canvas(
                    move |area, window, cx| {
                        for label in &names {
                            deep_shell::ui::label::prepare(label, window.scale_factor());
                        }
                        let Some((rect, items, _)) = &listed else {
                            return Vec::new();
                        };
                        let at = in_panel(*rect, bounds(*rect, area));
                        crate::sourced::prepaint(crate::sourced::nodes(items, at), window, cx)
                    },
                    move |at, mut sourced, window, cx| {
                        area.set(Some(at));
                        let area = at;
                        #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
                        crate::canvas_fixture::drew_window();
                        for (i, (rect, sheet, picture, name)) in layers.iter().enumerate() {
                            let panel = &bounds(*rect, area);
                            window.with_content_mask(Some(ContentMask { bounds: *panel }), |w| {
                                if let Some(sheet) = sheet {
                                    w.paint_quad(deep_shell::ui::fill(*panel, *sheet));
                                }
                                // #2494: a 3D layer's slot, painted in place, or why its view draws nothing.
                                if let Some((view, why, _layer, pictured)) = &views[i] {
                                    view.borrow_mut().paint(*panel, w, cx);
                                    if *pictured && view.borrow().draws_items() {
                                        w.request_animation_frame();
                                    }
                                    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
                                    crate::canvas_fixture::painted_slot(_layer, &view.borrow());
                                    if let Some(why) = why {
                                        w.paint_quad(deep_shell::ui::fill(*panel, hover));
                                        let at = point(s.space(0), s.body.line + s.hairline);
                                        paint_label(
                                            panel.origin + at,
                                            &crate::text::body(why.shown.clone()),
                                            muted,
                                            w,
                                        );
                                    }
                                }
                                let whole = match &views[i] {
                                    Some((view, why, ..)) => {
                                        why.is_none() && !view.borrow().draws_items()
                                    }
                                    None => true,
                                };
                                if let Some(picture) = picture.as_ref().filter(|_| whole) {
                                    let _ = w.paint_image(
                                        *panel,
                                        *panel,
                                        Corners::default(),
                                        picture.clone(),
                                        0,
                                        false,
                                    );
                                }
                                if let Some(name) = name {
                                    w.paint_quad(quad(
                                        *panel,
                                        px(0.),
                                        transparent_black(),
                                        s.hairline,
                                        muted,
                                        BorderStyle::Solid,
                                    ));
                                    // The name's tab: the label with a step of space each side, a line tall.
                                    let label = crate::text::body(name.clone());
                                    let tab = Bounds {
                                        origin: panel.origin,
                                        size: size(measure(&label).width + s.space(1), s.body.line),
                                    };
                                    w.paint_quad(deep_shell::ui::fill(tab, muted));
                                    paint_label(
                                        panel.origin + point(s.space(0), s.hairline),
                                        &label,
                                        ground,
                                        w,
                                    );
                                }
                            });
                        }
                        // #1498: each item the session's page draws is a canvas item where it is drawn, and the text
                        // selection is outlined over the pictures.
                        let ring = |at: Bounds<Pixels>| {
                            let (none, solid) = (transparent_black(), BorderStyle::Solid);
                            quad(at, px(0.), none, s.hairline, focus, solid)
                        };
                        if let Some((rect, markers)) = &markers {
                            crate::axes::paint(markers, *rect, bounds(*rect, area), chrome, window);
                            let panel = bounds(*rect, area);
                            let at = in_panel(*rect, panel);
                            window.with_content_mask(Some(ContentMask { bounds: panel }), |w| {
                                w.paint_private(|w| {
                                    outline.iter().for_each(|r| w.paint_quad(ring(at(*r))))
                                });
                            });
                        }
                        if let Some((rect, items, session)) = &page {
                            let panel = bounds(*rect, area);
                            let at = in_panel(*rect, panel);
                            for item in items {
                                crate::canvas::record(
                                    &item.id,
                                    || item.value.clone(),
                                    at(item.rect),
                                );
                            }
                            PLACED.with(|p| {
                                *p.borrow_mut() = Some(Placed {
                                    session: session.clone(),
                                    rect: *rect,
                                    at: panel,
                                })
                            });
                            if let Some(found) = found {
                                crate::find::bring(at(found), window, cx);
                            }
                            window.with_content_mask(Some(ContentMask { bounds: panel }), |w| {
                                found.iter().for_each(|r| w.paint_quad(ring(at(*r))));
                            });
                        }
                        for node in &mut sourced {
                            node.paint(window, cx);
                        }
                    },
                )
                .size_full(),
            )
    }
}
