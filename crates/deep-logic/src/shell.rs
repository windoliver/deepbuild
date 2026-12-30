//! Issue #851: the game shell, `shell@1` (canvas primitives: Recipe: shell@1 game shell; Check input: shell
//! journeys). A shell document holds one `shell@1` item whose params name its screens, each a 2D document with its
//! controls, and its levels, each a document with logic items, by hash or inline. Its state is the shell item's own
//! arrays (which screen and level are active, what is unlocked, the settings), stepped by the rules here, which are
//! the logic module's first-party rules and never a program the document carries. Entering a level loads its
//! document as a piece; completing one writes its carry record and unlocks the next; a pause holds the level's clock
//! and input at the step they reached. Journeys (`journey`) turn a script of moves into one device's inputs and play
//! them, a row a step; the playtest plug-in judges the rows.

use serde_json::{json, Map, Value};

mod focus;
mod input;
pub mod journey;
mod level_controls;
pub mod profile;
mod replay;
mod rules;
pub mod run;

pub use run::{play, Screens};

/// The six screens every shell holds, in index order; extras follow them.
pub const SIX: [&str; 6] = [
    "title",
    "settings",
    "levels",
    "pause",
    "game_over",
    "credits",
];
/// The shell's own screen indices.
pub const TITLE: i32 = 0;
pub const LEVELS: i32 = 2;
pub const PAUSE: i32 = 3;
pub const GAME_OVER: i32 = 4;
pub const CREDITS: i32 = 5;
/// `opened_by`'s depth, and the marker a level leaves on it while paused.
pub const DEPTH: usize = 8;
pub const LAYERS: usize = 8;
const CONTROLS: usize = 32;
const LISTED: usize = 10_000;
pub const LIST: &str = "ui.scroll@1";
const TREE: &str = "ui.tree@1";
pub const IN_LEVEL: i32 = -2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Press,
    Toggle,
    Slider,
    Choice,
    DragAlong,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Does {
    Go(usize),
    /// A level's index, or the selected one.
    Start(Option<usize>),
    Daily(usize),
    Select(usize),
    Resume,
    Back,
    Quit,
    Set(String),
}

#[derive(Clone, Debug)]
pub struct Control {
    pub id: String,
    pub kind: Kind,
    pub item: String,
    pub text: Option<String>,
    pub does: Option<Does>,
    pub enabled: Option<String>,
    pub range: [f64; 2],
    pub increment: f64,
    pub options: Vec<Value>,
    pub row: Option<u32>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Back {
    Opener,
    To(usize),
    Nothing,
}

#[derive(Clone, Debug)]
pub struct Prompt {
    pub item: String,
    pub action: String,
}

#[derive(Clone, Debug)]
pub struct Screen {
    pub name: String,
    pub doc: Value,
    pub controls: Vec<Control>,
    pub by_id: Vec<usize>,
    pub focus: Option<Vec<String>>,
    pub prompts: Vec<Prompt>,
    pub back: Back,
    pub ends: Option<i64>,
    pub modal: bool,
}

impl Screen {
    fn lists(&self) -> Vec<&str> {
        let rows = self.controls.iter().filter(|c| c.row.is_some());
        let mut lists: Vec<&str> = rows.map(|c| c.item.as_str()).collect();
        lists.dedup();
        lists
    }
}

#[derive(Clone, Debug)]
pub struct Level {
    pub name: String,
    pub doc: Value,
    pub done: (String, String),
    pub lost: Option<(String, String)>,
}

#[derive(Clone, Debug)]
pub struct Daily {
    pub level: usize,
    pub score: (String, String),
}

#[derive(Clone, Debug)]
pub struct Settings {
    pub text_size: Vec<i64>,
    pub reduced_motion: bool,
    pub volume: Vec<(String, f64)>,
    pub bindings: Vec<(String, Vec<String>)>,
    pub toggle: Vec<String>,
    pub custom: Vec<Custom>,
}

#[derive(Clone, Debug)]
pub struct Custom {
    pub name: String,
    pub kind: Kind,
    pub options: Vec<f64>,
    pub range: [f64; 2],
    pub increment: f64,
    pub default: f64,
}

pub const CUSTOM_MAX: usize = 16;

#[derive(Clone, Debug)]
pub struct Pause {
    pub keys: Vec<String>,
    pub pad: Vec<String>,
    pub corner: String,
    pub size: f64,
}

#[derive(Clone, Debug)]
pub struct Shell {
    pub id: String,
    pub screens: Vec<Screen>,
    pub levels: Vec<Level>,
    pub unlocked: Vec<usize>,
    pub fade: bool,
    pub transition: i64,
    pub settings: Settings,
    pub pause: Pause,
    pub seed: u64,
    pub replays: Vec<replay::Replay>,
    pub daily: Option<Daily>,
}

/// A refusal at check, with its code and what it names.
pub fn refused(code: &str, message: String, names: Value) -> Value {
    let mut r = json!({"ok": false, "code": code, "what": message, "message": message});
    if let (Some(r), Some(n)) = (r.as_object_mut(), names.as_object()) {
        for (k, v) in n {
            r.insert(k.clone(), v.clone());
        }
    }
    r
}

/// A level's name in words: its place from 1, and its own name when it has one.
pub fn level_words(levels: &[Level], i: usize) -> String {
    match levels
        .get(i)
        .map(|l| l.name.as_str())
        .filter(|n| !n.is_empty())
    {
        Some(n) => format!("level {} ({n})", i + 1),
        None => format!("level {}", i + 1),
    }
}

impl Shell {
    pub fn screen_index(&self, name: &str) -> Option<usize> {
        self.screens.iter().position(|s| s.name == name)
    }

    fn settable(&self, field: &str) -> bool {
        match field.split_once('.') {
            None => matches!(field, "text_size" | "reduced_motion"),
            Some(("volume", bus)) => self.settings.volume.iter().any(|(b, _)| b == bus),
            Some(("toggle", a)) => self.settings.toggle.iter().any(|t| t == a),
            Some(("custom", n)) => self.custom(n).is_some(),
            _ => false,
        }
    }

    pub fn custom(&self, name: &str) -> Option<usize> {
        self.settings.custom.iter().position(|c| c.name == name)
    }

    /// The shell document read and checked (Recipe: shell@1 game shell): every screen and level resolved by hash
    /// through `docs`, each control's item on its screen, every `go` to a screen the shell has, and no level that
    /// reads or mirrors an array its own document doesn't hold.
    pub fn of(doc: &Value, docs: &dyn Fn(&str) -> Option<Value>) -> Result<Shell, Value> {
        let (id, item) = deep_canvas::document::entries_in(doc.get("items"))
            .find(|(_, i)| i.get("kind").and_then(Value::as_str) == Some("shell@1"))
            .ok_or_else(|| {
                refused(
                    "shell.screen",
                    "the document holds no shell@1 item".into(),
                    json!({}),
                )
            })?;
        let p = item.get("params").cloned().unwrap_or(json!({}));
        let resolve = |v: Option<&Value>, what: &str| -> Result<Value, Value> {
            match v {
                Some(Value::String(h)) => docs(h).ok_or_else(|| {
                    refused(
                        "shell.screen",
                        format!("{what}'s document {h} isn't one the shell was given"),
                        json!({"document": h}),
                    )
                }),
                Some(d @ Value::Object(_)) => Ok(d.clone()),
                _ => Err(refused(
                    "shell.screen",
                    format!("{what} names no document"),
                    json!({}),
                )),
            }
        };
        let given = p
            .get("screens")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        for name in SIX {
            if !given.contains_key(name) {
                return Err(refused(
                    "shell.screen",
                    format!("the shell has no {name} screen"),
                    json!({"screen": name}),
                ));
            }
        }
        let mut names: Vec<String> = SIX.iter().map(|s| s.to_string()).collect();
        names.extend(
            by_key(&given)
                .into_iter()
                .map(|(k, _)| k)
                .filter(|k| !SIX.contains(&k.as_str()))
                .cloned(),
        );
        if names.len() > 16 {
            return Err(refused(
                "shell.screen",
                format!("the shell names {} screens, past 16", names.len()),
                json!({}),
            ));
        }
        let levels_given = p
            .get("levels")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if levels_given.is_empty() || levels_given.len() > 64 {
            return Err(refused(
                "shell.screen",
                "the shell lists 1 to 64 levels".into(),
                json!({}),
            ));
        }
        let mut levels = Vec::new();
        for (i, l) in levels_given.iter().enumerate() {
            let words = format!("level {}", i + 1);
            let path = |k: &str| -> Option<(String, String)> {
                let s = l.get(k)?.as_str()?;
                let (a, b) = s.split_once('.')?;
                Some((a.to_string(), b.to_string()))
            };
            let done = path("done").ok_or_else(|| {
                refused(
                    "shell.screen",
                    format!("{words}'s done names no array path"),
                    json!({"level": i}),
                )
            })?;
            levels.push(Level {
                name: l
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                doc: resolve(l.get("doc"), &words)?,
                done,
                lost: path("lost"),
            });
        }
        let settings = settings_of(p.get("settings"))?;
        let daily = daily_of(p.get("daily"), &levels)?;
        let pause = p.get("pause");
        let strs = |v: Option<&Value>, d: &str| -> Vec<String> {
            v.and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_else(|| vec![d.to_string()])
        };
        let mut shell = Shell {
            id: id.clone(),
            screens: Vec::new(),
            levels,
            unlocked: p
                .get("unlocked")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(Value::as_u64)
                        .map(|u| u as usize)
                        .collect()
                })
                .unwrap_or_else(|| vec![0]),
            fade: p.pointer("/transition/kind").and_then(Value::as_str) != Some("cut"),
            transition: p
                .pointer("/transition/steps")
                .and_then(Value::as_i64)
                .unwrap_or(30)
                .clamp(0, 120),
            settings,
            pause: Pause {
                keys: strs(pause.and_then(|p| p.get("keys")), "Escape"),
                pad: strs(pause.and_then(|p| p.get("pad")), "start"),
                corner: pause
                    .and_then(|p| p.pointer("/button/corner"))
                    .and_then(Value::as_str)
                    .unwrap_or("top_right")
                    .to_string(),
                size: pause
                    .and_then(|p| p.pointer("/button/size"))
                    .and_then(Value::as_f64)
                    .unwrap_or(48.0),
            },
            seed: deep_canvas::document::seed(doc),
            replays: Vec::new(),
            daily,
        };
        for name in &names {
            let s = &given[name];
            let sdoc = resolve(s.get("doc"), &format!("the {name} screen"))?;
            let back = match s.get("back") {
                None => Back::Opener,
                Some(Value::String(b)) if b == "none" => Back::Nothing,
                Some(Value::Null) => Back::Nothing,
                Some(Value::String(b)) => {
                    Back::To(names.iter().position(|n| n == b).ok_or_else(|| {
                        refused(
                            "shell.screen",
                            format!(
                                "the {name} screen's back goes to {b}, a screen the shell lacks"
                            ),
                            json!({"screen": name}),
                        )
                    })?)
                }
                Some(_) => {
                    return Err(refused(
                        "shell.screen",
                        format!("the {name} screen's back is a screen or none"),
                        json!({"screen": name}),
                    ))
                }
            };
            let mut controls = Vec::new();
            for (cid, c) in deep_canvas::document::entries_in(s.get("controls")) {
                let daily = shell.daily.as_ref().map(|d| d.level);
                let mut control =
                    control_of(name, cid, c, &sdoc, &names, shell.levels.len(), daily)?;
                if let Some(Does::Set(f)) = &control.does {
                    let own = f.strip_prefix("custom.").and_then(|n| shell.custom(n));
                    if let Some(k) = own.map(|i| &shell.settings.custom[i]) {
                        if control.options.is_empty() {
                            control.options = k.options.iter().map(|o| json!(o)).collect();
                        }
                        if c.get("range").is_none() {
                            control.range = k.range;
                        }
                        if c.get("increment").is_none() {
                            control.increment = k.increment;
                        }
                    }
                }
                controls.push(control);
            }
            let mut by_id: Vec<usize> = (0..controls.len()).collect();
            by_id.sort_by(|a, b| controls[*a].id.cmp(&controls[*b].id));
            let cap = if mounts(&sdoc, &[LIST, TREE]) {
                LISTED
            } else {
                CONTROLS
            };
            if controls.len() > cap {
                return Err(refused(
                    "shell.control",
                    format!(
                        "the {name} screen lists {} controls, past {cap}",
                        controls.len()
                    ),
                    json!({"screen": name}),
                ));
            }
            let modal = s.get("modal").and_then(Value::as_bool).unwrap_or(false);
            let focusable = controls.iter().any(|c| c.enabled.as_deref() != Some("0"));
            if modal && back == Back::Nothing && !focusable {
                return Err(refused(
                    "ui.focus_trap",
                    format!("the {name} screen is modal, has no control that can take focus and its back is none, so nothing leaves it"),
                    json!({"screen": name}),
                ));
            }
            for c in &controls {
                if let Some(Does::Set(f)) = &c.does {
                    let code = if f.starts_with("custom.") {
                        "shell.setting"
                    } else {
                        "shell.control"
                    };
                    if !shell.settable(f) {
                        return Err(refused(code, format!("the {name} screen's control {} sets {f}, which the settings don't hold", c.id), json!({"screen": name, "control": c.id, "setting": f})));
                    }
                }
            }
            let focus = s.get("focus").and_then(Value::as_array).map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect::<Vec<_>>()
            });
            if let Some(f) = focus
                .iter()
                .flatten()
                .find(|f| !controls.iter().any(|c| &c.id == *f))
            {
                return Err(refused(
                    "shell.control",
                    format!("the {name} screen's focus names {f}, which isn't one of its controls"),
                    json!({"screen": name, "control": f}),
                ));
            }
            let mut prompts = Vec::new();
            for (item, pr) in deep_canvas::document::entries_in(s.get("prompts")) {
                if sdoc.pointer(&format!("/items/{item}")).is_none() {
                    return Err(refused(
                        "shell.control",
                        format!("the {name} screen's prompt {item} is an item its document lacks"),
                        json!({"screen": name, "prompt": item}),
                    ));
                }
                prompts.push(Prompt {
                    item: item.clone(),
                    action: pr
                        .get("action")
                        .and_then(Value::as_str)
                        .unwrap_or("confirm")
                        .to_string(),
                });
            }
            shell.screens.push(Screen {
                name: name.clone(),
                doc: sdoc,
                controls,
                by_id,
                focus,
                prompts,
                back,
                ends: s.get("ends").and_then(Value::as_i64),
                modal,
            });
        }
        for (i, l) in shell.levels.iter().enumerate() {
            if let Some((array, other)) = foreign_read(&shell.levels, i) {
                let message = match other {
                    Some(o) => format!("{} reads {array}, an array of {}'s, not its own: a level reads only its own arrays and, at its step 0, what a carry record holds", level_words(&shell.levels, i), level_words(&shell.levels, o)),
                    None => format!("{} reads {array}, an array no item of its own document holds: a level reads only its own arrays and, at its step 0, what a carry record holds", level_words(&shell.levels, i)),
                };
                return Err(refused(
                    "shell.reads",
                    message,
                    json!({"level": i, "array": array}),
                ));
            }
            let has =
                |(item, _): &(String, String)| l.doc.pointer(&format!("/items/{item}")).is_some();
            if !has(&l.done) || !l.lost.as_ref().is_none_or(has) {
                return Err(refused(
                    "shell.screen",
                    format!(
                        "{}'s done or lost names an item its document lacks",
                        level_words(&shell.levels, i)
                    ),
                    json!({"level": i}),
                ));
            }
        }
        shell.replays = replay::Replay::all(&shell, p.get("replays"))?;
        Ok(shell)
    }
}

/// The first array path a level's logic reads or mirrors that no item of its own document holds, and the other
/// level whose document does, when one does.
fn foreign_read(levels: &[Level], i: usize) -> Option<(String, Option<usize>)> {
    let own = |doc: &Value, id: &str| doc.pointer(&format!("/items/{id}")).is_some();
    let doc = &levels[i].doc;
    let controls = doc.get("controls").and_then(Value::as_object);
    for item in deep_canvas::document::entries_in(doc.get("items")).map(|(_, v)| v) {
        if item.get("kind").and_then(Value::as_str) != Some("logic@1") {
            continue;
        }
        let params = item.get("params");
        let reads = deep_canvas::document::elements_in(params.and_then(|p| p.get("reads")))
            .filter_map(Value::as_str);
        let mirrors = deep_canvas::document::elements_in(params.and_then(|p| p.get("mirrors")))
            .filter_map(|m| m.get("array").and_then(Value::as_str));
        for path in reads.chain(mirrors) {
            let Some((id, _)) = path.split_once('.') else {
                // A bare ID is a control or a world the document lists.
                continue;
            };
            if own(doc, id) || controls.is_some_and(|c| c.contains_key(id)) {
                continue;
            }
            let other = levels
                .iter()
                .enumerate()
                .find(|(j, l)| *j != i && own(&l.doc, id))
                .map(|(j, _)| j);
            return Some((path.to_string(), other));
        }
    }
    None
}

fn control_of(
    screen: &str,
    id: &str,
    c: &Value,
    doc: &Value,
    names: &[String],
    levels: usize,
    daily: Option<usize>,
) -> Result<Control, Value> {
    let bad = |what: String| {
        refused(
            "shell.control",
            what,
            json!({"screen": screen, "control": id}),
        )
    };
    let kind = match c.get("kind").and_then(Value::as_str).unwrap_or("press") {
        "press" => Kind::Press,
        "toggle" => Kind::Toggle,
        "slider" => Kind::Slider,
        "choice" => Kind::Choice,
        "drag_along" => Kind::DragAlong,
        k => {
            return Err(bad(format!(
                "the {screen} screen's control {id} is of kind {k}, not one a shell takes"
            )))
        }
    };
    let item = c
        .get("item")
        .and_then(Value::as_str)
        .ok_or_else(|| bad(format!("the {screen} screen's control {id} names no item")))?;
    if doc.pointer(&format!("/items/{item}")).is_none() {
        return Err(bad(format!(
            "the {screen} screen's control {id} is drawn by {item}, an item its document lacks"
        )));
    }
    let text = c.get("text").and_then(Value::as_str).map(str::to_string);
    if let Some(t) = &text {
        if doc.pointer(&format!("/items/{t}")).is_none() {
            return Err(bad(format!(
                "the {screen} screen's control {id} is labelled by {t}, an item its document lacks"
            )));
        }
    }
    let level = |v: &Value| v.as_u64().map(|u| u as usize).filter(|u| *u < levels);
    let does = match c.get("does") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(match s.as_str() {
            "resume" => Does::Resume,
            "back" => Does::Back,
            "quit" => Does::Quit,
            other => {
                return Err(bad(format!(
                    "the {screen} screen's control {id} does {other}, which a shell control can't"
                )))
            }
        }),
        Some(Value::Object(o)) => Some({
            let (k, v) = o.iter().next().ok_or_else(|| {
                bad(format!(
                    "the {screen} screen's control {id} does nothing it names"
                ))
            })?;
            match k.as_str() {
                "go" => {
                    let to = v.as_str().unwrap_or_default();
                    Does::Go(names.iter().position(|n| n == to).ok_or_else(|| {
                        refused("shell.screen", format!("the {screen} screen's control {id} goes to {to}, a screen the shell lacks"), json!({"screen": screen, "control": id, "to": to}))
                    })?)
                }
                "start" if v.as_str() == Some("selected") => Does::Start(None),
                "start" if v.as_str() == Some("daily") => Does::Daily(daily.ok_or_else(|| bad(format!("the {screen} screen's control {id} starts a daily level, and the shell names none")))?),
                "start" => Does::Start(Some(level(v).ok_or_else(|| bad(format!("the {screen} screen's control {id} starts a level the shell lacks")))?)),
                "select" => Does::Select(level(v).ok_or_else(|| bad(format!("the {screen} screen's control {id} selects a level the shell lacks")))?),
                "set" => Does::Set(v.as_str().unwrap_or_default().to_string()),
                other => return Err(bad(format!("the {screen} screen's control {id} does {other}, which a shell control can't"))),
            }
        }),
        Some(_) => {
            return Err(bad(format!(
                "the {screen} screen's control {id}'s does isn't one a shell takes"
            )))
        }
    };
    let range = c
        .get("range")
        .and_then(Value::as_array)
        .filter(|a| a.len() == 2)
        .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?]))
        .unwrap_or([0.0, 1.0]);
    let row = match c.get("row") {
        None | Some(Value::Null) => None,
        Some(r) => {
            let list = doc.pointer(&format!("/items/{item}"));
            let rows = list
                .filter(|l| l.get("kind").and_then(Value::as_str) == Some(LIST))
                .and_then(|l| l.pointer("/params/rows/count"))
                .and_then(Value::as_u64);
            match (r.as_u64(), rows) {
                (Some(r), Some(n)) if r < n => Some(r as u32),
                _ => return Err(bad(format!("the {screen} screen's control {id} is row {r} of {item}, which isn't a ui.scroll@1 item of its document with that row"))),
            }
        }
    };
    Ok(Control {
        row,
        id: id.to_string(),
        kind,
        item: item.to_string(),
        text,
        does,
        enabled: match c.get("enabled") {
            None | Some(Value::Bool(true)) => None,
            Some(Value::Bool(false)) => Some("0".into()),
            Some(v) => Some(v.as_str().map_or_else(|| v.to_string(), str::to_string)),
        },
        range,
        increment: c
            .get("increment")
            .and_then(Value::as_f64)
            .unwrap_or((range[1] - range[0]) / 10.0),
        options: c
            .get("options")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default(),
    })
}

fn daily_of(v: Option<&Value>, levels: &[Level]) -> Result<Option<Daily>, Value> {
    let Some(v) = v.filter(|v| !v.is_null()) else {
        return Ok(None);
    };
    let bad = |field: &str, what: String| {
        let field = format!("daily.{field}");
        refused(
            "shell.daily",
            format!("the shell's {field} {what}"),
            json!({"field": field}),
        )
    };
    let given = &v["level"];
    let level = given.as_u64().map(|l| l as usize);
    let level = level.filter(|l| *l < levels.len()).ok_or_else(|| {
        let what = format!("is {given}, not one of its {} levels", levels.len());
        bad("level", what)
    })?;
    let path = v["score"].as_str().and_then(|s| s.split_once('.'));
    let score = path.filter(|(item, array)| {
        let logic = &levels[level].doc["items"][item];
        logic["kind"] == "logic@1" && !logic["params"]["writes"][array].is_null()
    });
    let (item, array) = score.ok_or_else(|| {
        let words = level_words(levels, level);
        bad(
            "score",
            format!("is {}, an array {words} doesn't hold", v["score"]),
        )
    })?;
    Ok(Some(Daily {
        level,
        score: (item.into(), array.into()),
    }))
}

fn custom_of(v: Option<&Value>) -> Result<Vec<Custom>, Value> {
    let Some(v) = v else { return Ok(Vec::new()) };
    let bad = |name: &str, what: String| refused("shell.setting", what, json!({"setting": name}));
    let o = v
        .as_object()
        .ok_or_else(|| bad("", "settings.custom is {name → setting}".into()))?;
    if o.len() > CUSTOM_MAX {
        return Err(bad(
            "",
            format!(
                "settings.custom declares {} settings, past {CUSTOM_MAX}",
                o.len()
            ),
        ));
    }
    let mut out = Vec::new();
    for (name, c) in by_key(o) {
        let kind = match c.get("kind").and_then(Value::as_str) {
            Some("choice") => Kind::Choice,
            Some("slider") => Kind::Slider,
            Some("toggle") => Kind::Toggle,
            k => {
                return Err(bad(
                    name,
                    format!(
                        "the setting {name} is of kind {}, not choice, slider or toggle",
                        k.unwrap_or("none")
                    ),
                ))
            }
        };
        let given = c
            .get("options")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let options: Vec<f64> = given.iter().filter_map(Value::as_f64).collect();
        if kind == Kind::Choice && (given.is_empty() || options.len() != given.len()) {
            return Err(bad(
                name,
                format!("the setting {name} is a choice whose options aren't all numbers"),
            ));
        }
        let range = match kind {
            Kind::Toggle => [0.0, 1.0],
            _ => c
                .get("range")
                .and_then(Value::as_array)
                .filter(|a| a.len() == 2)
                .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?]))
                .unwrap_or([0.0, 1.0]),
        };
        let default = match c.get("default") {
            None => match kind {
                Kind::Choice => options[0],
                _ => range[0],
            },
            Some(d) => match (kind, d) {
                (Kind::Toggle, Value::Bool(b)) => f64::from(u8::from(*b)),
                _ => d.as_f64().ok_or_else(|| {
                    bad(name, format!("the setting {name}'s default isn't a number"))
                })?,
            },
        };
        let fits = match kind {
            Kind::Choice => options.contains(&default),
            Kind::Toggle => default == 0.0 || default == 1.0,
            _ => (range[0]..=range[1]).contains(&default),
        };
        if !fits {
            return Err(bad(
                name,
                format!("the setting {name}'s default {default} lies outside its options or range"),
            ));
        }
        out.push(Custom {
            name: name.clone(),
            kind,
            increment: c
                .get("increment")
                .and_then(Value::as_f64)
                .unwrap_or((range[1] - range[0]) / 10.0),
            options,
            range,
            default,
        });
    }
    Ok(out)
}

fn settings_of(v: Option<&Value>) -> Result<Settings, Value> {
    let s = v.cloned().unwrap_or(json!({}));
    Ok(Settings {
        custom: custom_of(s.get("custom"))?,
        text_size: s
            .get("text_size")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_i64).collect::<Vec<_>>())
            .filter(|a| !a.is_empty())
            .unwrap_or_else(|| vec![100]),
        reduced_motion: s
            .get("reduced_motion")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        volume: s
            .get("volume")
            .and_then(Value::as_object)
            .map(|o| {
                by_key(o)
                    .into_iter()
                    .map(|(k, v)| (k.clone(), v.as_f64().unwrap_or(0.0)))
                    .collect::<Vec<_>>()
            })
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| vec![("master".into(), 0.0)]),
        bindings: s
            .get("bindings")
            .and_then(Value::as_object)
            .map(|o| {
                by_key(o)
                    .into_iter()
                    .map(|(k, v)| {
                        (
                            k.clone(),
                            v.as_array()
                                .into_iter()
                                .flatten()
                                .filter_map(Value::as_str)
                                .map(str::to_string)
                                .collect(),
                        )
                    })
                    .collect()
            })
            .unwrap_or_default(),
        toggle: s
            .get("toggle")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default(),
    })
}

fn by_key(o: &Map<String, Value>) -> Vec<(&String, &Value)> {
    let mut pairs: Vec<(&String, &Value)> = o.iter().collect();
    pairs.sort_by_key(|(k, _)| *k);
    pairs
}

fn mounts(doc: &Value, kinds: &[&str]) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(|items| {
            items.values().any(|i| {
                i.get("kind")
                    .and_then(Value::as_str)
                    .is_some_and(|k| kinds.contains(&k))
            })
        })
}

/// The documents a call gives by hash: `documents: {sha256 → document}`.
pub fn documents_of(call: &Value) -> Map<String, Value> {
    call.get("documents")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default()
}
