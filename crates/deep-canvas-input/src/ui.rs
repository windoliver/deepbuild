use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::registry::fields::{Closure, NOTHING};
use deep_canvas::registry::Registrar;
use serde_json::{json, Value};
use taffy::prelude::*;

pub mod scroll;
pub mod tabs;
pub mod tree;

pub const SCROLL: &str = "ui.scroll@1";
pub const TREE: &str = "ui.tree@1";
pub const TABS: &str = "ui.tabs@1";
pub const SKIPS_FOLLOW_FOCUS: &str = "ui_skips_follow_focus";
pub const TABS_HIT_INACTIVE: &str = "ui_tabs_hit_inactive_panes";
pub const PLANTED: [&str; 2] = [SKIPS_FOLLOW_FOCUS, TABS_HIT_INACTIVE];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Nav {
    Up,
    Down,
    Left,
    Right,
    Home,
    End,
    PageUp,
    PageDown,
}

impl Nav {
    pub fn of_key(key: &str) -> Option<Nav> {
        Some(match key {
            "ArrowUp" => Nav::Up,
            "ArrowDown" => Nav::Down,
            "ArrowLeft" => Nav::Left,
            "ArrowRight" => Nav::Right,
            "Home" => Nav::Home,
            "End" => Nav::End,
            "PageUp" => Nav::PageUp,
            "PageDown" => Nav::PageDown,
            _ => return None,
        })
    }

    pub fn of_pad(button: &str) -> Option<Nav> {
        Some(match button {
            "up" => Nav::Up,
            "down" => Nav::Down,
            "left" => Nav::Left,
            "right" => Nav::Right,
            _ => return None,
        })
    }
}

pub fn frame(params: &Value) -> Option<[f64; 4]> {
    let b: Vec<f64> = params
        .get("box")?
        .as_array()?
        .iter()
        .filter_map(Value::as_f64)
        .collect();
    match b[..] {
        [x, y, w, h] if w >= 0.0 && h >= 0.0 => Some([x, y, w, h]),
        _ => None,
    }
}

pub fn clip(b: [f64; 4], to: [f64; 4]) -> [f64; 4] {
    let x0 = b[0].max(to[0]);
    let y0 = b[1].max(to[1]);
    let x1 = (b[0] + b[2]).min(to[0] + to[2]);
    let y1 = (b[1] + b[3]).min(to[1] + to[3]);
    [x0, y0, (x1 - x0).max(0.0), (y1 - y0).max(0.0)]
}

pub fn inside(r: [f64; 4], p: [f64; 2]) -> bool {
    p[0] >= r[0] && p[0] < r[0] + r[2] && p[1] >= r[1] && p[1] < r[1] + r[3]
}

pub fn number(params: &Value, name: &str, default: f64) -> f64 {
    params
        .get(name)
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(default)
}

pub fn flag(params: &Value, name: &str, default: bool) -> bool {
    params.get(name).and_then(Value::as_bool).unwrap_or(default)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Span {
    Fixed(f64),
    Fill,
}

pub fn split(frame: [f64; 4], across: bool, spans: &[Span]) -> Vec<[f64; 4]> {
    let mut taffy: TaffyTree<()> = TaffyTree::new();
    taffy.disable_rounding();
    let leaves: Vec<NodeId> = spans
        .iter()
        .filter_map(|s| {
            let (basis, grow) = match s {
                Span::Fixed(v) => (*v as f32, 0.0),
                Span::Fill => (0.0, 1.0),
            };
            taffy
                .new_leaf(Style {
                    flex_basis: length(basis),
                    flex_grow: grow,
                    flex_shrink: 0.0,
                    ..Default::default()
                })
                .ok()
        })
        .collect();
    let root = taffy.new_with_children(
        Style {
            display: Display::Flex,
            flex_direction: if across {
                FlexDirection::Row
            } else {
                FlexDirection::Column
            },
            size: Size {
                width: length(frame[2] as f32),
                height: length(frame[3] as f32),
            },
            ..Default::default()
        },
        &leaves,
    );
    let laid = root
        .ok()
        .filter(|root| taffy.compute_layout(*root, Size::MAX_CONTENT).is_ok());
    leaves
        .iter()
        .map(|leaf| match (laid, taffy.layout(*leaf)) {
            (Some(_), Ok(l)) => [
                frame[0] + f64::from(l.location.x),
                frame[1] + f64::from(l.location.y),
                f64::from(l.size.width),
                f64::from(l.size.height),
            ],
            _ => [frame[0], frame[1], 0.0, 0.0],
        })
        .collect()
}

pub fn rect(id: String, order: &str, b: [f64; 4], role: &str, outline: bool) -> (String, Value) {
    let paint = if outline {
        json!({"stroke": {"role": role, "width": 2}})
    } else {
        json!({"fill": {"role": role}})
    };
    let item = json!({"id": id, "kind": "rect@1", "name": id, "role": "decoration", "order": order,
        "params": {"box": b, "paint": paint}});
    (id, item)
}

pub fn label(id: String, order: &str, b: [f64; 4], text: &str) -> (String, Value) {
    let size = (b[3] * 0.55).clamp(6.0, 48.0);
    let item = json!({"id": id, "kind": "text@1", "name": id, "role": "decoration", "order": order,
        "at": {"pos": [b[0] + 4.0, b[1] + (b[3] - size).max(0.0) / 2.0, 0]},
        "params": {"text": text, "size": size, "box": {"w": (b[2] - 4.0).max(1.0), "h": size}, "max_lines": 1}});
    (id, item)
}

fn field(name: &'static str, form: &'static str, default: Value) -> Param {
    Param {
        name,
        ty: ParamType::Json(form),
        unit: "",
        default,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    }
}

fn length_field(name: &'static str, default: f64) -> Param {
    Param {
        name,
        ty: ParamType::F32,
        unit: "u",
        default: json!(default),
        min: Some(0.0),
        max: None,
        minor: 0,
        module: "",
        operator: "",
    }
}

fn kind(name: &'static str, params: Vec<Param>) -> Entry {
    Entry {
        family: "ui",
        name,
        versions: vec![Version {
            major: 1,
            minor: 0,
            params,
        }],
        migrations: Vec::new(),
    }
}

fn boxed(params: &Value) -> Value {
    json!({"box": frame(params).unwrap_or([0.0; 4]), "paint": {"fill": {"role": "muted"}}})
}

fn bar_modes() -> Closure {
    Closure::closed(
        "determinism",
        "a scroll needs a bar other than never, when its content passes its box, or always",
        NOTHING,
    )
}

pub fn register(r: &mut Registrar) {
    let modes = "off | auto | show";
    let frame = || field("box", "[x: u, y: u, w: u, h: u]", Value::Null);
    r.kind(
        kind(
            "scroll",
            vec![
                frame(),
                field("rows", "{count: u32, height?: u, width?: u}", Value::Null),
                field("follow_focus", "bool", json!(true)),
                field("h_mode", modes, json!("auto")),
                field("v_mode", modes, json!("auto")),
            ],
        ),
        &[],
        "rect@1",
    )
    .drawn(boxed)
    .described("a scrolled list of rows that draws and hit-tests only the rows its viewport shows, following focus")
    .closes("h_mode", bar_modes())
    .closes("v_mode", bar_modes());
    r.kind(
        kind(
            "tree",
            vec![
                frame(),
                field(
                    "rows",
                    "[{id: ID, parent?: ID, label?: text, open?: bool}] ≤ 10000",
                    Value::Null,
                ),
                field("hide_root", "bool", json!(false)),
                field("wrap", "bool", json!(true)),
                length_field("row", 24.0),
                length_field("indent", 16.0),
            ],
        ),
        &[],
        "rect@1",
    )
    .drawn(boxed)
    .described("rows in a hierarchy that open and close, walked by keys that wrap past either end");
    r.kind(
        kind(
            "tabs",
            vec![
                frame(),
                field("tabs", "[item ID] ≤ 64", Value::Null),
                field("active", "i32 | <logic ID>.<array>", json!(0)),
                length_field("bar", 32.0),
            ],
        ),
        &[],
        "rect@1",
    )
    .drawn(boxed)
    .described("panes behind headers, one shown at a time; the others never draw or take input");
}
