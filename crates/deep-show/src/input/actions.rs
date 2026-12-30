use std::path::{Path, PathBuf};
use std::sync::Arc;

use deep_canvas::document::{elements_in, entries_in};
use deep_canvas::scope::Event;
use deep_canvas_input::actions::{self, Device, Live, Wrote};
use deep_canvas_input::keys::{chord_label, Layout, PAD_BUTTONS};
use deep_canvas_input::local::{Players, FIELD};
use deep_canvas_input::pads::{Reading, STICKS, TRIGGERS};
use deep_canvas_input::track::{Entry, Writer, PROFILE, SEAT};
use deep_logic::world::World;
use serde_json::{json, Map, Value};

use super::PanelScope;
use crate::hub::{Call, Hub};
use crate::points::Gesture;

const AZERTY: [(&str, &str); 25] = [
    ("KeyQ", "A"),
    ("KeyW", "Z"),
    ("KeyA", "Q"),
    ("KeyZ", "W"),
    ("Semicolon", "M"),
    ("KeyM", ","),
    ("Comma", ";"),
    ("Period", ":"),
    ("Slash", "!"),
    ("Quote", "ù"),
    ("BracketLeft", "^"),
    ("BracketRight", "$"),
    ("Backslash", "*"),
    ("Backquote", "²"),
    ("Minus", ")"),
    ("Digit1", "&"),
    ("Digit2", "é"),
    ("Digit3", "\""),
    ("Digit4", "'"),
    ("Digit5", "("),
    ("Digit6", "-"),
    ("Digit7", "è"),
    ("Digit8", "_"),
    ("Digit9", "ç"),
    ("Digit0", "à"),
];
const RUSSIAN: [(&str, &str); 33] = [
    ("KeyQ", "Й"),
    ("KeyW", "Ц"),
    ("KeyE", "У"),
    ("KeyR", "К"),
    ("KeyT", "Е"),
    ("KeyY", "Н"),
    ("KeyU", "Г"),
    ("KeyI", "Ш"),
    ("KeyO", "Щ"),
    ("KeyP", "З"),
    ("BracketLeft", "Х"),
    ("BracketRight", "Ъ"),
    ("KeyA", "Ф"),
    ("KeyS", "Ы"),
    ("KeyD", "В"),
    ("KeyF", "А"),
    ("KeyG", "П"),
    ("KeyH", "Р"),
    ("KeyJ", "О"),
    ("KeyK", "Л"),
    ("KeyL", "Д"),
    ("Semicolon", "Ж"),
    ("Quote", "Э"),
    ("KeyZ", "Я"),
    ("KeyX", "Ч"),
    ("KeyC", "С"),
    ("KeyV", "М"),
    ("KeyB", "И"),
    ("KeyN", "Т"),
    ("KeyM", "Ь"),
    ("Comma", "Б"),
    ("Period", "Ю"),
    ("Backquote", "Ё"),
];

pub(crate) const PLANTED: [&str; 9] = [
    "router_writes_no_lock_end",
    "router_releases_at_key_up",
    "router_drops_unfocused_release",
    "actions_release_by_frames",
    "router_waits_for_next_input",
    "router_releases_again_on_return",
    "router_ends_each_notice",
    "router_ends_at_next_agent_call",
    "router_ends_held_at_next_frame",
];

pub struct Given {
    pub layout: Layout,
    pub saves_dir: Option<PathBuf>,
    pub reduced_motion: bool,
    pub inside: Vec<String>,
}

fn relabelled(keys: &[(&str, &str)]) -> Layout {
    keys.iter()
        .map(|(key, label)| (key.to_string(), label.to_string()))
        .collect()
}

pub fn given(input: &Map<String, Value>) -> Option<Given> {
    let layout = match input.get("layout").and_then(Value::as_str) {
        None | Some("us") => Layout::new(),
        Some("azerty") => relabelled(&AZERTY),
        Some("ru") => relabelled(&RUSSIAN),
        Some(_) => return None,
    };
    let saves_dir = crate::optional(input.get("saves_dir"), |dir| {
        Some(PathBuf::from(dir.as_str()?))
    })?;
    let reduced_motion = crate::optional(input.get("reduced_motion"), Value::as_bool)?;
    Some(Given {
        layout,
        saves_dir,
        reduced_motion: reduced_motion.unwrap_or(false),
        inside: entries_in(input.get("docs"))
            .filter(|(_, shown)| shown.get("inside").is_some_and(Value::is_string))
            .map(|(doc, _)| doc.clone())
            .collect(),
    })
}

#[derive(Clone, Debug, Default)]
pub struct Raw {
    pub code: Option<String>,
    pub up: bool,
    pub pad: Option<Reading>,
    pub slot: u32,
    pub connected: Option<bool>,
    pub family: Option<String>,
    pub motion: Option<[f64; 2]>,
    pub unaccelerated: Option<[f64; 2]>,
    pub device: Option<(String, Value)>,
    pub pen: Option<Value>,
}

pub fn raw(v: &Value) -> Raw {
    let name = |field: &str| v.get(field).and_then(Value::as_str);
    let side = |field: &str, sides: [&str; 2]| sides.iter().position(|s| Some(*s) == name(field));
    let pad = || {
        let value = v.get("value")?;
        if let Some(button) = PAD_BUTTONS.iter().find(|b| Some(**b) == name("button")) {
            let down = value.as_f64()? >= 0.5;
            return Some(Reading::Button { button, down });
        }
        if let Some(stick) = side("stick", STICKS) {
            let raw = super::point(value)?;
            return Some(Reading::Stick { stick, raw });
        }
        let (trigger, raw) = (side("trigger", TRIGGERS)?, value.as_f64()?);
        Some(Reading::Trigger { trigger, raw })
    };
    let key = name("type") == Some("key");
    let slot = v.get("slot").and_then(Value::as_u64);
    let connected = v.get("connected").and_then(Value::as_bool);
    Raw {
        slot: slot.and_then(|n| u32::try_from(n).ok()).unwrap_or(0),
        connected: connected.filter(|_| name("type") == Some("pad")),
        code: name("code").filter(|_| key).map(str::to_string),
        up: key && name("phase") == Some("up"),
        pad: pad().filter(|_| name("type") == Some("pad")),
        family: name("family").map(str::to_string),
        motion: (v.get("delta").and_then(super::point)).filter(|_| name("type") == Some("motion")),
        unaccelerated: (v.get("unaccelerated").and_then(super::point))
            .filter(|_| name("type") == Some("motion")),
        device: (name("class").zip(v.get("value")))
            .filter(|_| name("type") == Some("device"))
            .map(|(c, value)| (c.to_string(), value.clone())),
        pen: v.get("pen").filter(|p| p.is_object()).cloned(),
    }
}

#[derive(Default)]
pub(crate) struct Viewer {
    pub(super) players: Option<Players>,
    baked: usize,
    devices: Vec<(i64, String, Device)>,
    pub(super) look: super::look::Held,
    back: Vec<Value>,
    planted_ends: Vec<Wrote>,
}

pub(crate) fn profiles(dir: &Path, world: &mut World) -> Value {
    let mut written = deep_logic::profile::written(world);
    written.dedup();
    let kept = written
        .into_iter()
        .map(|r| match deep_logic::profile::write(dir, &r["record"]) {
            Ok((hash, file)) => {
                json!({"item": r["item"], "step": r["step"], "hash": hash, "file": file})
            }
            Err(e) => json!({"ok": false, "code": "profile_failed", "step": r["step"], "what": e}),
        });
    kept.collect()
}

fn written_by(devices: &[(i64, String, Device)], control: &str) -> Vec<(i64, Device)> {
    let written = devices.iter().filter(|(_, c, _)| c == control);
    written
        .map(|(at, _, device)| (*at, device.clone()))
        .collect()
}

impl Hub<'_> {
    fn track_length(&self, doc: &str) -> usize {
        self.tracks.get(doc).map_or(0, |track| track.len())
    }

    pub(crate) fn bake_for_actions(&mut self, doc: &str) {
        let (now, length) = (self.now, self.track_length(doc));
        let reads = self.forms.get(doc).is_some_and(|form| {
            let read = |s: &actions::Spec| {
                s.context.is_some() || s.bindings.is_some() || s.toggle.is_some()
            };
            actions::controls(form).iter().any(read)
        });
        let stale = |s: &&mut PanelScope| s.actions.baked != length;
        if let Some(scope) = self.scope_of_mut(doc).filter(|_| reads).filter(stale) {
            scope.actions.baked = length;
            self.rebake(doc, now);
        }
    }

    pub(super) fn live_with(
        &mut self,
        doc: &str,
        serial: u64,
        act: impl FnOnce(&mut Live, &Value, i64) -> Vec<Wrote>,
    ) -> Vec<Wrote> {
        self.players_with(doc, |players, form, t| {
            players.by_keys(form, t, serial as u32, |live, at| act(live, form, at))
        })
    }

    pub(crate) fn seated(&mut self, doc: &str, t: i64) -> Option<(i64, Option<u8>)> {
        let on_a_panel = self.scenario.docs.contains_key(doc);
        let local = (self.forms.get(doc)).is_some_and(|form| form.get(FIELD).is_some());
        if !(on_a_panel && local) {
            return Some((t, None));
        }
        self.players_with(doc, |_, _, _| Vec::new());
        let players = self.scope_of(doc)?.actions.players.as_ref()?;
        players.pointer_at(t)
    }

    fn players_with(
        &mut self,
        doc: &str,
        act: impl FnOnce(&mut Players, &Value, i64) -> Vec<Wrote>,
    ) -> Vec<Wrote> {
        let now = self.now;
        let router =
            crate::hub::Planted::InputRead(crate::query::input_read::Twin::RouterLogsEveryKey);
        let planted = match self.scenario.planted == Some(router) {
            true => Some(deep_canvas_input::actions::PLANTED[8].to_owned()),
            false => self.scenario.module_planted.clone(),
        };
        let form = self.forms.get(doc).cloned();
        let (Some(form), Some(scope)) = (form, self.scope_of_mut(doc)) else {
            return Vec::new();
        };
        let viewer = &mut scope.actions;
        let specs = actions::controls(&form);
        if !(viewer.players.as_ref()).is_some_and(|players| players.plays(&specs, &form)) {
            let anew = Players::of(&form, planted.as_deref());
            viewer.players = Some(anew.taking_over(viewer.players.take()));
        }
        viewer
            .players
            .as_mut()
            .map_or_else(Vec::new, |players| act(players, &form, now))
    }

    pub(super) fn action_entries(
        &mut self,
        doc: &str,
        wrote: Vec<Wrote>,
        device: Option<Device>,
    ) -> Vec<Value> {
        let mut appended = Vec::new();
        let mut read = false;
        for wrote in wrote {
            let t = self.page_time(doc, wrote.t);
            let form = self.forms.get(doc);
            read |= wrote.control == SEAT
                || form.is_some_and(|form| crate::picks::read_by_logic(form, &wrote.control));
            if let (Some(device), Some(scope)) = (&device, self.scope_of_mut(doc)) {
                let written = (t, wrote.control.clone(), device.clone());
                scope.actions.devices.push(written);
            }
            let entry = Entry {
                t,
                seq: 0,
                control: wrote.control,
                value: wrote.value,
                samples: None,
                writer: Writer::You,
                serial: Some(wrote.serial),
                player: wrote.player,
                device: None,
            };
            appended.push(entry.to_json());
            self.tracks
                .entry(doc.to_string())
                .or_default()
                .append(entry);
        }
        let now = self.page_time(doc, self.now);
        match (appended.is_empty(), read) {
            (true, _) => {}
            (false, false) => self.replay(doc, now),
            (false, true) => {
                self.rebake(doc, now);
                let length = self.track_length(doc);
                if let Some(scope) = self.scope_of_mut(doc) {
                    scope.actions.baked = length;
                }
            }
        }
        appended
    }

    pub(super) fn actions_left(&mut self, panel: &str, cause: &str) -> Vec<Value> {
        let now = self.now;
        let Some(scope) = self.scopes.get_mut(panel) else {
            return Vec::new();
        };
        let doc = scope.doc.clone();
        let players = scope.actions.players.as_mut();
        let wrote = players.map_or_else(Vec::new, |players| players.left(cause, now));
        let wrote = self.planted_left(panel, wrote);
        self.action_entries(&doc, wrote, None)
    }

    fn planted_left(&mut self, panel: &str, wrote: Vec<Wrote>) -> Vec<Wrote> {
        let planted = |name: &&str| self.planted_as(name);
        let Some(name) = PLANTED[4..].iter().copied().find(planted) else {
            return wrote;
        };
        if name == PLANTED[8] {
            return self.at_next_vsync(panel, wrote, |_| true);
        }
        if wrote.is_empty() {
            return match name == PLANTED[6] {
                true => self.planted_ends(panel),
                false => wrote,
            };
        }
        if let Some(scope) = self.scopes.get_mut(panel) {
            let again = |w: &&Wrote| name != PLANTED[5] || w.value.get("release").is_some();
            scope.actions.planted_ends = wrote.iter().filter(again).cloned().collect();
        }
        match name == PLANTED[4] || name == PLANTED[7] {
            true => Vec::new(),
            false => wrote,
        }
    }

    fn planted_ends(&mut self, panel: &str) -> Vec<Wrote> {
        let t = self.now;
        let scope = self.scopes.get_mut(panel);
        let ends = scope.map(|scope| std::mem::take(&mut scope.actions.planted_ends));
        let ends = ends.unwrap_or_default().into_iter();
        ends.map(|w| Wrote { t, ..w }).collect()
    }

    pub(crate) fn planted_next_call(&mut self, at: i64) {
        if !self.planted_as(PLANTED[7]) {
            return;
        }
        self.now = at;
        let panels: Vec<String> = self.scopes.keys().cloned().collect();
        for panel in panels {
            let ends = self.planted_ends(&panel);
            if let Some(doc) = self.panel_doc(&panel) {
                self.action_entries(&doc, ends, None);
            }
        }
    }

    pub(super) fn pads_let_go(&mut self, panel: &str) -> Vec<Value> {
        let now = self.now;
        let Some(scope) = self.scopes.get_mut(panel) else {
            return Vec::new();
        };
        let doc = scope.doc.clone();
        let players = scope.actions.players.as_mut();
        let wrote = players.map_or_else(Vec::new, |players| players.let_go(now));
        self.action_entries(&doc, wrote, None)
    }

    fn by_frames(&self, panel: &str, wrote: Vec<Wrote>) -> Vec<Wrote> {
        match self.planted_as(PLANTED[3]) {
            true => self.at_next_vsync(panel, wrote, |w| w.value.get("release").is_some()),
            false => wrote,
        }
    }

    fn at_next_vsync(
        &self,
        panel: &str,
        wrote: Vec<Wrote>,
        moves: impl Fn(&Wrote) -> bool,
    ) -> Vec<Wrote> {
        let Some((_, display)) = self.placement.pacing(panel) else {
            return wrote;
        };
        let grid = display.grid();
        let framed = |w: Wrote| match moves(&w) {
            true => Wrote {
                t: grid.vsync_from(w.t),
                ..w
            },
            false => w,
        };
        wrote.into_iter().map(framed).collect()
    }

    pub(crate) fn action_input(
        &mut self,
        panel: &str,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Option<Value> {
        let raw = &g.action;
        let doc = self.panel_doc(panel)?;
        let (slot, by) = (raw.slot, serial as u32);
        let wrote = match (event, &raw.code, &raw.pad, raw.connected) {
            (Event::Key { .. }, Some(code), ..) => self.live_with(&doc, serial, |live, form, t| {
                live.key(form, code, !raw.up, t, by)
            }),
            (Event::Pad, _, Some(reading), _) => self.players_with(&doc, |players, form, t| {
                players.by_pad(form, slot, reading, t, by)
            }),
            (Event::Pad, _, None, Some(connected)) => {
                let told = |players: &mut Players, form: &Value, t: i64| match connected {
                    true => players.back(form, slot, t, by),
                    false => players.gone(slot, t, by),
                };
                let behind: Vec<String> = self.scopes.behind().map(|s| s.doc.clone()).collect();
                for doc in behind {
                    let wrote = self.players_with(&doc, told);
                    self.action_entries(&doc, wrote, None);
                }
                self.players_with(&doc, told)
            }
            _ => Vec::new(),
        };
        let wrote = self.by_frames(panel, wrote);
        let pad = matches!(event, Event::Pad);
        let let_go = raw.up && raw.code.is_some();
        if wrote.is_empty() && !pad && !let_go {
            return None;
        }
        let device = match pad {
            true => Device::Pad(raw.family.clone()),
            false => Device::Keys,
        };
        let appended = self.action_entries(&doc, wrote, Some(device));
        Some(self.taken(panel, serial, appended))
    }

    pub(super) fn let_go_elsewhere(&mut self, reached: Option<&str>, g: &Gesture, serial: u64) {
        let Some(code) = g
            .action
            .code
            .as_deref()
            .filter(|_| g.action.up && !g.synthetic)
        else {
            return;
        };
        for scope in self.scopes.behind() {
            let players = scope.actions.players.as_mut();
            players.map(|players| players.keys().let_go_elsewhere(code));
        }
        let others = (self.scopes.iter_mut()).filter(|(panel, _)| Some(panel.as_str()) != reached);
        let mut away = Vec::new();
        for (panel, scope) in others {
            if scope
                .actions
                .players
                .as_mut()
                .is_some_and(|players| players.keys().let_go_elsewhere(code))
            {
                away.push(panel.clone());
            }
        }
        if self.planted_as(PLANTED[1]) {
            for panel in away {
                self.back_in(&panel, g, serial);
            }
        }
    }

    pub(super) fn back_in(&mut self, panel: &str, g: &Gesture, serial: u64) {
        let dropped = self.planted_as(PLANTED[2]);
        let Some(doc) = self.panel_doc(panel).filter(|_| !g.synthetic && !dropped) else {
            return;
        };
        let now = self.now;
        let form = self.forms.get(&doc);
        let players = (self.scopes.get_mut(panel)).and_then(|s| s.actions.players.as_mut());
        let mut wrote = players.zip(form).map_or_else(Vec::new, |(players, form)| {
            let by = serial as u32;
            players.by_keys(form, now, by, |live, at| live.returned(at, by))
        });
        let returns = PLANTED[4..6].iter().any(|name| self.planted_as(name));
        if returns && self.card_asked().is_none() {
            wrote.extend(self.planted_ends(panel));
        }
        let back = self.action_entries(&doc, wrote, None);
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.actions.back = back;
        }
    }

    pub(super) fn written_back(&mut self, reply: &mut Value) {
        let back: Vec<Value> = (self.scopes.values_mut())
            .flat_map(|scope| std::mem::take(&mut scope.actions.back))
            .collect();
        if back.is_empty() || !reply.is_object() {
            return;
        }
        let own = reply["appended"].as_array().cloned().unwrap_or_default();
        reply["appended"] = json!([back, own].concat());
    }

    pub(crate) fn advance_actions(&mut self, at: i64) {
        let live = |s: &PanelScope| s.actions.players.is_some();
        let panels: Vec<String> = (self.scopes.iter())
            .filter(|(_, scope)| live(scope))
            .map(|(panel, _)| panel.clone())
            .collect();
        for panel in panels {
            let players = self
                .scopes
                .get_mut(&panel)
                .and_then(|s| s.actions.players.as_mut());
            let due = players.map_or_else(Vec::new, |players| players.due(at));
            if let Some(doc) = self.panel_doc(&panel).filter(|_| !due.is_empty()) {
                self.action_entries(&doc, due, None);
            }
        }
    }

    fn devices_of(&self, doc: &str) -> &[(i64, String, Device)] {
        self.scope_of(doc)
            .map_or(&[][..], |s| &s.actions.devices[..])
    }

    pub(crate) fn prompted(&self, doc: &str, form: &Value, t: i64) -> Option<Value> {
        let prompts = self.prompts_at(doc, form, t);
        (!prompts.is_empty()).then(|| {
            let mut out = form.clone();
            actions::write_prompts(&mut out, &prompts);
            out
        })
    }

    pub(crate) fn prompts_at(&self, doc: &str, form: &Value, t: i64) -> Vec<(String, String)> {
        let devices = self.devices_of(doc);
        let of = |control: &str| written_by(devices, control);
        actions::prompts_at(form, t, &self.scenario.keys.layout, &of)
    }

    fn prompt_texts_at(&mut self, doc: &str, track: &[Value], t: i64) -> Map<String, Value> {
        let asked = json!({"call": "eval", "doc": doc, "t": t, "texts": true, "track": track});
        let Some(Call::Eval(eval)) = asked.as_object().and_then(crate::call) else {
            return Map::new();
        };
        let reply = self.eval(&eval);
        reply["texts"].as_object().cloned().unwrap_or_default()
    }

    pub(crate) fn prompts_agree(
        &mut self,
        doc: &str,
        form: &Value,
        track: &[Value],
        prompts: &Map<String, Value>,
        steps: (i64, i64),
    ) -> Value {
        let blocked =
            |why: Value| json!({"kind": "prompt.agree", "verdict": "BLOCKED", "failures": [why]});
        if prompts.is_empty() {
            return blocked(
                json!({"code": "prompt.agree", "what": "prompt.agree reads the text items `prompts` names, each with its action, and the call names none"}),
            );
        }
        self.bake_for_actions(doc);
        let mut baked = form.clone();
        if let Err(issue) = self.inline_occurrences(&mut baked, track) {
            return blocked(issue.to_json());
        }
        let baked = Arc::new(baked);
        let kept = self.put_form(doc, Arc::clone(&baked));
        let layout = self.scenario.keys.layout.clone();
        let devices = self.devices_of(doc).to_vec();
        let of = |control: &str| written_by(&devices, control);
        let mut drawn = |t: i64| self.prompt_texts_at(doc, track, t);
        let failures = actions::agree(&baked, prompts, steps, &layout, &of, &mut drawn);
        if let Some(kept) = kept {
            self.put_form(doc, kept);
        }
        let now = self.now;
        self.replay(doc, now);
        let verdict = match failures.is_empty() {
            true => "PASS",
            false => "FAIL",
        };
        json!({"kind": "prompt.agree", "verdict": verdict, "failures": failures})
    }

    pub(crate) fn action_chords(&self) -> Vec<Value> {
        let mut out = Vec::new();
        for (doc, form) in &self.forms {
            for (control, fields) in entries_in(form.get("controls")) {
                if fields.get("kind").and_then(Value::as_str) != Some(actions::KIND) {
                    continue;
                }
                for (action, held) in entries_in(fields.get("actions")) {
                    for chord in elements_in(held.get("keys")).filter_map(Value::as_str) {
                        let label = chord_label(chord, &self.scenario.keys.layout);
                        out.push(json!({"doc": doc, "control": control, "action": action, "chord": chord, "label": label}));
                    }
                }
            }
        }
        out
    }

    pub(crate) fn bring_profile(&mut self, doc: &str, t: i64) {
        let (Some(dir), Some(form)) = (&self.scenario.keys.saves_dir, self.forms.get(doc)) else {
            return;
        };
        if self.track_length(doc) > 0 {
            return;
        }
        let Ok(Some(piece)) = self.logic_piece(form, &[]) else {
            return;
        };
        let Some(record) = deep_logic::profile::brought(&piece, dir) else {
            return;
        };
        let entry = Entry::new(0, PROFILE, record, Writer::You, None);
        self.append_entry(doc, entry);
        self.rebake(doc, t);
    }
}
