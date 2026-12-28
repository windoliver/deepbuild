use std::collections::HashMap;

use deep_app::views::{Layout, Shell};
use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::SCALE;

pub const CARD: &str = deep_app::card::CARD_ID;

pub fn cover_id(cover: &str) -> String {
    format!("cover-{cover}")
}

struct Covered {
    shell: Entity<Shell>,
    cover: String,
}

impl Render for Covered {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let id = cover_id(&self.cover);
        let layer = div()
            .id(ElementId::Name(id.clone().into()))
            .test_support()
            .accessibility_id(SharedString::from(id))
            .role(Role::Group)
            .absolute()
            .inset_0()
            .bg(rgb(0x20_20_20));
        let layer = match self.cover.as_str() {
            "panel" => deferred(layer).into_any_element(),
            _ => layer.into_any_element(),
        };
        div()
            .size_full()
            .relative()
            .child(self.shell.clone())
            .child(layer)
    }
}

pub fn open_covered(
    options: WindowOptions,
    layout: &Layout,
    cover: &str,
    cx: &mut App,
) -> AnyWindowHandle {
    let cover = cover.to_owned();
    deep_shell::ui::open_window(options, cx, |window, cx| {
        window.set_scale_factor(SCALE);
        let shell = cx.new(|cx| Shell::new(layout, window, cx));
        cx.new(|_| Covered { shell, cover })
    })
    .expect("the covered shell window opens")
    .0
}

pub fn click(
    cx: &mut HeadlessAppContext,
    handle: AnyWindowHandle,
    [x, y, width, height]: [i64; 4],
    scale: f32,
) {
    let position = point(
        px((x + width / 2) as f32 / scale),
        px((y + height / 2) as f32 / scale),
    );
    let modifiers = Modifiers::default();
    for event in [
        MouseMoveEvent {
            position,
            pressed_button: None,
            modifiers,
        }
        .into(),
        MouseDownEvent {
            button: MouseButton::Left,
            position,
            modifiers,
            click_count: 1,
            first_mouse: false,
        }
        .into(),
        MouseUpEvent {
            button: MouseButton::Left,
            position,
            modifiers,
            click_count: 1,
        }
        .into(),
    ] {
        cx.update_window(handle, |_, window, cx| {
            window.dispatch_event(event, cx);
        })
        .expect("the window takes the click");
    }
}

fn device(bounds: Bounds<Pixels>, scale: f32) -> [i64; 4] {
    let at = |value: Pixels| (f32::from(value) * scale).round() as i64;
    let (x0, y0) = (at(bounds.origin.x), at(bounds.origin.y));
    let (x1, y1) = (
        at(bounds.origin.x + bounds.size.width),
        at(bounds.origin.y + bounds.size.height),
    );
    [x0, y0, x1 - x0, y1 - y0]
}

pub fn layers(window: &Window, cover: &str) -> Value {
    let scale = window.scale_factor();
    let wanted = [(CARD.to_owned(), "card"), (cover_id(cover), cover)];
    let found: Vec<(usize, &AccessNode, &str)> = (window.access_nodes().iter().enumerate())
        .filter_map(|(at, node)| {
            let id = node.id.as_deref()?;
            let kind = wanted.iter().find(|(wanted, _)| wanted == id)?.1;
            Some((at, node, kind))
        })
        .collect();
    let card = found.iter().find(|(_, _, kind)| *kind == "card");
    let corners = card.map_or_else(Vec::new, |(_, node, _)| {
        let b = node.bounds;
        let inset = px(1.);
        let (left, top) = (b.origin.x + inset, b.origin.y + inset);
        let (right, bottom) = (
            b.origin.x + b.size.width - inset,
            b.origin.y + b.size.height - inset,
        );
        vec![
            b.center(),
            point(left, top),
            point(right, top),
            point(left, bottom),
            point(right, bottom),
        ]
    });
    let hits: Vec<Value> = corners
        .iter()
        .map(|at| {
            let top = (found.iter())
                .filter(|(_, node, _)| node.bounds.contains(at))
                .max_by_key(|(index, node, _)| (node.band, *index));
            json!({
                "at": [(f32::from(at.x) * scale).round() as i64, (f32::from(at.y) * scale).round() as i64],
                "layer": top.and_then(|(_, node, _)| node.id.clone()),
            })
        })
        .collect();
    json!({
        "layers": found.iter().map(|(_, node, kind)| json!({
            "id": node.id,
            "kind": kind,
            "band": node.band as u8,
            "bounds": device(node.bounds, scale),
        })).collect::<Vec<_>>(),
        "hits": hits,
    })
}

fn rows_of(window: &Window) -> Vec<(String, Bounds<Pixels>)> {
    let mut rows: Vec<(usize, String, Bounds<Pixels>)> = (window.access_nodes().iter())
        .filter(|node| node.role == Some(Role::Row))
        .filter_map(|node| {
            let id = node.id.as_deref()?.strip_prefix("row:")?;
            Some((node.row_index?, id.to_owned(), node.bounds))
        })
        .collect();
    rows.sort_by_key(|(index, _, _)| *index);
    rows.into_iter()
        .map(|(_, id, bounds)| (id, bounds))
        .collect()
}

fn pointer_at(
    cx: &mut HeadlessAppContext,
    handle: AnyWindowHandle,
    at: Point<Pixels>,
) -> Result<(), String> {
    let moved = MouseMoveEvent {
        position: at,
        pressed_button: None,
        modifiers: Modifiers::default(),
    };
    cx.update_window(handle, |_, window, cx| {
        window.dispatch_event(moved.into(), cx)
    })
    .map_err(|error| format!("{error:?}"))?;
    cx.request_frame(handle);
    Ok(())
}

pub fn hover(
    cx: &mut HeadlessAppContext,
    handle: AnyWindowHandle,
    (from, to): (usize, usize),
) -> Result<Value, String> {
    let (rows, scale) = cx
        .update_window(handle, |_, window, _| {
            (rows_of(window), window.scale_factor())
        })
        .map_err(|error| format!("{error:?}"))?;
    if rows.len() <= to {
        return Err(format!(
            "the window draws {} rows, so no row {to} to move the pointer onto",
            rows.len()
        ));
    }
    pointer_at(cx, handle, rows[from].1.center())?;
    let mut steps = Vec::new();
    for at in from..to {
        pointer_at(cx, handle, rows[at + 1].1.center())?;
        let step = cx
            .update_window(handle, |_, window, cx| {
                let names: HashMap<EntityId, String> = deep_app::views::row_view_ids(cx);
                let counts = window.counts();
                let repainted: Vec<String> = (counts.views_painted.iter())
                    .map(|view| match names.get(view) {
                        Some(row) => row.clone(),
                        None => deep_app::views::view_name(*view)
                            .map_or_else(|| format!("view:{view:?}"), str::to_owned),
                    })
                    .collect();
                json!({
                    "from": at,
                    "to": at + 1,
                    "viewsRepainted": counts.views_painted.len(),
                    "repainted": repainted,
                    "damage": counts.damage.iter().map(|rect| device(*rect, scale)).collect::<Vec<_>>(),
                })
            })
            .map_err(|error| format!("{error:?}"))?;
        steps.push(step);
    }
    Ok(json!({
        "rows": rows.iter().enumerate().map(|(index, (id, bounds))| json!({
            "index": index,
            "id": id,
            "bounds": device(*bounds, scale),
        })).collect::<Vec<_>>(),
        "steps": steps,
    }))
}
