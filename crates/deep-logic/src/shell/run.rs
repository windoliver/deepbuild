//! A shell played a step at a time (Recipe: shell@1 game shell): one device input at most a step, the shell's rules,
//! the loaded level's own step while it plays, focus and prompts, and one row a step. A level is loaded as a piece,
//! with the newest carry record it accepts at its step 0; it steps only while it plays, so a pause holds its clock
//! and input at the step they reached.

use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;

use deep_canvas_input::ui::rect;
use deep_canvas_input::ui::scroll::Scroll;
use deep_canvas_marks::scene::Rgb;
use serde_json::{json, Map, Value};

use super::focus::{self, Box4};
use super::rules::{State, Then, PLAYING, QUIT};
use super::{level_words, Kind, Shell, PAUSE};
use crate::piece::{check_in, History, Piece};
use crate::play::{full, piece_of};
use crate::track::{Entry, Given};
use crate::world::{track_of, Record, World};
use crate::Planted;

/// What the replica gives the shell: each screen's evaluated boxes at a size, and frames drawn by the canvas.
pub trait Screens {
    /// Each item's evaluated box on the document shown at `size`, letterboxed, in the view's pixels.
    fn boxes(&mut self, doc: &Value, size: [f64; 2]) -> Result<BTreeMap<String, Box4>, Value>;
    /// The document drawn at `size` over the documents `under` it, bottom first, each veiled by every one drawn over it, all under a veil of the look's ground (0 to 1), kept as evidence: its sha256.
    fn frame(&mut self, under: &[Value], doc: &Value, size: [f64; 2], veil: f64) -> Option<String>;
    /// Frames kept by `frame`, as one recording: its sha256.
    fn recording(&mut self, frames: &[String]) -> Option<String>;
    fn texts(&mut self, doc: &Value, size: [f64; 2]) -> Result<BTreeMap<String, String>, Value>;
    fn colors(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<(Rgb, BTreeMap<String, Rgb>), Value>;
}

/// The replica's planted shells (`DEEP_DRIVE_PLANT`): a pause that lets the level's clock run; focus left on a control
/// that turns disabled; prompts that keep the keys' glyphs.
#[derive(Clone, Copy, Default)]
pub struct Plants {
    pub pause_runs_clock: bool,
    pub focus_stays_disabled: bool,
    pub prompts_keep_keys: bool,
    pub done_on_enter: bool,
    pub done_in_save: bool,
    pub setting_in_read_region: bool,
    pub focus_resets_on_back: bool,
    pub focus_escapes_modal: bool,
    pub never_loads_level: bool,
    pub focus_in_arrays: bool,
    pub opens_ninth_layer: bool,
}

/// One device input, as a journey or a replica gives it.
#[derive(Clone, Debug, PartialEq)]
pub enum Input {
    Key(String),
    Pad(String),
    Tap([f64; 2]),
    Drag(Vec<[f64; 2]>),
}

impl Input {
    pub fn device(&self) -> &'static str {
        match self {
            Input::Key(_) => "keys",
            Input::Pad(_) => "pad",
            Input::Tap(_) | Input::Drag(_) => "touch",
        }
    }
    pub fn json(&self) -> Value {
        match self {
            Input::Key(k) => json!({"key": k}),
            Input::Pad(p) => json!({"pad": p}),
            Input::Tap(p) => json!({"tap": p}),
            Input::Drag(d) => json!({"drag": d}),
        }
    }

    pub fn parse(v: &Value) -> Option<Input> {
        let point = |p: &Value| Some([p.get(0)?.as_f64()?, p.get(1)?.as_f64()?]);
        let text = |name: &str| Some(v.get(name)?.as_str()?.to_string());
        None.or_else(|| text("key").map(Input::Key))
            .or_else(|| text("pad").map(Input::Pad))
            .or_else(|| point(v.get("tap")?).map(Input::Tap))
            .or_else(|| {
                let points = v.get("drag")?.as_array()?.iter().map(point);
                points.collect::<Option<_>>().map(Input::Drag)
            })
    }
}

pub type Inputs = BTreeMap<i64, Input>;

pub fn inputs_of(list: &Value) -> Option<Inputs> {
    let step = |v: &Value| v.get("step")?.as_i64().filter(|k| *k >= 0);
    let each = |v: &Value| Some((step(v)?, Input::parse(v)?));
    list.as_array()?.iter().map(each).collect()
}

/// A level's action, as an actions control of its declares it: the control, the action's index there, its keys and
/// its pad buttons.
#[derive(Clone, Debug)]
pub struct Action {
    pub control: String,
    pub index: usize,
    pub name: String,
    pub keys: Vec<String>,
    pub pad: Vec<String>,
}

/// A loaded level: its piece and world, the steps it has run, and how a device reaches its actions.
pub struct LevelRun {
    pub index: usize,
    piece: Rc<Piece>,
    world: World,
    rec: Record,
    step: i64,
    pub steps: i64,
    ids: Vec<String>,
    pub actions: Vec<Action>,
    /// Touch zones in the view's pixels: the action each writes and its box.
    pub zones: Vec<(String, Box4)>,
    pending: Vec<(String, f64)>,
    given: Vec<(String, usize, f64)>,
    hides_settings: bool,
}

impl LevelRun {
    pub fn given_track(&self) -> Value {
        json!({"level": self.index, "entries": self.track(), "steps": self.steps})
    }

    pub fn track(&self) -> Vec<Value> {
        self.world
            .entries()
            .iter()
            .filter(|e| !(self.hides_settings && e.control.starts_with("settings.")))
            .map(Entry::to_json)
            .collect()
    }

    fn hash(&mut self) -> String {
        full(&self.world.deep_hashes(), &self.ids)
    }

    pub fn shown_at(&self) -> i64 {
        (self.steps - 1).max(0) * self.step
    }

    pub fn drawn(&self) -> Map<String, Value> {
        self.world.drawn(self.shown_at())
    }

    /// Every array of the level's logic items now, by `<item>.<array>`.
    pub fn values(&self) -> Map<String, Value> {
        let mut out = Map::new();
        for (i, item) in self.piece.items.iter().enumerate() {
            for w in &item.writes {
                if let Some(v) = self.world.array(i, &w.name) {
                    out.insert(format!("{}.{}", item.id, w.name), Value::Array(v));
                }
            }
        }
        out
    }

    fn truthy(&self, (item, array): &(String, String)) -> bool {
        let Some(i) = self.piece.items.iter().position(|it| &it.id == item) else {
            return false;
        };
        self.world.array(i, array).is_some_and(|a| {
            a.iter()
                .any(|v| v.as_f64().is_some_and(|x| x != 0.0) || v.as_bool() == Some(true))
        })
    }
}

/// The play: the shell's state and its level, the screen's focus, and the rows so far.
pub struct Run<'a> {
    pub shell: &'a Shell,
    stored: &'a dyn Fn(&str) -> Option<Vec<u8>>,
    pub screens: &'a mut dyn Screens,
    pub plants: Plants,
    pub size: [f64; 2],
    pub state: State,
    pub level: Option<LevelRun>,
    pub transition: i64,
    pub step: i64,
    pub screen_step: i64,
    pub focus: Option<usize>,
    pub engaged: bool,
    pub device: Option<&'static str>,
    boxes: BTreeMap<usize, BTreeMap<String, Box4>>,
    /// Each carry record the shell wrote: the level that gave it, its step, its hash and the record.
    pub records: Vec<(usize, i64, String, Value)>,
    pub entered: Vec<Value>,
    pub carry: Vec<Value>,
    pub rows: Vec<Value>,
    pub track: Vec<Value>,
    pub from: Option<String>,
    pub control: Option<String>,
    pub keep_frames: bool,
    pub frames: Vec<String>,
    /// The document the last frame outside a transition drew, which a fade draws out of.
    drawn: Option<Shown>,
    pub keeper: super::profile::Keeper,
    pub tracks: Vec<Value>,
    pub completions: Vec<Value>,
    offsets: BTreeMap<(usize, String), [f64; 2]>,
    escaped: Option<(usize, usize)>,
    pub refusals: Vec<Value>,
    pub live: bool,
}

#[derive(Clone)]
pub enum Shown {
    Screens(Vec<Value>, Value),
    Level(usize),
}

const STEP: i64 = 705_600_000 / 60;
const MENU_KEYS: [&str; 9] = [
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Tab",
    "Shift+Tab",
    "Enter",
    "Space",
    "Escape",
];

impl<'a> Run<'a> {
    pub fn new(
        shell: &'a Shell,
        stored: &'a dyn Fn(&str) -> Option<Vec<u8>>,
        screens: &'a mut dyn Screens,
        plants: Plants,
        size: [f64; 2],
    ) -> Run<'a> {
        Run {
            state: State::new(shell),
            shell,
            stored,
            screens,
            plants,
            size,
            level: None,
            transition: 0,
            step: 0,
            screen_step: 0,
            focus: None,
            engaged: false,
            device: None,
            boxes: BTreeMap::new(),
            records: Vec::new(),
            entered: Vec::new(),
            carry: Vec::new(),
            rows: Vec::new(),
            track: Vec::new(),
            from: None,
            control: None,
            keep_frames: false,
            frames: Vec::new(),
            drawn: None,
            keeper: super::profile::Keeper::new(&Value::Null, plants.done_in_save),
            tracks: Vec::new(),
            completions: Vec::new(),
            offsets: BTreeMap::new(),
            escaped: None,
            refusals: Vec::new(),
            live: false,
        }
    }

    pub fn again(self) -> Run<'a> {
        let live = self.live;
        let mut run = Run::new(
            self.shell,
            self.stored,
            self.screens,
            self.plants,
            self.size,
        );
        run.live = live;
        run
    }

    pub fn arrays(&self) -> Vec<(&'static str, Value)> {
        let mut arrays = self.state.arrays();
        if self.plants.focus_in_arrays {
            let focused = self.focus.map_or(-1, |f| f as i64);
            arrays.push(("focus", json!([focused])));
        }
        arrays
    }

    /// A fresh shell, as at the start, keeping the rows and evidence so far, and the viewer's device; focus is kept
    /// when the title was already shown, since the view didn't change.
    pub fn reset(&mut self) {
        let same = self.state.screen == super::TITLE && self.transition == 0;
        self.state = State::new(self.shell);
        self.level = None;
        self.transition = 0;
        self.screen_step = 0;
        if !same {
            self.focus = None;
            self.engaged = false;
        }
        self.offsets.clear();
        self.escaped = None;
        self.records.clear();
    }

    /// The shown screen's index, or none while a level plays.
    pub fn shown(&self) -> Option<usize> {
        (self.state.screen >= 0).then_some(self.state.screen as usize)
    }

    /// The shown screen's items' boxes at the run's size, evaluated once per screen.
    pub fn items(&mut self, s: usize) -> Result<BTreeMap<String, Box4>, Value> {
        if let Some(b) = self.boxes.get(&s) {
            return Ok(b.clone());
        }
        let doc = self.prompted(s);
        let b = self.screens.boxes(&doc, self.size)?;
        self.boxes.insert(s, b.clone());
        Ok(b)
    }

    pub fn control_boxes(&mut self, s: usize) -> Vec<Option<Box4>> {
        let items = self.items(s).unwrap_or_default();
        let shell = self.shell;
        let depth = (self.shown() == Some(s)).then(|| self.state.depth());
        shell.screens[s]
            .controls
            .iter()
            .map(|c| {
                let at = items.get(&c.item).copied();
                let Some(row) = c.row else { return at };
                let o = depth.map_or([0.0, 0.0], |d| self.offset(d, &c.item));
                row_box(&self.list(s, &c.item)?, &at?, o, row)
            })
            .collect()
    }

    fn list(&self, s: usize, item: &str) -> Option<Scroll> {
        Scroll::of(
            self.shell.screens[s]
                .doc
                .pointer(&format!("/items/{item}/params"))?,
        )
    }

    fn offset(&self, depth: usize, item: &str) -> [f64; 2] {
        self.offsets
            .get(&(depth, item.to_string()))
            .copied()
            .unwrap_or([0.0, 0.0])
    }

    fn scroll(&mut self, s: usize, from: [f64; 2], to: [f64; 2]) {
        let items = self.items(s).unwrap_or_default();
        let depth = self.state.depth();
        let lists: Vec<String> = self.shell.screens[s]
            .controls
            .iter()
            .filter(|c| c.row.is_some())
            .map(|c| c.item.clone())
            .collect();
        for item in lists {
            let (Some(list), Some(at)) = (self.list(s, &item), items.get(&item)) else {
                continue;
            };
            if !inside(at, from) {
                continue;
            }
            let (_, ky) = scale(list.frame, at);
            let o = self.offset(depth, &item);
            let moved = list.clamp([o[0], o[1] - (to[1] - from[1]) / ky]);
            self.offsets.insert((depth, item), moved);
            return;
        }
    }

    fn follow(&mut self) {
        let (Some(s), Some(f)) = (self.shown(), self.focus) else {
            return;
        };
        let c = &self.shell.screens[s].controls[f];
        let (Some(row), Some(list)) = (c.row, self.list(s, &c.item)) else {
            return;
        };
        let key = (self.state.depth(), c.item.clone());
        let o = self.offset(key.0, &key.1);
        self.offsets.insert(key, list.followed(o, row));
    }

    pub fn row_reach(&mut self, s: usize, i: usize) -> Option<([f64; 2], [f64; 2], Box4, f64)> {
        let c = self.shell.screens[s].controls[i].clone();
        let row = c.row?;
        let list = self.list(s, &c.item)?;
        let at = *self.items(s).ok()?.get(&c.item)?;
        let o = self.offset(self.state.depth(), &c.item);
        Some((o, list.followed(o, row), at, scale(list.frame, &at).1))
    }

    /// Whether each control of screen `s` is enabled now, by its `enabled` expression over the shell's arrays.
    pub fn enabled(&self, s: usize) -> Vec<bool> {
        self.shell.screens[s]
            .controls
            .iter()
            .map(|c| c.enabled.as_ref().is_none_or(|e| self.truth(e)))
            .collect()
    }

    fn truth(&self, text: &str) -> bool {
        // `<shell ID>.<array>` and `<shell ID>.<array>[i]` become variables bound to the arrays' values.
        let prefix = format!("{}.", self.shell.id);
        let arrays: BTreeMap<&str, Value> = self.state.arrays().into_iter().collect();
        let mut out = String::new();
        let mut values = Vec::new();
        let mut rest = text;
        while let Some(at) = rest.find(&prefix) {
            out.push_str(&rest[..at]);
            let after = &rest[at + prefix.len()..];
            let name_len = after
                .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
                .unwrap_or(after.len());
            let name = &after[..name_len];
            let mut tail = &after[name_len..];
            let mut index = 0usize;
            if let Some(t) = tail.strip_prefix('[') {
                if let Some(close) = t.find(']') {
                    index = t[..close].trim().parse().unwrap_or(0);
                    tail = &t[close + 1..];
                }
            }
            let v = arrays
                .get(name)
                .and_then(|a| a.get(index))
                .map_or(0.0, |v| {
                    v.as_f64()
                        .unwrap_or(if v.as_bool() == Some(true) { 1.0 } else { 0.0 })
                });
            out.push_str(&format!("v{}", values.len()));
            values.push(v);
            rest = tail;
        }
        out.push_str(rest);
        match deep_canvas::expr::Expr::compile(&out, &deep_canvas::expr::Nothing, 4096) {
            Ok(e) => {
                let vars: Vec<f64> = e
                    .vars
                    .iter()
                    .map(|n| {
                        n.strip_prefix('v')
                            .and_then(|i| i.parse::<usize>().ok())
                            .and_then(|i| values.get(i).copied())
                            .unwrap_or(0.0)
                    })
                    .collect();
                let x = e.eval_num(&vars);
                x.is_finite() && x != 0.0
            }
            Err(_) => out.trim() == "true",
        }
    }

    pub fn order(&mut self, s: usize) -> Vec<usize> {
        let items = self.items(s).unwrap_or_default();
        let screen = &self.shell.screens[s];
        let boxes: Vec<Option<Box4>> = screen
            .controls
            .iter()
            .map(|c| items.get(&c.item).copied())
            .collect();
        let mut order = focus::order(screen, &boxes);
        let mut lists: Vec<&str> = screen
            .controls
            .iter()
            .filter(|c| c.row.is_some())
            .map(|c| c.item.as_str())
            .collect();
        lists.dedup();
        for list in lists {
            let at: Vec<usize> = (0..order.len())
                .filter(|k| {
                    let c = &screen.controls[order[*k]];
                    c.row.is_some() && c.item == list
                })
                .collect();
            let mut rows: Vec<usize> = at.iter().map(|k| order[*k]).collect();
            rows.sort_by_key(|i| screen.controls[*i].row);
            for (k, i) in at.into_iter().zip(rows) {
                order[k] = i;
            }
        }
        order
    }

    /// A control's value now: a slider's or a choice's from the setting it sets, else none.
    pub fn value(&self, c: &super::Control) -> f64 {
        let Some(super::Does::Set(f)) = &c.does else {
            return c.range[0];
        };
        match f.split_once('.') {
            None if f == "text_size" => match c.kind {
                Kind::Choice => self
                    .shell
                    .settings
                    .text_size
                    .iter()
                    .position(|t| *t as i32 == self.state.text_size)
                    .unwrap_or(0) as f64,
                _ => f64::from(self.state.text_size),
            },
            None => f64::from(u8::from(self.state.reduced_motion)),
            Some(("volume", bus)) => self
                .shell
                .settings
                .volume
                .iter()
                .position(|(b, _)| b == bus)
                .map_or(0.0, |i| self.state.volume[i]),
            Some(("toggle", a)) => self
                .shell
                .settings
                .toggle
                .iter()
                .position(|t| t == a)
                .map_or(0.0, |i| f64::from(u8::from(self.state.toggle[i]))),
            Some(("custom", n)) => self.shell.custom(n).map_or(0.0, |i| {
                let now = self.state.custom[i];
                match c.kind {
                    Kind::Choice => c
                        .options
                        .iter()
                        .position(|o| o.as_f64() == Some(now))
                        .unwrap_or(0) as f64,
                    _ => now,
                }
            }),
            _ => 0.0,
        }
    }

    fn write(&mut self, entry: Value) {
        let mut e = entry;
        e["step"] = json!(self.step);
        e["device"] = json!(self.device);
        self.track.push(e);
    }

    fn activate(&mut self, s: usize, i: usize, value: Option<f64>) -> Then {
        let c = self.shell.screens[s].controls[i].clone();
        self.write(json!({"shell": {"control": c.id, "value": value}}));
        let then = self.state.activate(self.shell, &c, i, value);
        if let Then::Refused(to) = then {
            if self.plants.opens_ninth_layer {
                self.state.focus_stack.extend([-1, -1]);
                return self.state.activate(self.shell, &c, i, value);
            }
            let (screen, modal) = (&self.shell.screens[s].name, &self.shell.screens[to].name);
            self.refusals.push(json!({"code": "ui.modal_depth", "step": self.step, "screen": screen,
                "control": c.id, "modal": modal,
                "message": format!("on the {screen} screen at step {}, {} would open {modal} as a ninth nested modal layer, past {}", self.step, c.id, super::LAYERS)}));
            return Then::Nothing;
        }
        then
    }

    fn under(&mut self) -> Option<(usize, usize)> {
        let d = self.state.depth();
        let b = usize::try_from(*self.state.focus_stack.get(d.checked_sub(1)? * 2)?).ok()?;
        let order = self.order(b);
        let enabled = self.enabled(b);
        Some((b, focus::step(&order, &enabled, None, true)?))
    }

    /// One input, applied at this step.
    fn input(&mut self, input: &Input) -> Then {
        self.device = Some(input.device());
        if self.transition > 0 || self.state.screen == QUIT {
            return Then::Nothing;
        }
        let Some(s) = self.shown() else {
            return self.level_input(input);
        };
        match input {
            Input::Key(k) | Input::Pad(k) => {
                let key = match (input, k.as_str()) {
                    (Input::Pad(_), "up")
                    | (Input::Key(_), "ArrowUp")
                    | (Input::Key(_), "Shift+Tab") => "up",
                    (Input::Pad(_), "down")
                    | (Input::Key(_), "ArrowDown")
                    | (Input::Key(_), "Tab") => "down",
                    (Input::Pad(_), "left") | (Input::Key(_), "ArrowLeft") => "left",
                    (Input::Pad(_), "right") | (Input::Key(_), "ArrowRight") => "right",
                    (Input::Pad(_), "south")
                    | (Input::Key(_), "Enter")
                    | (Input::Key(_), "Space")
                    | (Input::Key(_), " ") => "confirm",
                    (Input::Pad(_), "east") | (Input::Key(_), "Escape") => "back",
                    (Input::Pad(p), _) if self.shell.pause.pad.contains(p) => "pause",
                    _ => "",
                };
                if key == "back" {
                    self.write(json!({"shell": "back"}));
                    return self.state.back(self.shell);
                }
                if key == "pause" {
                    if s == PAUSE as usize && self.state.level >= 0 {
                        self.write(json!({"shell": "pause"}));
                        self.state.pause_input();
                    }
                    return Then::Nothing;
                }
                let order = self.order(s);
                let enabled = self.enabled(s);
                if self.escaped.take().is_none()
                    && !self.engaged
                    && self.plants.focus_escapes_modal
                    && matches!(input, Input::Pad(_))
                    && self.state.depth() > 0
                {
                    self.escaped = self.under();
                    return Then::Nothing;
                }
                if !self.engaged {
                    self.engaged = true;
                    self.focus = focus::step(&order, &enabled, None, true);
                    return Then::Nothing;
                }
                let on = self.focus.map(|f| self.shell.screens[s].controls[f].kind);
                match (key, on) {
                    ("up", _) => self.focus = focus::step(&order, &enabled, self.focus, false),
                    ("down", _) => self.focus = focus::step(&order, &enabled, self.focus, true),
                    ("left" | "right", Some(Kind::Slider)) => {
                        let f = self.focus.expect("a focused slider");
                        let c = &self.shell.screens[s].controls[f];
                        let d = if key == "right" {
                            c.increment
                        } else {
                            -c.increment
                        };
                        let v = (self.value(c) + d).clamp(c.range[0], c.range[1]);
                        return self.activate(s, f, Some(v));
                    }
                    ("left" | "right", Some(Kind::Choice)) => {
                        let f = self.focus.expect("a focused choice");
                        let c = &self.shell.screens[s].controls[f];
                        let n = c.options.len().max(1) as f64;
                        let v = (self.value(c) + if key == "right" { 1.0 } else { -1.0 })
                            .clamp(0.0, n - 1.0);
                        return self.activate(s, f, Some(v));
                    }
                    ("left" | "right", Some(Kind::DragAlong)) => {}
                    ("left", _) => self.focus = focus::step(&order, &enabled, self.focus, false),
                    ("right", _) => self.focus = focus::step(&order, &enabled, self.focus, true),
                    ("confirm", Some(Kind::Press | Kind::Toggle)) => {
                        let f = self.focus.expect("a focused control");
                        if enabled[f] {
                            return self.activate(s, f, None);
                        }
                    }
                    _ => {}
                }
                Then::Nothing
            }
            Input::Tap(p) => {
                let boxes = self.control_boxes(s);
                let enabled = self.enabled(s);
                let hit = (0..boxes.len())
                    .rev()
                    .find(|i| enabled[*i] && boxes[*i].is_some_and(|b| inside(&b, *p)));
                let Some(i) = hit else { return Then::Nothing };
                let c = self.shell.screens[s].controls[i].clone();
                let b = boxes[i].expect("a hit box");
                match c.kind {
                    Kind::Press | Kind::Toggle => self.activate(s, i, None),
                    Kind::Slider => self.activate(s, i, Some(along(&c, &b, p[0]))),
                    Kind::Choice => {
                        let n = c.options.len().max(1);
                        let k = (((p[0] - b[0]) / b[2]).clamp(0.0, 0.999_999) * n as f64).floor();
                        self.activate(s, i, Some(k))
                    }
                    Kind::DragAlong => Then::Nothing,
                }
            }
            Input::Drag(points) => {
                let (Some(first), Some(last)) = (points.first(), points.last()) else {
                    return Then::Nothing;
                };
                let boxes = self.control_boxes(s);
                let enabled = self.enabled(s);
                let hit = (0..boxes.len())
                    .rev()
                    .find(|i| enabled[*i] && boxes[*i].is_some_and(|b| inside(&b, *first)));
                if let Some(i) = hit {
                    let c = self.shell.screens[s].controls[i].clone();
                    if matches!(c.kind, Kind::Slider | Kind::DragAlong) {
                        let b = boxes[i].expect("a hit box");
                        return self.activate(s, i, Some(along(&c, &b, last[0])));
                    }
                }
                self.scroll(s, *first, *last);
                Then::Nothing
            }
        }
    }

    /// An input while a level plays: the pause input, or one of the level's actions as its entry at its next step.
    fn level_input(&mut self, input: &Input) -> Then {
        let pause = match input {
            Input::Key(k) => self.shell.pause.keys.contains(k) || k == "Escape",
            Input::Pad(p) => self.shell.pause.pad.contains(p) || p == "east",
            Input::Tap(p) => inside(&self.pause_button(), *p),
            Input::Drag(_) => false,
        };
        if pause {
            self.write(json!({"shell": "pause"}));
            self.state.pause_input();
            return Then::Nothing;
        }
        let Some(level) = self.level.as_mut() else {
            return Then::Nothing;
        };
        let action = match input {
            Input::Key(k) => level.actions.iter().find(|a| a.keys.contains(k)),
            Input::Pad(p) => level.actions.iter().find(|a| a.pad.contains(p)),
            Input::Tap(p) => level
                .zones
                .iter()
                .find(|(_, b)| inside(b, *p))
                .and_then(|(a, _)| level.actions.iter().find(|x| &x.name == a)),
            Input::Drag(_) => None,
        };
        if let Some(a) = action.cloned() {
            level.pending.push((a.control, a.index as f64));
        }
        Then::Nothing
    }

    /// The touch button the shell draws over a level, in the view's pixels.
    pub fn pause_button(&self) -> Box4 {
        let s = self.shell.pause.size;
        let m = 16.0;
        let x = if self.shell.pause.corner == "top_left" {
            m
        } else {
            self.size[0] - m - s
        };
        [x, m, s, s]
    }

    fn load(&mut self, l: usize) -> Result<(), Value> {
        let doc = &self.shell.levels[l].doc;
        let words = level_words(&self.shell.levels, l);
        let form = piece_of(doc).ok_or_else(|| {
            super::refused(
                "shell.screen",
                format!("{words}'s document has no logic item"),
                json!({"level": l}),
            )
        })?;
        let piece = Rc::new(
            check_in(
                &form,
                &Planted::default(),
                &mut History::new(),
                self.stored,
                &[],
            )
            .map_err(|r| {
                super::refused(
                    r.0.get("code").and_then(Value::as_str).unwrap_or("refused"),
                    format!(
                        "{words}: {}",
                        r.0.get("what").map_or_else(
                            || r.0.to_string(),
                            |w| w.as_str().map_or_else(|| w.to_string(), str::to_string)
                        )
                    ),
                    json!({"level": l, "refusal": r.0}),
                )
            })?,
        );
        // The newest carry record the level accepts enters its track at step 0, by hash.
        let taken = self
            .records
            .iter()
            .rev()
            .find(|(_, _, _, r)| {
                piece.items.iter().any(|i| i.carry_in.is_some())
                    && crate::carry::differs(&piece, r).is_empty()
            })
            .cloned();
        let mut entries: Vec<Entry> = taken
            .iter()
            .map(|(_, _, h, r)| crate::carry::entry(h, r))
            .collect();
        let mut given: Vec<(String, usize, f64)> = Vec::new();
        for item in &piece.items {
            for (name, _) in &item.settings {
                let Some(i) = self.shell.custom(name) else {
                    continue;
                };
                if given.iter().any(|(n, _, _)| n == name) {
                    continue;
                }
                given.push((name.clone(), i, self.state.custom[i]));
            }
        }
        for (name, _, v) in &given {
            entries.push(setting_entry(name, 0, 0, *v));
        }
        let mut rec = Record::default();
        let world = World::new(
            piece.clone(),
            track_of(&entries),
            false,
            Planted::default(),
            &mut rec,
            None,
        )
        .map_err(|e| super::refused("refused", format!("{words}: {e:?}"), json!({"level": l})))?;
        let step = piece.items.first().map_or(STEP, |i| i.step);
        let ids = piece.items.iter().map(|i| i.id.clone()).collect();
        let actions = actions_of(doc);
        let zones = zones_of(doc, self.size);
        self.entered.push(
            json!({"level": l, "step": self.step, "carry": taken.as_ref().map(|t| t.2.clone()),
                                 "arrays": taken.as_ref().map(|t| t.3["arrays"].clone())}),
        );
        self.level = Some(LevelRun {
            index: l,
            piece,
            world,
            rec,
            step,
            steps: 0,
            ids,
            actions,
            zones,
            pending: Vec::new(),
            given,
            hides_settings: self.plants.setting_in_read_region,
        });
        Ok(())
    }

    /// The level's one step: its pending entries stamped at it, then its run; its done or lost after it.
    fn level_step(&mut self) -> Result<(), Value> {
        let Some(level) = self.level.as_mut() else {
            return Ok(());
        };
        let k = level.steps;
        for (name, i, last) in &mut level.given {
            let now = self.state.custom[*i];
            if now != *last {
                let key = crate::piece::setting_read(name);
                let seq = level.world.track.get(&key).map_or(0, Vec::len) as u32;
                level
                    .world
                    .append(setting_entry(name, k * level.step, seq, now))
                    .map_err(
                        |e| json!({"ok": false, "code": "refused", "what": format!("{e:?}")}),
                    )?;
                *last = now;
            }
        }
        for (control, value) in std::mem::take(&mut level.pending) {
            let seq = level.world.track.get(&control).map_or(0, Vec::len) as u32;
            level
                .world
                .append(Entry {
                    t: k * level.step,
                    seq,
                    control,
                    value: Given::Number(value),
                    writer: "you".into(),
                    player: 1,
                    as_of: None,
                    arrived: 0,
                })
                .map_err(|e| json!({"ok": false, "code": "refused", "what": format!("{e:?}")}))?;
        }
        level.world.run_through(k * level.step, &mut level.rec);
        level.rec.steps.clear();
        level.rec.wholes.clear();
        level.rec.ranges.clear();
        level.rec.fuel.clear();
        level.steps += 1;
        if let Some(trap) = level.world.failed().first() {
            return Err(
                json!({"ok": false, "code": "logic.trap", "what": format!("{} trapped at its step {k}: {trap}", level_words(&self.shell.levels, level.index))}),
            );
        }
        if k == 0 {
            if let Some(e) = self.entered.last_mut() {
                e["values"] = Value::Object(level.values());
            }
        }
        let def = &self.shell.levels[level.index];
        if level.truthy(&def.done) {
            // The giving item's carry record, from this step's state, as if its request were 1 here.
            let record = crate::carry::record_now(&level.world, k);
            if let Some((hash, record)) = record {
                self.carry.push(json!({"level": level.index, "step": k, "sha256": hash, "arrays": record["arrays"]}));
                self.records.push((level.index, k, hash, record));
            }
            self.completions
                .push(json!({"level": level.index, "step": self.step}));
            self.state.completed();
            self.unload();
            self.change();
        } else if def.lost.as_ref().is_some_and(|l| level.truthy(l)) {
            self.state.lost();
            self.unload();
            self.change();
        }
        Ok(())
    }

    fn unload(&mut self) {
        if let Some(l) = self.level.take() {
            self.tracks.push(l.given_track());
        }
    }

    /// A screen changed: its transition starts, and focus starts over.
    fn change(&mut self) {
        self.transition = self.shell.transition;
        self.screen_step = 0;
        self.focus = None;
        self.engaged = false;
        self.offsets.clear();
        self.escaped = None;
    }

    fn layer(&mut self, opener: Option<usize>) {
        self.transition = 0;
        self.screen_step = 0;
        self.escaped = None;
        let depth = self.state.depth();
        self.offsets.retain(|(d, _), _| *d <= depth);
        self.engaged = opener.is_some();
        self.focus = match (opener, self.shown()) {
            (Some(_), Some(s)) if self.plants.focus_resets_on_back => {
                let order = self.order(s);
                let enabled = self.enabled(s);
                focus::step(&order, &enabled, None, true)
            }
            (Some(c), _) => Some(c),
            (None, _) => None,
        };
    }

    /// One step: the input, the rules, the level's step while it plays, focus settled, and the step's row.
    pub fn tick(&mut self, input: Option<&Input>) -> Result<(), Value> {
        let before = (self.state.screen, self.state.paused);
        if self.live && (input.is_some() || self.shown().is_none()) {
            self.view();
        }
        let then = match input {
            Some(i) => self.input(i),
            None => Then::Nothing,
        };
        let mut layered = None;
        match then {
            Then::Load(l) => {
                if !self.plants.never_loads_level {
                    self.load(l)?;
                }
                if self.plants.done_on_enter {
                    self.state.done[l] = true;
                }
            }
            Then::Leave => self.unload(),
            Then::Opened => layered = Some(None),
            Then::Closed(c) => layered = Some(Some(c)),
            Then::Nothing | Then::Refused(_) => {}
        }
        if self.state.level < 0 {
            self.unload();
        }
        if let Some(opener) = layered {
            self.layer(opener);
        } else if (self.state.screen, self.state.paused) != before {
            let resumed = before.0 == PAUSE && self.state.screen == PLAYING;
            self.change();
            if resumed {
                self.transition = 0;
            }
        } else if self.transition > 0 {
            self.transition -= 1;
        } else {
            self.screen_step += 1;
        }
        let plays = self.state.screen == PLAYING && self.transition == 0;
        let runs =
            self.level.is_some() && (plays || (self.plants.pause_runs_clock && self.state.paused));
        if runs {
            self.level_step()?;
        }
        if let Some(s) = self.shown() {
            let enabled = self.enabled(s);
            if !self.plants.focus_stays_disabled {
                let order = self.order(s);
                self.focus = focus::settle(&order, &enabled, self.focus);
            }
            self.follow();
        }
        self.keeper.keep(self.shell, &self.state, self.step);
        self.row();
        if self.keep_frames {
            self.keep_frame();
        }
        self.step += 1;
        Ok(())
    }

    pub fn play_inputs(&mut self, inputs: &Inputs, steps: i64) -> Result<(), Value> {
        while self.step < steps {
            self.tick(inputs.get(&self.step))?;
        }
        Ok(())
    }

    pub fn keys_read(&self) -> BTreeSet<String> {
        let levels = self.shell.levels.iter().flat_map(|l| actions_of(&l.doc));
        (MENU_KEYS.iter().map(ToString::to_string))
            .chain(self.shell.pause.keys.iter().cloned())
            .chain(levels.flat_map(|a| a.keys))
            .collect()
    }

    pub fn focus_rests_at_the_end(&mut self, back: bool) -> bool {
        let Some(s) = self.shown() else {
            let mut actions = self.level.iter().flat_map(|l| &l.actions);
            return !actions.any(|a| a.keys.iter().any(|k| k == "Tab"));
        };
        let enabled = self.enabled(s);
        let mut order = self.order(s);
        order.retain(|i| enabled[*i]);
        let end = if back { order.first() } else { order.last() };
        self.focus.is_some() && self.focus.as_ref() == end
    }

    /// The glyph a prompt shows now (Recipe: shell@1 game shell: Glyphs).
    pub fn glyph(&self, action: &str) -> &'static str {
        let device = if self.plants.prompts_keep_keys {
            "keys"
        } else {
            self.device.unwrap_or("keys")
        };
        glyph(device, action)
    }

    fn row(&mut self) {
        let level_hash = self.level.as_mut().map(LevelRun::hash);
        let held = self.level.as_ref().filter(|_| !self.live);
        let values = held.map(LevelRun::values);
        let hash = super::rules::hash(&self.arrays(), level_hash.as_deref());
        let shown = self.shown();
        let (focus, enabled, prompts) = match shown {
            Some(s) => {
                let screen = &self.shell.screens[s];
                let en = self.enabled(s);
                let enabled: Vec<&str> = screen
                    .controls
                    .iter()
                    .zip(&en)
                    .filter(|(_, e)| **e)
                    .map(|(c, _)| c.id.as_str())
                    .collect();
                let prompts: Map<String, Value> = screen
                    .prompts
                    .iter()
                    .map(|p| (p.item.clone(), json!(self.glyph(&p.action))))
                    .collect();
                (
                    self.focus.map(|f| screen.controls[f].id.clone()),
                    json!(enabled),
                    prompts,
                )
            }
            None => (None, json!([]), Map::new()),
        };
        let name = |s: i32| {
            usize::try_from(s)
                .ok()
                .map(|s| self.shell.screens[s].name.clone())
        };
        let layers: Vec<String> = self.state.layers().into_iter().filter_map(name).collect();
        let stack: Vec<Value> = self.state.focus_stack[..self.state.depth() * 2]
            .chunks(2)
            .map(|p| {
                let s = p[0].max(0) as usize;
                let control = self.shell.screens[s]
                    .controls
                    .get(p[1].max(0) as usize)
                    .map(|c| c.id.clone());
                json!({"screen": self.shell.screens[s].name, "control": control})
            })
            .collect();
        let (focus, focus_screen) = match self.escaped {
            Some((b, i)) => (
                Some(self.shell.screens[b].controls[i].id.clone()),
                Some(self.shell.screens[b].name.clone()),
            ),
            None => (
                focus.clone(),
                focus
                    .as_ref()
                    .and(shown)
                    .map(|s| self.shell.screens[s].name.clone()),
            ),
        };
        let mut row = json!({
            "step": self.step,
            "screen": shown.map(|s| self.shell.screens[s].name.clone()),
            "level": self.state.level,
            "level_step": self.level.as_ref().map_or(0, |l| l.steps),
            "paused": self.state.paused,
            "unlocked": self.state.unlocked,
            "done": self.state.done,
            "custom": self.state.custom,
            "values": values,
            "level_hash": level_hash,
            "focus": focus,
            "focus_screen": focus_screen,
            "layers": layers,
            "focus_stack": stack,
            "enabled": enabled,
            "prompts": prompts,
            "device": self.device,
            "hash": hash,
            "transition": self.transition,
            "screen_step": self.screen_step,
        });
        if self.state.screen == QUIT {
            row["quit"] = json!(true);
        }
        if let Some(f) = &self.from {
            row["from"] = json!(f);
        }
        if let Some(c) = &self.control {
            row["control"] = json!(c);
        }
        self.rows.push(row);
    }

    /// This step's frame: what's shown, or during a fade the screen it leaves going out under the look's ground in
    /// the first half and the one it enters coming in over the second.
    fn keep_frame(&mut self) {
        let Some((shown, veil)) = self.view() else {
            return;
        };
        let (under, doc) = match shown {
            Shown::Screens(under, doc) => (under, doc),
            Shown::Level(l) => (Vec::new(), self.shell.levels[l].doc.clone()),
        };
        if let Some(sha) = self.screens.frame(&under, &doc, self.size, veil) {
            self.frames.push(sha);
        }
    }

    pub fn view(&mut self) -> Option<(Shown, f64)> {
        let shown = match (self.shown(), self.level.as_ref()) {
            (Some(s), _) => {
                let (under, doc) = self.stacked(s);
                Shown::Screens(under, doc)
            }
            (None, Some(l)) => Shown::Level(l.index),
            _ => return None,
        };
        let total = self.shell.transition as f64;
        if !self.shell.fade || self.transition == 0 || total <= 0.0 {
            self.drawn = Some(shown.clone());
            return Some((shown, 0.0));
        }
        let p = 1.0 - self.transition as f64 / total;
        Some(match self.drawn.clone().filter(|_| p < 0.5) {
            Some(leaving) => (leaving, p * 2.0),
            None => (shown, ((1.0 - p) * 2.0).min(1.0)),
        })
    }

    /// Screen `s`'s document with each prompt's text set to the glyph it shows now.
    pub fn prompted(&self, s: usize) -> Value {
        let screen = &self.shell.screens[s];
        let mut doc = screen.doc.clone();
        if let Some(d) = doc.as_object_mut() {
            let arrays = d.entry("arrays").or_insert_with(|| json!({}));
            if let Some(a) = arrays.as_object_mut() {
                a.extend(self.baked());
            }
        }
        for p in &screen.prompts {
            if let Some(params) = doc.pointer_mut(&format!("/items/{}/params", p.item)) {
                params["text"] = json!(self.glyph(&p.action));
            }
        }
        doc
    }

    pub fn stacked(&mut self, s: usize) -> (Vec<Value>, Value) {
        if self.shown() != Some(s) {
            return (Vec::new(), self.pictured(s, None));
        }
        let layers = self.state.layers();
        let top = layers.len() - 1;
        let under = layers[..top]
            .iter()
            .enumerate()
            .map(|(d, &l)| self.pictured(l as usize, Some(d)))
            .collect();
        (under, self.pictured(s, Some(top)))
    }

    fn pictured(&mut self, s: usize, depth: Option<usize>) -> Value {
        let mut doc = self.prompted(s);
        let top = self.state.depth();
        let focused = match (depth, self.escaped) {
            (Some(d), Some((b, i))) if d + 1 == top && b == s => Some(i),
            (Some(d), None) if d == top => self.focus,
            _ => None,
        };
        let shell = self.shell;
        let controls = &shell.screens[s].controls;
        let row = focused.and_then(|f| Some((controls[f].item.as_str(), controls[f].row?)));
        let mut drawing = Vec::new();
        if let Some(f) = focused.filter(|f| controls[*f].row.is_none()) {
            drawing.extend(self.ring(s, f));
        }
        let mut lists: Vec<&str> = controls
            .iter()
            .filter(|c| c.row.is_some())
            .map(|c| c.item.as_str())
            .collect();
        lists.dedup();
        for (n, item) in lists.into_iter().enumerate() {
            let Some(list) = self.list(s, item) else {
                continue;
            };
            let o = depth.map_or([0.0, 0.0], |d| self.offset(d, item));
            let focus = row.filter(|(i, _)| *i == item).map(|(_, r)| r);
            let tiers = [0, 1, 2, 3].map(|tier| format!("zy{n:04}{tier}"));
            drawing.extend(list.drawing(o, focus, item, &tiers));
        }
        if let Some(items) = doc.get_mut("items").and_then(Value::as_object_mut) {
            items.extend(drawing);
        }
        doc
    }

    fn ring(&mut self, s: usize, f: usize) -> Option<(String, Value)> {
        let shell = self.shell;
        let item = &shell.screens[s].controls[f].item;
        let b = *self.items(s).ok()?.get(item)?;
        let size = shell.screens[s].doc.get("size")?.as_array()?;
        let (w, h) = (size.first()?.as_f64()?, size.get(1)?.as_f64()?);
        let k = (self.size[0] / w).min(self.size[1] / h);
        let o = [(self.size[0] - w * k) / 2.0, (self.size[1] - h * k) / 2.0];
        let at = [
            (b[0] - o[0]) / k - RING,
            (b[1] - o[1]) / k - RING,
            b[2] / k + 2.0 * RING,
            b[3] / k + 2.0 * RING,
        ];
        let mut ring = rect(format!("{item}-focus"), "zz", at, "focus", true);
        if let Some(r) = shell.screens[s]
            .doc
            .pointer(&format!("/items/{item}/params/radius"))
            .and_then(Value::as_f64)
        {
            ring.1["params"]["radius"] = json!(r + RING);
        }
        Some(ring)
    }
}

impl Run<'_> {
    pub fn baked(&self) -> Map<String, Value> {
        self.state
            .arrays()
            .into_iter()
            .map(|(name, v)| {
                let list: Vec<Value> = v
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|x| match x {
                        Value::Bool(b) => json!(i32::from(*b)),
                        x => x.clone(),
                    })
                    .collect();
                let ty = if matches!(name, "volume" | "custom") {
                    "f64"
                } else {
                    "i32"
                };
                let n = list.len();
                (
                    format!("{}.{name}", self.shell.id),
                    json!({"type": ty, "count": n, "every": STEP, "linear": false,
                           "steps": [{"step": 0, "changed": [[0, n]], "values": [[0, list]]}]}),
                )
            })
            .collect()
    }
}

fn setting_entry(name: &str, t: i64, seq: u32, v: f64) -> Entry {
    Entry {
        t,
        seq,
        control: crate::piece::setting_read(name),
        value: Given::Number(v),
        writer: "shell".into(),
        player: 1,
        as_of: None,
        arrived: 0,
    }
}

/// A prompt's glyph for a device and an action (Recipe: shell@1 game shell: Glyphs).
pub fn glyph(device: &str, action: &str) -> &'static str {
    let i = match action {
        "back" => 1,
        "pause" => 2,
        "adjust" => 3,
        _ => 0,
    };
    let of = match device {
        "pad" => 1,
        "touch" => 2,
        _ => 0,
    };
    GLYPHS[of][i]
}

pub const GLYPHS: [[&str; 4]; 3] = [
    ["Enter", "Esc", "Esc", "← →"],
    ["(A)", "(B)", "(Menu)", "(D-pad)"],
    ["Tap", "Back", "Pause", "Drag"],
];

fn scale(frame: [f64; 4], at: &Box4) -> (f64, f64) {
    let kx = if frame[2] > 0.0 {
        at[2] / frame[2]
    } else {
        1.0
    };
    let ky = if frame[3] > 0.0 { at[3] / frame[3] } else { kx };
    (kx, ky)
}

const RING: f64 = 4.0;

fn row_box(list: &Scroll, at: &Box4, o: [f64; 2], row: u32) -> Option<Box4> {
    let f = list.frame;
    let b = list.row_box(o, row);
    if b[1] < f[1] - 1e-6 || b[1] + b[3] > f[1] + f[3] + 1e-6 {
        return None;
    }
    let (kx, ky) = scale(f, at);
    Some([
        at[0] + (b[0] - f[0]) * kx,
        at[1] + (b[1] - f[1]) * ky,
        b[2] * kx,
        b[3] * ky,
    ])
}

pub fn inside(b: &Box4, p: [f64; 2]) -> bool {
    p[0] >= b[0] && p[0] <= b[0] + b[2] && p[1] >= b[1] && p[1] <= b[1] + b[3]
}

/// A slider's value at `x` across its box, on its increments.
fn along(c: &super::Control, b: &Box4, x: f64) -> f64 {
    let f = ((x - b[0]) / b[2].max(1e-9)).clamp(0.0, 1.0);
    let raw = c.range[0] + f * (c.range[1] - c.range[0]);
    if c.increment > 0.0 {
        (c.range[0] + ((raw - c.range[0]) / c.increment).round() * c.increment)
            .clamp(c.range[0], c.range[1])
    } else {
        raw
    }
}

/// A level's actions, over its actions controls, each in its control's declaration order.
fn actions_of(doc: &Value) -> Vec<Action> {
    let mut out = Vec::new();
    for (id, c) in doc
        .get("controls")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if c.get("kind").and_then(Value::as_str) != Some("actions") {
            continue;
        }
        let strs = |v: Option<&Value>| {
            v.and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect::<Vec<_>>()
        };
        for (index, (name, a)) in c
            .get("actions")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .enumerate()
        {
            out.push(Action {
                control: id.clone(),
                index,
                name: name.clone(),
                keys: strs(a.get("keys")),
                pad: strs(a.get("pad")),
            });
        }
    }
    out
}

/// A level's touch zones laid out in the view's pixels (Control: touch zones): each zone's action and box.
fn zones_of(doc: &Value, [w, h]: [f64; 2]) -> Vec<(String, Box4)> {
    let mut out = Vec::new();
    for c in doc
        .get("controls")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(_, c)| c)
    {
        if c.get("kind").and_then(Value::as_str) != Some("touch_zones") {
            continue;
        }
        for (_, z) in c
            .get("zones")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            let Some(action) = z.pointer("/role/action").and_then(Value::as_str) else {
                continue;
            };
            let off = z
                .get("offset")
                .and_then(Value::as_array)
                .map_or([0.0, 0.0], |a| {
                    [
                        a.first().and_then(Value::as_f64).unwrap_or(0.0),
                        a.get(1).and_then(Value::as_f64).unwrap_or(0.0),
                    ]
                });
            let (zw, zh) = match (
                z.pointer("/shape/circle/radius").and_then(Value::as_f64),
                z.pointer("/shape/rect"),
            ) {
                (Some(r), _) => (2.0 * r, 2.0 * r),
                (None, Some(r)) => (
                    r.get("w").and_then(Value::as_f64).unwrap_or(48.0),
                    r.get("h").and_then(Value::as_f64).unwrap_or(48.0),
                ),
                _ => (48.0, 48.0),
            };
            // The zone's center: its anchor's point in the view, moved by its offset, x right and y down.
            let at = match z
                .get("anchor")
                .and_then(Value::as_str)
                .unwrap_or("bottom_left")
            {
                "top_left" => [0.0, 0.0],
                "top_right" => [w, 0.0],
                "bottom_right" => [w, h],
                "top" => [w / 2.0, 0.0],
                "bottom" => [w / 2.0, h],
                "left" => [0.0, h / 2.0],
                "right" => [w, h / 2.0],
                _ => [0.0, h],
            };
            let center = [at[0] + off[0], at[1] + off[1]];
            out.push((
                action.to_string(),
                [center[0] - zw / 2.0, center[1] - zh / 2.0, zw, zh],
            ));
        }
    }
    out
}

/// The play call's planted shell, by the replica's plant name.
pub fn plants_of(name: Option<&str>) -> Plants {
    Plants {
        pause_runs_clock: name == Some("pause-runs-level-clock"),
        focus_stays_disabled: name == Some("focus-stays-on-disabled"),
        prompts_keep_keys: name == Some("prompts-keep-key-glyphs"),
        done_on_enter: name == Some("done-on-enter"),
        done_in_save: name == Some("done-in-save"),
        setting_in_read_region: name == Some("setting-through-reads"),
        focus_resets_on_back: name == Some("focus-resets-on-back"),
        focus_escapes_modal: name == Some("focus-escapes-modal"),
        never_loads_level: name == Some("never-loads-level"),
        focus_in_arrays: name == Some("focus-in-arrays"),
        opens_ninth_layer: name == Some("opens-ninth-layer"),
    }
}

/// The replica's play of a shell document (Check input: shell journeys): the shell checked, then the journey the
/// call names played with its device at its size; a shell its check refuses answers its refusal and no step.
pub fn play(
    document: &Value,
    stored: &dyn Fn(&str) -> Option<Vec<u8>>,
    docs: &dyn Fn(&str) -> Option<Value>,
    call: &Value,
    screens: &mut dyn Screens,
    plants: Plants,
) -> Result<Value, Value> {
    let given = super::documents_of(call);
    let by_hash = |h: &str| given.get(h).cloned().or_else(|| docs(h));
    let shell = match Shell::of(document, &by_hash) {
        Ok(s) => s,
        Err(r) => {
            let spec = call.get("shell").cloned().unwrap_or(json!({}));
            return Ok(
                json!({"shell": {"journey": spec.get("journey"), "device": spec.get("device"), "size": spec.get("size"),
                                       "refused": {"code": r["code"], "message": r["message"], "level": r.get("level"), "array": r.get("array")},
                                       "steps": [], "screens": {}, "entered": [], "carry": [], "track": [], "recording": null}}),
            );
        }
    };
    super::journey::play(&shell, stored, call, screens, plants)
}
