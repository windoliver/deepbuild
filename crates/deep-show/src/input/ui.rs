use std::collections::{BTreeMap, BTreeSet};
use std::time::Instant;

use deep_canvas::scope::Event;
use deep_canvas_input::pads::Reading;
use deep_canvas_input::ui::scroll::Scroll;
use deep_canvas_input::ui::tabs::{self, pane_box, Tabs};
use deep_canvas_input::ui::tree::{self, Tree};
use deep_canvas_input::ui::{self, inside, label, rect, Nav};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::points::Gesture;

#[derive(Clone, Debug, Default)]
pub(crate) struct Viewer {
    focus: Option<String>,
    held: BTreeMap<String, Held>,
}

#[derive(Clone, Debug)]
enum Held {
    Scroll {
        offset: [f64; 2],
        focus: Option<u32>,
    },
    Tree(tree::Held),
    Tabs(tabs::Held),
}

enum Kind {
    Scroll(Scroll),
    Tree(Tree),
    Tabs(Tabs),
}

struct Container {
    id: String,
    kind: Kind,
    layer: Option<Value>,
}

impl Container {
    fn frame(&self) -> [f64; 4] {
        match &self.kind {
            Kind::Scroll(s) => s.frame,
            Kind::Tree(t) => t.frame,
            Kind::Tabs(t) => t.frame,
        }
    }

    fn fresh(&self) -> Held {
        match self.kind {
            Kind::Scroll(_) => Held::Scroll {
                offset: [0.0; 2],
                focus: None,
            },
            Kind::Tree(_) => Held::Tree(tree::Held::default()),
            Kind::Tabs(_) => Held::Tabs(tabs::Held::default()),
        }
    }
}

fn containers(doc: &Value) -> Vec<Container> {
    let Some(items) = doc.get("items").and_then(Value::as_object) else {
        return Vec::new();
    };
    let mut out: Vec<(&str, Container)> = items
        .iter()
        .filter_map(|(id, item)| {
            let params = item.get("params")?;
            let kind = match item.get("kind")?.as_str()? {
                ui::SCROLL => Kind::Scroll(Scroll::of(params)?),
                ui::TREE => Kind::Tree(Tree::of(params)?),
                ui::TABS => Kind::Tabs(Tabs::of(params, items)?),
                _ => return None,
            };
            let order = item.get("order").and_then(Value::as_str).unwrap_or("");
            Some((
                order,
                Container {
                    id: id.clone(),
                    kind,
                    layer: item.get("layer").cloned(),
                },
            ))
        })
        .collect();
    out.sort_by(|a, b| (a.0, &a.1.id).cmp(&(b.0, &b.1.id)));
    out.into_iter().map(|(_, c)| c).collect()
}

fn topmost(items: &Map<String, Value>, panes: &[&String], p: [f64; 2]) -> Option<String> {
    panes
        .iter()
        .filter_map(|id| {
            let item = items.get(id.as_str())?;
            let b = pane_box(item)?;
            let order = item.get("order").and_then(Value::as_str).unwrap_or("");
            inside(b, p).then_some((order, id.as_str()))
        })
        .max()
        .map(|(_, id)| id.to_string())
}

impl Viewer {
    fn sync(&mut self, all: &[Container], arrays: Option<&Value>, t: i64) {
        self.held.retain(|id, _| all.iter().any(|c| c.id == *id));
        if self
            .focus
            .as_ref()
            .is_some_and(|f| !self.held.contains_key(f))
        {
            self.focus = None;
        }
        for c in all {
            let held = self.held.entry(c.id.clone()).or_insert_with(|| c.fresh());
            if std::mem::discriminant(&*held) != std::mem::discriminant(&c.fresh()) {
                *held = c.fresh();
            }
            match (&c.kind, held) {
                (Kind::Scroll(s), Held::Scroll { offset, focus }) => {
                    *offset = s.clamp(*offset);
                    *focus = focus.filter(|_| s.count > 0).map(|i| i.min(s.count - 1));
                }
                (Kind::Tree(tr), Held::Tree(h)) => h.sync(tr),
                (Kind::Tabs(tb), Held::Tabs(h)) => h.sync(tb, tb.active_at(arrays, t)),
                _ => {}
            }
        }
    }

    fn start(&mut self, c: &Container) {
        self.focus = Some(c.id.clone());
        match (&c.kind, self.held.get_mut(&c.id)) {
            (Kind::Scroll(s), Some(Held::Scroll { offset, focus })) => *focus = s.start(*offset),
            (Kind::Tree(t), Some(Held::Tree(h))) => h.start(t),
            _ => {}
        }
    }

    fn scroll_to(
        s: &Scroll,
        offset: &mut [f64; 2],
        focus: &mut Option<u32>,
        to: u32,
        follow: bool,
    ) {
        let changed = *focus != Some(to);
        *focus = Some(to);
        if changed && follow && s.follow {
            *offset = s.followed(*offset, to);
        }
    }

    fn nav(&mut self, c: &Container, nav: Nav, follow: bool) {
        match (&c.kind, self.held.get_mut(&c.id)) {
            (Kind::Scroll(s), Some(Held::Scroll { offset, focus })) => match *focus {
                Some(i) => Self::scroll_to(s, offset, focus, s.moved(i, nav), follow),
                None => *focus = s.start(*offset),
            },
            (Kind::Tree(t), Some(Held::Tree(h))) if h.focus.is_none() => h.start(t),
            (Kind::Tree(t), Some(Held::Tree(h))) => h.nav(t, nav),
            (Kind::Tabs(t), Some(Held::Tabs(h))) => h.nav(t, nav),
            _ => {}
        }
    }

    fn key(
        &mut self,
        all: &[Container],
        key: &str,
        nav: Option<Nav>,
        held_by_scope: bool,
        follow: bool,
    ) -> bool {
        let at = self
            .focus
            .as_ref()
            .and_then(|f| all.iter().position(|c| c.id == *f));
        match (key, at, nav) {
            ("Tab", Some(i), _) => self.start(&all[(i + 1) % all.len()]),
            ("Escape", Some(_), _) => self.focus = None,
            (_, Some(i), Some(nav)) => self.nav(&all[i], nav, follow),
            (_, None, Some(_)) if !held_by_scope && !all.is_empty() => self.start(&all[0]),
            _ => return false,
        }
        true
    }

    fn press(
        &mut self,
        all: &[Container],
        items: &Map<String, Value>,
        p: [f64; 2],
        follow: bool,
        through: bool,
    ) -> bool {
        let Some(c) = all.iter().rev().find(|c| inside(c.frame(), p)) else {
            self.focus = None;
            return false;
        };
        self.focus = Some(c.id.clone());
        match (&c.kind, self.held.get_mut(&c.id)) {
            (Kind::Scroll(s), Some(Held::Scroll { offset, focus })) => {
                if let Some(i) = s.row_at(*offset, p) {
                    Self::scroll_to(s, offset, focus, i, follow);
                }
                true
            }
            (Kind::Tree(t), Some(Held::Tree(h))) => {
                h.press(t, p);
                true
            }
            (Kind::Tabs(t), Some(Held::Tabs(h))) => match t.header_at(p) {
                Some(k) => {
                    h.pick(t, k);
                    true
                }
                None if inside(t.pane_area(), p) => {
                    let panes: Vec<&String> = t
                        .tabs
                        .iter()
                        .filter(|id| through || h.shown.as_ref() == Some(*id))
                        .collect();
                    h.hit = topmost(items, &panes, p);
                    false
                }
                None => false,
            },
            _ => false,
        }
    }

    fn wheel(&mut self, all: &[Container], p: [f64; 2], delta: [f64; 2]) -> bool {
        let Some(c) = all
            .iter()
            .rev()
            .find(|c| matches!(c.kind, Kind::Scroll(_)) && inside(c.frame(), p))
        else {
            return false;
        };
        if let (Kind::Scroll(s), Some(Held::Scroll { offset, .. })) =
            (&c.kind, self.held.get_mut(&c.id))
        {
            *offset = s.clamp([offset[0] + delta[0], offset[1] + delta[1]]);
        }
        true
    }

    fn hidden(&self, all: &[Container]) -> BTreeSet<String> {
        all.iter()
            .filter_map(|c| match (&c.kind, self.held.get(&c.id)) {
                (Kind::Tabs(t), Some(Held::Tabs(h))) => Some(
                    t.tabs
                        .iter()
                        .filter(|id| h.shown.as_ref() != Some(*id))
                        .cloned()
                        .collect::<Vec<_>>(),
                ),
                _ => None,
            })
            .flatten()
            .collect()
    }

    fn state(&self, all: &[Container]) -> Value {
        let ui: Map<String, Value> = all
            .iter()
            .filter_map(|c| {
                let v = match (&c.kind, self.held.get(&c.id)?) {
                    (Kind::Scroll(s), Held::Scroll { offset, focus }) => {
                        let [h, v] = s.bars();
                        json!({"kind": ui::SCROLL, "offset": offset, "max": s.max(), "focus": focus,
                            "drawn": s.drawn(*offset), "bars": {"h": h, "v": v}})
                    }
                    (Kind::Tree(t), Held::Tree(h)) => {
                        let shown: Vec<&str> = t
                            .shown(&h.open)
                            .iter()
                            .map(|s| t.rows[s.row].id.as_str())
                            .collect();
                        json!({"kind": ui::TREE, "focus": h.focus, "shown": shown, "open": h.open_rows(t)})
                    }
                    (Kind::Tabs(_), Held::Tabs(h)) => {
                        json!({"kind": ui::TABS, "shown": h.shown, "index": h.index, "hit": h.hit})
                    }
                    _ => return None,
                };
                Some((c.id.clone(), v))
            })
            .collect();
        Value::Object(ui)
    }

    fn draw(&self, all: &[Container]) -> Vec<(String, Value)> {
        let mut out = Vec::new();
        for (n, c) in all.iter().enumerate() {
            let from = out.len();
            let [back, bar, text, ring] = [0, 1, 2, 3].map(|tier| format!("zy{n:04}{tier}"));
            let id = |part: &str| format!("{}-ui-{part}", c.id);
            match (&c.kind, self.held.get(&c.id)) {
                (Kind::Scroll(s), Some(Held::Scroll { offset, focus })) => {
                    for i in s.drawn(*offset).into_iter().flat_map(|[a, b]| a..=b) {
                        let b = clip(s.row_box(*offset, i), s.frame);
                        if i % 2 == 1 {
                            out.push(rect(id(&format!("row-{i}")), &back, b, "raised", false));
                        }
                        out.push(label(
                            id(&format!("label-{i}")),
                            &text,
                            b,
                            &format!("Row {i}"),
                        ));
                        if *focus == Some(i) {
                            out.push(rect(id("focus"), &ring, b, "focus", true));
                        }
                    }
                    for (k, (track, thumb)) in s.bar_boxes(*offset).into_iter().enumerate() {
                        out.push(rect(
                            id(&format!("track-{k}")),
                            &back,
                            track,
                            "raised",
                            false,
                        ));
                        out.push(rect(id(&format!("thumb-{k}")), &bar, thumb, "muted", false));
                    }
                }
                (Kind::Tree(t), Some(Held::Tree(h))) => {
                    let shown = t.shown(&h.open);
                    for (k, row) in shown.iter().take(t.drawn(&shown)).enumerate() {
                        let r = &t.rows[row.row];
                        let b = clip(t.row_box(k), t.frame);
                        let [mark, words] = t.zones(k, row.depth);
                        if row.children {
                            let sign = if h.open.contains(&r.id) { "-" } else { "+" };
                            out.push(label(id(&format!("mark-{k}")), &text, mark, sign));
                        }
                        let named = r.label.as_deref().unwrap_or(&r.id);
                        out.push(label(id(&format!("label-{k}")), &text, words, named));
                        if h.focus.as_ref() == Some(&r.id) {
                            out.push(rect(id("focus"), &ring, b, "focus", true));
                        }
                    }
                }
                (Kind::Tabs(t), Some(Held::Tabs(h))) => {
                    for (k, b) in t.headers().into_iter().enumerate() {
                        let shown = h.index == Some(k);
                        let role = if shown { "raised" } else { "ground" };
                        out.push(rect(id(&format!("header-{k}")), &back, b, role, false));
                        out.push(label(id(&format!("title-{k}")), &text, b, &t.tabs[k]));
                        if shown {
                            out.push(rect(id("shown"), &ring, b, "accent", true));
                        }
                    }
                }
                _ => {}
            }
            if let Some(layer) = &c.layer {
                for (_, item) in &mut out[from..] {
                    item["layer"] = layer.clone();
                }
            }
        }
        out
    }
}

fn clip(b: [f64; 4], to: [f64; 4]) -> [f64; 4] {
    let x0 = b[0].max(to[0]);
    let y0 = b[1].max(to[1]);
    let x1 = (b[0] + b[2]).min(to[0] + to[2]);
    let y1 = (b[1] + b[3]).min(to[1] + to[3]);
    [x0, y0, (x1 - x0).max(0.0), (y1 - y0).max(0.0)]
}

fn without(doc: &mut Value, gone: &BTreeSet<String>) {
    let Some(items) = doc.get_mut("items").and_then(Value::as_object_mut) else {
        return;
    };
    let parent =
        |id: &str| -> Option<String> { items.get(id)?.get("parent")?.as_str().map(str::to_string) };
    let mut out = gone.clone();
    let ids: Vec<String> = items.keys().cloned().collect();
    for id in &ids {
        let mut at = parent(id);
        let mut steps = 0;
        while let Some(p) = at.filter(|_| steps < ids.len()) {
            if gone.contains(&p) {
                out.insert(id.clone());
                break;
            }
            at = parent(&p);
            steps += 1;
        }
    }
    items.retain(|id, _| !out.contains(id));
}

impl Hub<'_> {
    pub(crate) fn ui_sync(&mut self, panel: &str) {
        let Some((doc, _)) = self.panel_document(panel) else {
            return;
        };
        let all = containers(&doc);
        let arrays = self
            .panel_doc(panel)
            .and_then(|d| self.forms.get(&d)?.get("arrays").cloned());
        let now = self.now;
        if let Some(s) = self.scopes.get_mut(panel) {
            let t = s.scope.time().unwrap_or(now);
            s.ui.sync(&all, arrays.as_ref(), t);
        }
    }

    pub(crate) fn ui_input(
        &mut self,
        panel: &str,
        doc: &Value,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Option<Value> {
        let all = containers(doc);
        if all.is_empty() {
            return None;
        }
        self.ui_sync(panel);
        let planted = self.scenario.module_planted.as_deref();
        let follow = planted != Some(ui::SKIPS_FOLLOW_FOCUS);
        let through = planted == Some(ui::TABS_HIT_INACTIVE);
        let empty = Map::new();
        let items = doc
            .get("items")
            .and_then(Value::as_object)
            .unwrap_or(&empty);
        let s = self.scopes.get_mut(panel)?;
        let held_by_scope = s.scope.focus.is_some();
        let mut hit = 0.0;
        let taken = match event {
            Event::Down { pos, .. } => {
                let started = Instant::now();
                let p = s.scope.page_point(*pos)?;
                let taken = s.ui.press(&all, items, p, follow, through);
                hit = started.elapsed().as_secs_f64() * 1e3;
                taken
            }
            Event::Scroll { pos, delta, .. } => {
                let p = s.scope.page_point(*pos)?;
                s.ui.wheel(&all, p, *delta)
            }
            Event::Key {
                key,
                cmd: false,
                alt: false,
            } => s.ui.key(&all, key, Nav::of_key(key), held_by_scope, follow),
            Event::Pad => match &g.action.pad {
                Some(Reading::Button { button, down: true }) => match Nav::of_pad(button) {
                    Some(nav) => s.ui.key(&all, "", Some(nav), held_by_scope, follow),
                    None => false,
                },
                _ => false,
            },
            _ => return None,
        };
        let started = Instant::now();
        std::hint::black_box(s.ui.draw(&all));
        let draw = started.elapsed().as_secs_f64() * 1e3;
        s.timings.insert("ui.draw".into(), json!(draw));
        s.timings.insert("ui.hit".into(), json!(hit));
        taken.then(|| json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []}))
    }

    pub(crate) fn ui_unhit(&self, panel: &str, mut doc: Value) -> Value {
        if self.scenario.module_planted.as_deref() == Some(ui::TABS_HIT_INACTIVE) {
            return doc;
        }
        if let Some(s) = self.scopes.get(panel) {
            let gone = s.ui.hidden(&containers(&doc));
            if !gone.is_empty() {
                without(&mut doc, &gone);
            }
        }
        doc
    }

    pub(crate) fn ui_state(&self, panel: &str, doc: &Value, state: &mut Value) {
        let all = containers(doc);
        if let (false, Some(s), Some(o)) = (
            all.is_empty(),
            self.scopes.get(panel),
            state.as_object_mut(),
        ) {
            o.insert("ui_focus".into(), json!(s.ui.focus));
            o.insert("ui".into(), s.ui.state(&all));
        }
    }

    pub(crate) fn ui_into(&self, panel: &str, form: &mut Value) {
        let all = containers(form);
        let Some(s) = self.scopes.get(panel).filter(|_| !all.is_empty()) else {
            return;
        };
        without(form, &s.ui.hidden(&all));
        if let Some(items) = form.get_mut("items").and_then(Value::as_object_mut) {
            for (id, item) in s.ui.draw(&all) {
                items.insert(id, item);
            }
        }
    }
}
