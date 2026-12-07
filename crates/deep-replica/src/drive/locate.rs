//! What a frame shows, as locators find it: the elements with an accessibility role (the app's and a panel's
//! controls, as observed), the strings drawn (see `glyphs`), and the canvas's items. A locator is strict: it names
//! exactly one thing, or the call answers every match or none.

use std::collections::BTreeMap;

use deep_shell::ui::{point, px, snapshots::snapshots, ElementId, HitboxBehavior, Window};
use serde_json::{json, Value};

use super::glyphs::{Drawn, Glyphs, Run};
use crate::snapshot::{author_id, role_name};

/// The roles of a form control, the things `{label}` names.
pub const CONTROLS: &[&str] = &[
    "text_input",
    "multiline_text_input",
    "search_input",
    "email_input",
    "password_input",
    "number_input",
    "phone_number_input",
    "url_input",
    "date_input",
    "date_time_input",
    "time_input",
    "check_box",
    "switch",
    "radio_button",
    "slider",
    "combo_box",
    "spin_button",
];

/// One located thing: what it is and where, in whole device pixels.
#[derive(Clone, Debug, PartialEq)]
pub struct Target {
    pub role: String,
    pub name: Option<String>,
    pub value: Option<String>,
    pub bounds: [i64; 4],
    pub visible: bool,
    pub enabled: bool,
    pub checked: Option<bool>,
    /// The string it draws, for a drawn string.
    pub text: Option<String>,
    /// The element's path in GPUI's tree; empty for a drawn string or a canvas item, which are no element of their own.
    pub path: Vec<ElementId>,
}

impl Target {
    pub fn summary(&self) -> Value {
        json!({"role": self.role, "name": self.name, "bounds": self.bounds})
    }

    pub fn center(&self) -> [i64; 2] {
        let [x, y, w, h] = self.bounds;
        [x + w / 2, y + h / 2]
    }
}

/// One frame, read for locating.
#[derive(Clone)]
pub struct Frame {
    pub elements: Vec<Target>,
    pub runs: Vec<Run>,
    /// The SVGs the frame drew, such as icons and status marks (#1592).
    pub svgs: Vec<Drawn>,
    pub items: Vec<(String, Value)>,
    /// Where each canvas item was drawn, in device pixels.
    placed: BTreeMap<String, [i64; 4]>,
    /// #1498: each text item's carets in logical order, `[x, top, 1, height]` in device pixels: the one before each
    /// grapheme of its source and the one after its last.
    pub carets: BTreeMap<String, Vec<[i64; 4]>>,
    pub scale: f32,
}

/// Why a locator found nothing to act on.
pub enum Miss {
    /// Not a locator: the words say what's wrong.
    Bad(String),
    None,
    Ambiguous(Vec<Target>),
}

impl Frame {
    pub fn read(window: &Window, glyphs: &Glyphs) -> Frame {
        let scale = window.scale_factor();
        let device = |v: deep_shell::ui::Pixels| (f32::from(v) * scale).round() as i64;
        let elements = snapshots(window)
            .into_iter()
            .filter_map(|e| {
                let role = role_name(e.role()?);
                let b = e.bounds();
                Some(Target {
                    role,
                    name: e.label().map(str::to_owned),
                    value: e.value().map(str::to_owned),
                    bounds: [
                        device(b.origin.x),
                        device(b.origin.y),
                        device(b.size.width),
                        device(b.size.height),
                    ],
                    visible: e.visible(),
                    enabled: e.disabled() != Some(true),
                    checked: e.checked(),
                    text: None,
                    path: e.path().to_vec(),
                })
            })
            .collect();
        let placed = deep_app::canvas::placed()
            .into_iter()
            .map(|(id, b)| {
                let bounds = [b.origin.x, b.origin.y, b.size.width, b.size.height].map(device);
                (id, bounds)
            })
            .collect();
        Frame {
            elements,
            runs: glyphs.runs(),
            svgs: glyphs.svgs(),
            items: deep_app::canvas::items(),
            placed,
            carets: BTreeMap::new(),
            scale,
        }
    }

    /// Every visible thing the locator names, in reading order.
    pub fn all(&self, locator: &Value) -> Result<Vec<Target>, String> {
        let form = form(locator)?;
        let visible = self.elements.iter().filter(|e| e.visible);
        let mut found: Vec<Target> = match form {
            Form::Role(role, name) => visible
                .filter(|e| {
                    role.is_none_or(|r| e.role == r)
                        && name.is_none_or(|n| e.name.as_deref() == Some(n))
                })
                .cloned()
                .collect(),
            // A row's id is its record's, so an ask's handle names its row by id and never by a word drawn (#1459).
            Form::Id(id) | Form::Handle(id) => visible
                .filter(|e| author_id(&e.path).as_deref() == Some(id))
                .cloned()
                .collect(),
            Form::Text(text) => self
                .texts()
                .filter(|t| t.text.as_deref() == Some(text))
                .collect(),
            Form::Label(label) => {
                let named: Vec<Target> = visible
                    .filter(|e| {
                        CONTROLS.contains(&e.role.as_str()) && e.name.as_deref() == Some(label)
                    })
                    .cloned()
                    .collect();
                if named.is_empty() {
                    self.labelled(label)
                } else {
                    named
                }
            }
            Form::Caret(item, offset) => self
                .carets
                .get(item)
                .and_then(|c| c.get(offset))
                .map(|b| Target {
                    role: "caret".into(),
                    name: Some(item.to_owned()),
                    value: Some(offset.to_string()),
                    bounds: *b,
                    visible: true,
                    enabled: true,
                    checked: None,
                    text: None,
                    path: Vec::new(),
                })
                .into_iter()
                .collect(),
            Form::Item(id) => self
                .items
                .iter()
                .filter(|(item, _)| {
                    item == id || id.split_once('#').is_some_and(|(base, _)| base == item)
                })
                .map(|(item, value)| Target {
                    role: "canvas_item".into(),
                    name: Some(item.clone()),
                    value: Some(value.to_string()),
                    bounds: self.placed.get(item).copied().unwrap_or_default(),
                    visible: true,
                    enabled: true,
                    checked: None,
                    text: None,
                    path: Vec::new(),
                })
                .collect(),
        };
        found.sort_by_key(|t| (t.bounds[1], t.bounds[0]));
        // One thing observed twice, a wrapper and what it wraps, is still one thing.
        found.dedup_by(|a, b| {
            (&a.role, &a.name, &a.value, a.bounds, a.text.as_ref())
                == (&b.role, &b.name, &b.value, b.bounds, b.text.as_ref())
        });
        Ok(found)
    }

    /// The one thing the locator names.
    pub fn one(&self, locator: &Value) -> Result<Target, Miss> {
        let mut found = self.all(locator).map_err(Miss::Bad)?;
        match found.len() {
            0 => Err(Miss::None),
            1 => Ok(found.remove(0)),
            _ => Err(Miss::Ambiguous(found)),
        }
    }

    /// The drawn strings that show, as targets.
    pub fn texts(&self) -> impl Iterator<Item = Target> + '_ {
        self.runs.iter().filter(|r| r.visible).map(string)
    }

    /// The smallest element with a role holding `at`, which is what a string drawn there belongs to.
    pub fn holder(&self, at: [i64; 2]) -> Option<&Target> {
        self.elements
            .iter()
            .filter(|e| e.visible && contains(e.bounds, [at[0], at[1], 0, 0]))
            .min_by_key(|e| e.bounds[2] * e.bounds[3])
    }

    /// What a pointer event at `at` would reach, as the frame's own hit test says: `target`, or the element in front
    /// of it. Nothing is sent. An element the target is inside lies under it and one inside the target is the target,
    /// so only another branch of the tree can cover it, and that branch counts when it has an element with a role, or
    /// blocks the mouse: a hitbox that only watches the pointer takes nothing from what's under it. A drawn string or a
    /// canvas item stands for the element holding it, the smallest there; an overlay as big as that element, with
    /// nothing else of its size under it, can't be told from it.
    pub fn receiver(&self, window: &Window, target: &Target, at: [i64; 2]) -> Target {
        let center = target.center();
        let own: &[ElementId] = match target.path.as_slice() {
            [] => self.holder(center).map_or(&[], |e| e.path.as_slice()),
            path => path,
        };
        let position = point(px(at[0] as f32 / self.scale), px(at[1] as f32 / self.scale));
        for id in window.hits_at(position) {
            let Some(hit) = window.hitboxes().iter().find(|h| h.id == id) else {
                continue;
            };
            let path: &[ElementId] = hit.element.as_ref().map_or(&[], |e| e.ids());
            if path.starts_with(own) {
                break;
            }
            if own.starts_with(path) {
                continue;
            }
            let element = self
                .elements
                .iter()
                .filter(|e| path.starts_with(&e.path) && !own.starts_with(&e.path))
                .max_by_key(|e| e.path.len());
            if let Some(element) = element {
                return element.clone();
            }
            if hit.behavior == HitboxBehavior::BlockMouse {
                let device = |v: deep_shell::ui::Pixels| (f32::from(v) * self.scale).round() as i64;
                let b = hit.bounds;
                return Target {
                    role: "element".into(),
                    name: path.last().map(ToString::to_string),
                    value: None,
                    bounds: [b.origin.x, b.origin.y, b.size.width, b.size.height].map(device),
                    visible: true,
                    enabled: true,
                    checked: None,
                    text: None,
                    path: path.to_vec(),
                };
            }
        }
        target.clone()
    }

    /// The text drawn inside `bounds`, top to bottom and left to right, joined by spaces.
    pub fn text_inside(&self, bounds: [i64; 4]) -> String {
        let mut inside: Vec<&Run> = self
            .runs
            .iter()
            .filter(|r| r.visible && contains(bounds, r.bounds))
            .collect();
        inside.sort_by_key(|r| (r.bounds[1], r.bounds[0]));
        inside
            .iter()
            .map(|r| r.text.as_str())
            .collect::<Vec<_>>()
            .join(" ")
    }

    /// The form controls whose visible label is `label`: for each string `label` drawn, the nearest control after
    /// it, below it or to its right, within a few lines of it.
    fn labelled(&self, label: &str) -> Vec<Target> {
        let controls: Vec<&Target> = self
            .elements
            .iter()
            .filter(|e| e.visible && CONTROLS.contains(&e.role.as_str()))
            .collect();
        self.runs
            .iter()
            .filter(|r| r.visible && r.text == label)
            .filter_map(|r| {
                let [x, y, w, h] = r.bounds;
                controls
                    .iter()
                    .filter(|c| {
                        let [cx, cy, _, ch] = c.bounds;
                        let after = cy >= y + h / 2 || (cx >= x + w && cy < y + h && cy + ch > y);
                        after && cy - (y + h) <= 4 * h
                    })
                    .min_by_key(|c| ((c.bounds[1] - y).max(0), (c.bounds[0] - x).abs()))
                    .map(|c| (*c).clone())
            })
            .collect()
    }
}

/// A drawn string as a target.
pub fn string(run: &Run) -> Target {
    Target {
        role: "text_run".into(),
        name: Some(run.text.clone()),
        value: None,
        bounds: run.bounds,
        visible: true,
        enabled: true,
        checked: None,
        text: Some(run.text.clone()),
        path: Vec::new(),
    }
}

enum Form<'a> {
    Role(Option<&'a str>, Option<&'a str>),
    Item(&'a str),
    /// #1498: the caret before grapheme `offset` of a text item's source.
    Caret(&'a str, usize),
    Id(&'a str),
    Handle(&'a str),
    Text(&'a str),
    Label(&'a str),
}

/// A locator's one form: `{role, name}` (either may be null, not both), `{item}`, `{id}`, `{handle}`, `{text}` or
/// `{label}`.
fn form(locator: &Value) -> Result<Form<'_>, String> {
    let Some(fields) = locator.as_object() else {
        return Err(format!("a locator is an object, not {locator}"));
    };
    let set: Vec<(&String, &Value)> = fields.iter().filter(|(_, v)| !v.is_null()).collect();
    let text = |key: &str| -> Result<Option<&str>, String> {
        match fields.get(key) {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(s)) => Ok(Some(s.as_str())),
            Some(other) => Err(format!("a locator's {key} is a string, not {other}")),
        }
    };
    let keys: Vec<&str> = set.iter().map(|(k, _)| k.as_str()).collect();
    match keys.as_slice() {
        ["role"] | ["name"] | ["name", "role"] | ["role", "name"] => Ok(Form::Role(text("role")?, text("name")?)),
        ["item"] => Ok(Form::Item(text("item")?.unwrap_or_default())),
        ["item", "offset"] | ["offset", "item"] => match fields["offset"].as_u64() {
            Some(offset) => Ok(Form::Caret(
                text("item")?.unwrap_or_default(),
                offset as usize,
            )),
            None => Err(format!(
                "a caret locator's offset is a grapheme count, not {}",
                fields["offset"]
            )),
        },
        ["id"] => Ok(Form::Id(text("id")?.unwrap_or_default())),
        ["handle"] => Ok(Form::Handle(text("handle")?.unwrap_or_default())),
        ["text"] => Ok(Form::Text(text("text")?.unwrap_or_default())),
        ["label"] => Ok(Form::Label(text("label")?.unwrap_or_default())),
        _ => Err(format!(
            "a locator has one form, {{role, name}}, {{item}}, {{item, offset}}, {{id}}, {{handle}}, {{text}} or {{label}}; this one has {keys:?}"
        )),
    }
}

pub fn contains(outer: [i64; 4], inner: [i64; 4]) -> bool {
    inner[0] >= outer[0]
        && inner[1] >= outer[1]
        && inner[0] + inner[2] <= outer[0] + outer[2]
        && inner[1] + inner[3] <= outer[1] + outer[3]
}
