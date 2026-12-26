use std::collections::BTreeMap;
use std::ops::{Deref, DerefMut};

use deep_canvas::camera::{Offsets, Pose};
use deep_canvas::scope::{roams, Event, Scope};
use serde_json::{json, Map, Value};

use super::follow::moved_to;
use super::{PanelScope, Seen};
use crate::hub::{Call, Hub};
use crate::points::Gesture;
use crate::snapshot::{Drawn, Unfit};

const LATES: usize = 64;

#[derive(Default)]
pub struct Scopes {
    front: BTreeMap<String, PanelScope>,
    behind: BTreeMap<String, PanelScope>,
    named: BTreeMap<String, String>,
    late: BTreeMap<String, Vec<(i64, i64)>>,
}

impl Deref for Scopes {
    type Target = BTreeMap<String, PanelScope>;

    fn deref(&self) -> &Self::Target {
        &self.front
    }
}

impl DerefMut for Scopes {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.front
    }
}

impl Scopes {
    pub(super) fn behind(&mut self) -> impl Iterator<Item = &mut PanelScope> {
        self.behind.values_mut()
    }
}

pub(crate) fn doc_named(call: &Map<String, Value>) -> Option<Option<String>> {
    crate::optional(call.get("doc"), |doc| Some(doc.as_str()?.to_string()))
}

pub(crate) fn scope_call(call: &Map<String, Value>) -> Option<Call> {
    let panel = call.get("panel")?.as_str()?.to_string();
    Some(Call::Scope(panel, doc_named(call)?))
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Looked {
    turned: Option<Offsets>,
    pub(crate) playhead: Option<i64>,
    gliding: bool,
}

impl Looked {
    pub(crate) fn pictures_as(&self, other: &Looked) -> bool {
        (self.turned, self.playhead) == (other.turned, other.playhead)
    }

    pub(crate) fn steered(&self) -> bool {
        *self != Looked::default()
    }
}

impl Hub<'_> {
    pub(crate) fn panel_doc(&self, panel: &str) -> Option<String> {
        let docs = &self.scenario.docs;
        let on = |doc: &&String| docs.get(*doc).is_some_and(|on| on == panel);
        let first = || Some(docs.iter().find(|(_, on)| *on == panel)?.0);
        let named = self.scopes.named.get(panel).filter(on);
        named.or_else(first).cloned()
    }

    pub(crate) fn turn_to(&mut self, panel: &str, doc: Option<&str>) {
        let on = |doc: &&str| self.scenario.docs.get(*doc).is_some_and(|on| on == panel);
        if let Some(doc) = doc.filter(on) {
            self.make_way(panel, doc);
            (self.scopes.named).insert(panel.to_string(), doc.to_string());
            self.bring_forward(panel, doc);
        }
    }

    pub(crate) fn turns_to(&self, panel: &str, doc: &str) -> bool {
        let named = self.panel_doc(panel).is_some_and(|named| named == doc);
        let on = self.scenario.docs.get(doc).is_some_and(|on| on == panel);
        on && (!named || self.scopes.behind.contains_key(doc))
    }

    fn make_way(&mut self, panel: &str, doc: &str) {
        if self.scopes.front.get(panel).is_some_and(|s| s.doc != doc) {
            self.leave(panel);
        }
    }

    pub(super) fn bring_forward(&mut self, panel: &str, doc: &str) {
        self.make_way(panel, doc);
        let Some(mut scope) = self.scopes.behind.remove(doc) else {
            return;
        };
        if let Some((rect, display)) = self.place_of(panel) {
            scope.scope.placed(rect, display);
        }
        scope.scope.nav_rest(self.now);
        self.scopes.front.insert(panel.to_string(), scope);
        self.settle_camera(panel, self.now, None);
    }

    fn leave(&mut self, panel: &str) -> Vec<Value> {
        let now = self.now;
        self.release_look(panel, "focus", now, None);
        self.hands_panel_left(panel, now, "focus");
        let mut appended = self.point_let_go(panel);
        appended.extend(self.pads_let_go(panel));
        let Some(mut left) = self.scopes.front.remove(panel) else {
            return appended;
        };
        left.scope.release();
        left.scope.window_active(false);
        let doc = left.doc.clone();
        self.scopes.behind.insert(doc.clone(), left);
        let shown = self.shown_document(&doc);
        if let (Some((shown, _)), Some(left)) = (shown, self.scopes.behind.get_mut(&doc)) {
            left.scope.nav_blur(&shown, now);
        }
        appended
    }

    fn goes_behind(&mut self, panel: &str, gesture: &Gesture) -> Vec<Value> {
        let front = self.scopes.get(panel).map(|s| s.doc.clone());
        let named = |doc: &String| gesture.doc.as_ref().is_none_or(|named| named == doc);
        let Some(doc) = front.filter(named) else {
            return Vec::new();
        };
        if let Some(late) = gesture.late {
            self.note_late(doc, &Event::Behind, late);
        }
        self.leave(panel)
    }

    pub(super) fn every_scope(&self) -> impl Iterator<Item = (&String, &PanelScope)> {
        let docs = &self.scenario.docs;
        let behind = self.scopes.behind.values();
        let behind = behind.filter_map(|s| Some((docs.get(&s.doc)?, s)));
        self.scopes.front.iter().chain(behind)
    }

    pub(crate) fn scope_of(&self, doc: &str) -> Option<&PanelScope> {
        let front = self.scopes.front.get(self.scenario.docs.get(doc)?);
        let front = front.filter(|s| s.doc == doc);
        front.or_else(|| self.scopes.behind.get(doc))
    }

    pub(crate) fn scope_of_mut(&mut self, doc: &str) -> Option<&mut PanelScope> {
        let front = self.scopes.front.get_mut(self.scenario.docs.get(doc)?);
        let front = front.filter(|s| s.doc == doc);
        front.or_else(|| self.scopes.behind.get_mut(doc))
    }

    pub(super) fn shown_rev(&self, doc: &str) -> Option<(i64, u64)> {
        let scrubbed = self.scope_of(doc).and_then(|s| s.scope.time());
        let t = scrubbed.unwrap_or(self.now);
        let current = self.currents(doc).into_iter().filter(|(at, _)| *at <= t);
        current.max_by_key(|(_, rev)| *rev)
    }

    pub(crate) fn shown_document(&self, doc: &str) -> Option<(Value, Option<Value>)> {
        let (_, rev) = self.shown_rev(doc)?;
        let compared = self.scope_of(doc).and_then(|s| s.scope.compare());
        let before = compared.and_then(|rev| self.revision(doc, rev));
        Some((self.revision(doc, rev)?, before))
    }

    pub(super) fn seen_of(&self, doc: &str) -> Option<Seen> {
        let (shown, _) = self.shown_document(doc)?;
        let scope: &Scope = &self.scope_of(doc)?.scope;
        Some(Seen {
            camera: scope.pose().to_json(),
            region: scope.region(),
            time: scope.time(),
            compare: scope.compare(),
            hidden: scope.hidden(&shown),
        })
    }

    pub(super) fn scope_seen(&mut self, doc: &str, at: i64) {
        if let (Some(seen), Some(s)) = (self.seen_of(doc), self.scope_of_mut(doc)) {
            s.seen.push((at, seen));
        }
    }

    pub(crate) fn scope_revised(&mut self, doc: &str) -> Result<(), Value> {
        let Some((at, rev)) = self.shown_rev(doc) else {
            return Ok(());
        };
        let stale = self.scope_of(doc).filter(|s| s.rev != rev);
        let last = stale.and_then(|s| s.seen.last()).map_or(at, |(at, _)| *at);
        let shown = stale.and_then(|_| self.revision(doc, rev));
        let flat_page = shown.as_ref().is_some_and(|shown| !self.draws_3d(shown));
        if let (Some(shown), Some(s)) = (shown, self.scope_of_mut(doc)) {
            let revised = s.scope.revised(&shown, flat_page);
            revised.map_err(|r| json!({"code": r.code, "path": r.path}))?;
            s.rev = rev;
            if let Some(panel) = self.scenario.docs.get(doc).cloned() {
                self.shot_camera(&panel, doc, None)?;
            }
            self.scope_seen(doc, at.max(last));
        }
        Ok(())
    }

    pub(crate) fn looked_at(&self, doc: &str) -> Looked {
        let scope = self.scope_of(doc).map(|s| &s.scope);
        let flat = scope.filter(|scope| scope.pose().flat);
        flat.map_or_else(Looked::default, |scope| Looked {
            turned: scope.steered(),
            playhead: scope.playhead(),
            gliding: scope.gliding(),
        })
    }

    fn turned_page(&self, doc: &str, shown: &Value, t: i64) -> Option<Pose> {
        let scope = &self.scope_of(doc)?.scope;
        scope.steered()?;
        scope.turned_on(shown, moved_to(shown, t).as_ref())
    }

    pub(crate) fn seen_in_panel(
        &self,
        doc: &str,
        (shown, t): (&Value, i64),
        room: [f64; 2],
        drawn: &mut Drawn,
    ) -> Result<(), Unfit> {
        let turned = self.turned_page(doc, shown, t);
        if let Some(pose) = &turned {
            let [x, y, _] = pose.target;
            drawn.turn([x, y], pose.view_width);
        }
        let fills = roams(shown);
        if fills {
            drawn.widen(room);
        }
        if fills || turned.is_some() {
            drawn.page = self.page_on(shown, drawn.camera().as_ref(), drawn.frame.size)?;
        }
        Ok(())
    }

    pub(crate) fn last_entry(&self, doc: &str) -> i64 {
        let track = self.tracks.get(doc);
        let last = track.and_then(|track| track.get(track.len().checked_sub(1)?));
        last.map_or(0, |entry| entry.t)
    }

    pub(crate) fn page_time(&self, doc: &str, t: i64) -> i64 {
        let known = self.scopes.late.get(doc).into_iter().flatten();
        let late =
            (known.clone().rev().find(|(from, _)| *from <= t)).or_else(|| known.clone().next());
        late.map_or(t, |(_, late)| (t - late).max(self.last_entry(doc)))
    }

    fn note_late(&mut self, doc: String, event: &Event, late: i64) {
        let now = self.now;
        let known = self.scopes.late.entry(doc).or_default();
        let wanted = match event {
            Event::Down { .. } => 1,
            _ => LATES,
        };
        known.drain(..known.len().saturating_sub(wanted));
        if known.last().is_none_or(|(_, last)| *last != late) {
            known.push((now, late));
        }
    }

    pub(crate) fn input_call(
        &mut self,
        panel: &str,
        event: &Event,
        t: Option<i64>,
        gesture: &Gesture,
    ) -> Value {
        if matches!(event, Event::Behind) {
            return json!({"appended": self.goes_behind(panel, gesture)});
        }
        self.turn_to(panel, gesture.doc.as_deref());
        if let (Some(late), Some(doc)) = (gesture.late, self.panel_doc(panel)) {
            self.note_late(doc, event, late);
        }
        let taken = self.join_or_press(panel, event, gesture);
        taken
            .or_else(|| self.ring_input(panel, event))
            .or_else(|| self.live_press(panel, event, t).err())
            .unwrap_or_else(|| self.input(panel, event, gesture))
    }
}
