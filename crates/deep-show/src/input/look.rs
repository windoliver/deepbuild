use deep_canvas::scope::Event;
use deep_canvas_input::look::{Motion, LOCK_ENDS, RELEASE_KEY};
use serde_json::{json, Value};

use crate::hub::{Call, Card, Hub, Slot};
use crate::placement::Report;
use crate::points::Gesture;

struct Turn {
    t: i64,
    event: &'static str,
    cause: &'static str,
    control: String,
    serial: Option<u64>,
}

#[derive(Default)]
pub(crate) struct Held {
    control: Option<String>,
    camera: bool,
    pressed: bool,
    turns: Vec<Turn>,
}

const CAMERA: &str = "camera";

fn within(rect: [f64; 4], pos: [f64; 2]) -> bool {
    (rect[0]..=rect[0] + rect[2]).contains(&pos[0])
        && (rect[1]..=rect[1] + rect[3]).contains(&pos[1])
}

impl Hub<'_> {
    pub(crate) fn look_locked(&self, panel: &str) -> bool {
        let held = self.scopes.get(panel).map(|s| &s.actions.look);
        held.is_some_and(|held| held.control.is_some())
    }

    pub(super) fn card_asked(&self) -> Option<i64> {
        let open = self.card_json().is_some_and(|card| card.answer.is_none());
        match self.scenario.card.as_ref().filter(|_| open) {
            Some(Card {
                slot: Slot::Placed { at, .. },
                ..
            }) => Some(*at),
            _ => None,
        }
    }

    pub(crate) fn release_look(
        &mut self,
        panel: &str,
        cause: &'static str,
        t: i64,
        serial: Option<u64>,
    ) {
        let Some(scope) = self.scopes.get_mut(panel) else {
            return;
        };
        let viewer = &mut scope.actions;
        let Some(control) = viewer.look.control.take() else {
            return;
        };
        viewer.look.camera = false;
        if let Some(players) = viewer.players.as_mut() {
            players.keys().unlock();
        }
        viewer.look.turns.push(Turn {
            t,
            event: "release",
            cause,
            control,
            serial,
        });
    }

    pub(crate) fn input_leaves(&mut self, panel: &str, cause: &'static str) -> Vec<Value> {
        let ends = match cause {
            "card" | "ask" => LOCK_ENDS[2],
            _ => LOCK_ENDS[1],
        };
        let mut appended = self.point_let_go(panel);
        appended.extend(self.actions_left(panel, ends));
        self.release_look(panel, cause, self.now, None);
        appended
    }

    pub(crate) fn input_leaves_all(&mut self, but: Option<&str>, cause: &'static str) {
        let panels: Vec<String> = self.scopes.keys().cloned().collect();
        for panel in panels.iter().filter(|panel| Some(panel.as_str()) != but) {
            self.input_leaves(panel, cause);
        }
    }

    pub(crate) fn card_takes_input(&mut self, by: i64) {
        let opens = self.card_opens().filter(|at| *at <= by);
        let again =
            |at: &i64| self.card_answer.is_none() && self.placement.card_took_input < Some(*at);
        let Some(opens) = opens.filter(again) else {
            return;
        };
        self.placement.card_took_input = Some(opens);
        self.advance_ring(opens);
        self.now = opens;
        self.input_leaves_all(None, "card");
    }

    fn card_opens(&self) -> Option<i64> {
        let Slot::Placed { at, .. } = self.scenario.card.as_ref()?.slot else {
            return None;
        };
        match self.present_span() {
            Some((shown, _, until)) if self.placement.only_display(shown) => Some(at.max(until)),
            _ => Some(at),
        }
    }

    fn lock_look(
        &mut self,
        panel: &str,
        doc: &str,
        g: &Gesture,
        pos: [f64; 2],
        serial: u64,
    ) -> bool {
        let shown_alone = !self.scenario.keys.inside.iter().any(|inside| inside == doc);
        let shown_alone = shown_alone && self.placement.holds_key(panel);
        if g.synthetic || !shown_alone || self.look_locked(panel) || self.card_asked().is_some() {
            return false;
        }
        self.live_with(doc, serial, |_, _, _| Vec::new());
        let now = self.now;
        let Some(scope) = self.scopes.get_mut(panel) else {
            return false;
        };
        let button = g.button.as_deref().unwrap_or("primary");
        let in_view = within(scope.scope.rect(), pos);
        let walks = scope.scope.walks_or_flies();
        let viewer = &mut scope.actions;
        let looks = viewer.players.as_mut().filter(|_| in_view).and_then(|p| {
            let live = p.keys();
            let control = live.looks_with(button)?.to_string();
            live.lock_on(button, serial as u32).then_some(control)
        });
        let control = match looks {
            Some(control) => control,
            None if walks && in_view && button == "primary" => {
                viewer.look.camera = true;
                CAMERA.to_string()
            }
            None => return false,
        };
        viewer.look.pressed = true;
        viewer.look.control = Some(control.clone());
        viewer.look.turns.push(Turn {
            t: now,
            event: "lock",
            cause: "press",
            control,
            serial: Some(serial),
        });
        true
    }

    pub(crate) fn look_input(
        &mut self,
        panel: &str,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Option<Value> {
        let doc = self.panel_doc(panel)?;
        let now = self.now;
        let appended = match event {
            Event::Motion if self.camera_looks(panel) => {
                let delta = Motion::read(g.action.motion?, g.action.unaccelerated).px;
                let (shown, _) = self.panel_document(panel)?;
                let scope = self.scopes.get_mut(panel)?;
                scope.scope.nav_look(&shown, now, delta);
                self.camera_seen(panel, now);
                Vec::new()
            }
            Event::Motion => {
                let motion = Motion::read(g.action.motion?, g.action.unaccelerated);
                let wrote = self.live_with(&doc, serial, |live, _, t| {
                    live.motion(motion, t, serial as u32)
                });
                self.action_entries(&doc, wrote, None)
            }
            Event::Down { pos, .. } if self.lock_look(panel, &doc, g, *pos, serial) => Vec::new(),
            Event::Up(_) => {
                let held = self.scopes.get_mut(panel).map(|s| &mut s.actions.look)?;
                std::mem::take(&mut held.pressed).then(Vec::new)?
            }
            Event::Key { .. } if g.action.code.as_deref() == Some(RELEASE_KEY) && !g.action.up => {
                self.look_locked(panel).then_some(())?;
                let wrote = self.live_with(&doc, serial, |live, _, t| {
                    live.esc(t, serial as u32).unwrap_or_default()
                });
                let silent = self.planted_as(super::actions::PLANTED[0]);
                let wrote = wrote
                    .into_iter()
                    .filter(|w| !silent || w.value.get("lock_end").is_none());
                self.release_look(panel, "esc", now, Some(serial));
                self.action_entries(&doc, wrote.collect(), None)
            }
            _ => return None,
        };
        Some(self.taken(panel, serial, appended))
    }

    fn camera_looks(&self, panel: &str) -> bool {
        self.scopes
            .get(panel)
            .is_some_and(|s| s.actions.look.camera)
    }

    pub(crate) fn look_aimed(&self, panel: &str, event: &Event) -> Option<Event> {
        let rect = self
            .scopes
            .get(panel)
            .filter(|_| self.look_locked(panel))?
            .scope
            .drawn();
        let centre = [rect[0] + rect[2] / 2.0, rect[1] + rect[3] / 2.0];
        match event {
            Event::Down { toggle, alt, .. } => Some(Event::Down {
                pos: centre,
                toggle: *toggle,
                alt: *alt,
            }),
            Event::Up(_) => Some(Event::Up(centre)),
            Event::Move(_) => Some(Event::Move(centre)),
            _ => None,
        }
    }

    pub(crate) fn held_reply(&self, call: &Call) -> Value {
        match call {
            Call::PointerLock => self.pointer_lock(),
            _ => json!({"card": self.card_reply()}),
        }
    }

    pub(crate) fn reported(&mut self, report: &Report, agent: bool) -> Value {
        let now = self.now;
        let reply = self.placement.take(now, report, agent);
        if !matches!(report, Report::Activate(_)) || reply.get("code").is_some() {
            return reply;
        }
        let panels: Vec<String> = self.scopes.keys().cloned().collect();
        for panel in panels {
            let active = self.placement.holds_key(&panel);
            if let Some(scope) = self.scopes.get_mut(&panel) {
                scope.scope.window_active(active);
            }
            if !active {
                self.input_leaves(&panel, "activation");
                self.hands_panel_left(&panel, now, "activation");
            }
        }
        reply
    }

    fn pointer_lock(&self) -> Value {
        let held = self.every_scope().find_map(|(panel, scope)| {
            let control = scope.actions.look.control.as_ref()?;
            Some(json!({"panel": panel, "control": control}))
        });
        let mut turns: Vec<(&String, &Turn)> = (self.every_scope())
            .flat_map(|(panel, scope)| {
                scope
                    .actions
                    .look
                    .turns
                    .iter()
                    .map(move |turn| (panel, turn))
            })
            .collect();
        turns.sort_by_key(|(_, turn)| turn.t);
        let transcript: Vec<Value> = turns
            .into_iter()
            .map(|(panel, turn)| {
                json!({"t": turn.t, "event": turn.event, "panel": panel, "control": turn.control,
                    "cause": turn.cause, "serial": turn.serial})
            })
            .collect();
        json!({"held": held, "transcript": transcript})
    }
}
