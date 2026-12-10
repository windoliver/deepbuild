use serde_json::{json, Map, Value};

use super::{bytes_of, fl, layout_of, op, rect};
use crate::session::{Planted, Session};

pub const KINDS: [&str; 4] = ["point", "actions", "text", "scroll"];

const VIEW: [f64; 2] = [640.0, 360.0];
const OVER: [f64; 2] = [330.0, 120.0];

struct Kind {
    role: &'static str,
    keyboard: &'static str,
    classes: &'static [&'static str],
    sources: &'static [&'static str],
    edges: &'static [&'static str],
    value: Value,
    fields: Value,
    items: Vec<Value>,
    gesture: Vec<Value>,
    keys: Vec<&'static str>,
    tool: Value,
}

fn key(name: &str, t: f64) -> Value {
    json!({"op": "key", "control": "c", "key": name, "t": fl(t), "mods": []})
}

fn held(code: &str, phase: &str, t: f64) -> Value {
    json!({"op": "key", "code": code, "phase": phase, "t": fl(t)})
}

fn pointer(phase: &str, t: f64) -> Value {
    json!({"op": "pointer", "phase": phase, "at": OVER, "t": fl(t), "mods": []})
}

fn wheel(t: f64) -> Value {
    json!({"op": "scroll", "phase": "change", "at": OVER, "delta": [0, 1], "unit": "line", "t": fl(t)})
}

fn kind(name: &str) -> Option<Kind> {
    Some(match name {
        "point" => Kind {
            role: "grid",
            keyboard: "on a grid the arrows move the focused cell and Enter writes a press and a release there",
            classes: &["document", "viewer"],
            sources: &["pointer", "keys"],
            edges: &["none"],
            value: json!({"phase": "u8", "button": "u8", "mods": "u8", "flags": "u8", "zero_a": "zero4",
                "at": "f64x3", "set": "u32", "zero_b": "zero4", "key": "i64x2", "corners": "f64x12",
                "normal": "f64x3", "uv": "f64x2", "face": "u32", "zero_c": "zero4", "ray": "f64x6"}),
            fields: json!({"on": "cells"}),
            items: vec![json!({"id": "cells", "kind": "test.rect@1", "layer": "main", "name": "cells", "order": "a2",
                "params": {"w": 320, "h": 160, "fill": [255, 255, 255], "grid": {"cell": [40, 40], "size": [8, 4]}},
                "at": {"pos": [180, 80, 0]}})],
            gesture: vec![pointer("down", 1.0123), pointer("up", 1.1049)],
            keys: vec!["ArrowRight", "Enter"],
            tool: Value::Null,
        },
        "actions" => Kind {
            role: "application",
            keyboard: "each action's key chord presses it, and a key held past its delay repeats at its rate",
            classes: &["document"],
            sources: &["keys", "pad", "pointer"],
            edges: &["first", "last"],
            value: json!({"tag": "u32", "action, stick, trigger, cause or raw": "u32", "repeat, x, dx or value": "i32",
                "y or dy": "i32"}),
            fields: json!({"actions": {"go": {"keys": ["KeyW"], "key_repeat": {"delay": 0.1, "rate": 10}, "release": true},
                "stop": {"keys": ["KeyS"]}}, "look": {"lock_end": true}}),
            items: Vec::new(),
            gesture: vec![held("KeyW", "down", 1.0123), json!({"op": "lock", "t": fl(1.2)}),
                held("Escape", "down", 1.3071), held("KeyW", "up", 1.5003)],
            keys: vec!["KeyS"],
            tool: Value::Null,
        },
        "text" => Kind {
            role: "textbox",
            keyboard: "typing fills the field, Enter commits one line and Cmd+Enter many, Escape goes back to the last commit",
            classes: &["document"],
            sources: &["keys"],
            edges: &["empty", "bytes:256"],
            value: json!({"length": "u32", "bytes": "utf8:256", "zero": "zero4"}),
            fields: json!({"text": {"max_bytes": 256, "lines": "one"}}),
            items: Vec::new(),
            gesture: vec![key("o", 1.0123), key("k", 1.0501), key("Enter", 1.1049)],
            keys: vec!["h", "i", "Enter"],
            tool: json!("set by the tool"),
        },
        "scroll" => Kind {
            role: "scrollbar",
            keyboard: "with focus the arrows move a step, Page Up and Page Down a page, Home and End go to the ends",
            classes: &["view", "document"],
            sources: &["wheel", "keys"],
            edges: &["min", "max"],
            value: json!({"position": "i32", "delta": "i32"}),
            fields: json!({"default": 0, "scroll": {"step": 24, "range": [0, 20], "area": "box"}}),
            items: Vec::new(),
            gesture: vec![wheel(1.0123), wheel(1.0501), wheel(1.1049)],
            keys: vec!["ArrowDown", "PageDown", "End"],
            tool: Value::Null,
        },
        _ => return None,
    })
}

pub fn description(name: &str) -> Option<&'static str> {
    Some(match name {
        "point" => "A press on a grid cell or on a surface in 3D, read as what it hit: the cell, the point, its corners, normal, uv, face and the ray to it.",
        "actions" => "Game actions bound to key chords, pad sticks, triggers and the pointer, each pressed, repeated while held at its rate, and released.",
        "text" => "A field of up to 256 bytes typed from the keyboard, committed one line on Enter or many on Cmd+Enter, and put back on Escape.",
        "scroll" => "A position along a range moved by the wheel or by arrow, page and end keys, a step or a page at a time, held between its ends.",
        _ => return None,
    })
}

pub fn edges(name: &str) -> Option<&'static [&'static str]> {
    kind(name).map(|kind| kind.edges)
}

pub fn held_as(name: &str, edge: Value) -> Value {
    match name {
        "actions" => json!({"action": edge, "repeat": 0}),
        "point" => json!({"phase": "press", "button": "primary",
            "mods": {"shift": false, "ctrl": false, "alt": false, "meta": false}}),
        _ => edge,
    }
}

fn board(name: &str, kind: &Kind) -> Value {
    let mut control = json!({"kind": name, "class": "document", "label": "Kit", "role": kind.role});
    for (field, value) in kind.fields.as_object().into_iter().flatten() {
        control[field] = value.clone();
    }
    let mut items = Map::new();
    items.insert(
        "cam".into(),
        json!({"id": "cam", "kind": "camera@1", "layer": "main", "name": "Camera", "order": "a0",
            "params": {"projection": "orthographic", "target": [320, 180, 0], "view_width": 640}}),
    );
    for item in
        std::iter::once(rect("box", 300.0, 100.0, 60.0, 40.0)).chain(kind.items.iter().cloned())
    {
        items.insert(item["id"].as_str().unwrap_or("").to_string(), item);
    }
    json!({"format": 1, "id": "doc-control-kit", "profile": "board", "size": VIEW, "camera": "cam",
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "controls": {"c": control}, "items": Value::Object(items)})
}

fn play(
    name: &str,
    kind: &Kind,
    planted: Planted,
    fps: (u32, u32),
    ops: &[Value],
) -> Option<Session> {
    let mut session = Session::new(&board(name, kind), VIEW, fps, false, planted, &[]).ok()?;
    let frame = deep_canvas::grammar::FLICKS_PER_SECOND * i64::from(fps.1) / i64::from(fps.0);
    let mut shown = 0;
    for o in ops {
        let t = o["t"].as_i64()?;
        while shown + frame < t {
            shown += frame;
            session.op(&op(json!({"op": "advance", "t": shown}))).ok()?;
        }
        match o["op"] == "lock" {
            true => _ = session.lock_look("primary"),
            false => _ = session.op(&op(o.clone())).ok()?,
        }
    }
    Some(session)
}

fn read(session: &mut Session, t: f64) -> Value {
    let read = session.op(&op(json!({"op": "read", "control": "c", "t": fl(t)})));
    read.map_or(Value::Null, |r| r["value"].clone())
}

fn fixture(name: &str, kind: &Kind, planted: Planted) -> Value {
    let rates = [(30, 1), (60, 1), (120, 1)];
    let hash = |fps: &(u32, u32)| {
        let played = play(name, kind, planted, *fps, &kind.gesture);
        played.map_or(Value::Null, |s| json!(s.track.hash()))
    };
    let hashes: Vec<Value> = rates.iter().map(hash).collect();
    let (recorded, replayed) = match play(name, kind, planted, (60, 1), &kind.gesture) {
        Some(mut s) => {
            let recorded = read(&mut s, 2.0);
            let _ = s.op(&op(
                json!({"op": "drag", "at": [10, 10], "delta": [-120, 40], "t": fl(3.0)}),
            ));
            let _ = s.op(&op(json!({"op": "seek", "t": fl(2.0)})));
            (recorded, read(&mut s, 2.0))
        }
        None => (Value::Null, Value::Null),
    };
    let (before, after) = match play(name, kind, planted, (60, 1), &[]) {
        Some(mut s) => {
            let before = read(&mut s, 0.5);
            for (i, name) in kind.keys.iter().enumerate() {
                let _ = s.op(&op(key(name, 1.0 + i as f64 * 0.1)));
            }
            let count = s.track.len();
            (json!([before, 0]), json!([read(&mut s, 2.0), count]))
        }
        None => (Value::Null, Value::Null),
    };
    let stamp = |e: &crate::track::Entry| json!({"writer": e.writer.name(), "serial": e.serial});
    let stamped = |e: &crate::track::Entry| json!({"writer": e.writer.name(), "serial": e.serial, "value": e.value});
    let input = match play(name, kind, planted, (60, 1), &kind.gesture) {
        Some(mut s) => {
            let entries = s.track.entries();
            let unstamped = entries.iter().find(|e| e.serial.is_none());
            let gesture = unstamped.or(entries.first()).map(stamped);
            let n = s.track.len();
            let _ = s.op(&op(
                json!({"op": "tool", "control": "c", "value": kind.tool, "t": fl(3.0)}),
            ));
            let tool = s.track.entries()[n..].first().map(stamp);
            let agent = s.agent_pointer("c", OVER, fl(4.0)).unwrap_or(0);
            json!({"gesture": gesture, "tool": tool, "agent": agent})
        }
        None => Value::Null,
    };
    json!({
        "replay": {"hashes": hashes, "recorded": recorded, "replayed": replayed},
        "keyboard": {"keys": kind.keys, "before": before, "after": after},
        "input": input,
    })
}

pub fn entry(name: &str, planted: Planted) -> Value {
    let Some(kind) = kind(name) else {
        return Value::Null;
    };
    json!({
        "name": name,
        "classes": kind.classes,
        "sources": kind.sources,
        "value": kind.value.clone(),
        "read_region": {"bytes": bytes_of(&kind.value), "layout": layout_of(&kind.value)},
        "role": kind.role,
        "keyboard": if planted.no_keyboard { "" } else { kind.keyboard },
        "edges": if planted.no_edges { &[][..] } else { kind.edges },
        "fixture": fixture(name, &kind, planted),
    })
}
