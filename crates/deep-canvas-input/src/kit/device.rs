use serde_json::{json, Value};

use super::{bytes_of, fl, layout_of, op};
use crate::device;
use crate::session::{Planted, Session};

pub const KIND: &str = "device";

pub fn description(name: &str) -> Option<&'static str> {
    (name == KIND).then_some("A control that reads a class of device, a pen, touches, motion or MIDI, beside the keyboard control that does the same job when no such device is there.")
}
const CLASS: &str = "midi@1";
const KEYBOARD: &str =
    "its fallback, a control the keyboard operates, which the piece reads for the same job";

fn board(fallback: bool) -> Value {
    let mut c = json!({"kind": KIND, "class": "document", "label": "Kit notes", "role": "application",
        "device": {"class": CLASS}});
    if fallback {
        c["fallback"] = json!("f");
    }
    json!({"format": 1, "id": "doc-control-kit", "profile": "board", "size": [640, 360],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "controls": {
            "c": c,
            "b": {"kind": KIND, "class": "document", "label": "Kit bridge", "role": "application",
                "device": {"class": CLASS, "from": "kit"}, "fallback": "f"},
            "p": {"kind": KIND, "class": "document", "label": "Kit pen", "role": "application",
                "device": {"class": "pen@1"}, "fallback": "f"},
            "h": {"kind": KIND, "class": "document", "label": "Kit hands", "role": "application",
                "device": {"class": device::HANDS}, "fallback": "f"},
            "f": {"kind": "slider", "class": "document", "label": "Kit level", "role": "slider",
                "range": [0, 127], "default": 64, "increment": 1},
        },
        "items": {}})
}

fn note(k: i64) -> Value {
    json!({"port": 0, "status": if k % 2 == 0 { 0x90 } else { 0x80 }, "data1": 60 + k % 12, "data2": 64})
}

fn notes() -> Vec<Value> {
    (0..12)
        .map(|k| json!({"op": "device", "class": CLASS, "value": note(k), "t": fl(1.0 + 0.0731 * k as f64)}))
        .collect()
}

fn play(planted: Planted, fps: (u32, u32), fallback: bool, ops: &[Value]) -> Option<Session> {
    let mut s = Session::new(&board(fallback), [640.0, 360.0], fps, false, planted, &[]).ok()?;
    let frame = deep_canvas::grammar::FLICKS_PER_SECOND * i64::from(fps.1) / i64::from(fps.0);
    let mut shown = 0;
    for o in ops {
        let t = o["t"].as_i64()?;
        while shown + frame < t {
            shown += frame;
            s.op(&op(json!({"op": "advance", "t": shown}))).ok()?;
        }
        s.op(&op(o.clone())).ok()?;
    }
    Some(s)
}

fn read(s: &mut Session, control: &str, t: f64) -> Value {
    let r = s.op(&op(json!({"op": "read", "control": control, "t": fl(t)})));
    r.map_or(Value::Null, |r| r["value"].clone())
}

fn fixture(planted: Planted, fallback: bool) -> Value {
    let hash = |fps: (u32, u32)| {
        play(planted, fps, fallback, &notes()).map_or(Value::Null, |s| json!(s.track.hash()))
    };
    let hashes: Vec<Value> = [(30, 1), (60, 1), (120, 1)].into_iter().map(hash).collect();
    let (recorded, replayed) = match play(planted, (60, 1), fallback, &notes()) {
        Some(mut s) => {
            let recorded = read(&mut s, "c", 2.0);
            let _ = s.op(&op(
                json!({"op": "drag", "at": [10, 10], "delta": [-120, 40], "t": fl(3.0)}),
            ));
            let _ = s.op(&op(json!({"op": "seek", "t": fl(2.0)})));
            (recorded, read(&mut s, "c", 2.0))
        }
        None => (Value::Null, Value::Null),
    };
    let through = fallback.then_some("f");
    let keys = ["ArrowRight", "ArrowRight"];
    let (before, after) = match play(planted, (60, 1), fallback, &[]) {
        Some(mut s) => {
            let before = read(&mut s, "f", 0.5);
            for (i, key) in keys.iter().enumerate() {
                let k = json!({"op": "key", "control": "f", "key": key, "t": fl(1.0 + i as f64 * 0.1), "mods": []});
                let _ = s.op(&op(k));
            }
            (before, read(&mut s, "f", 2.0))
        }
        None => (Value::Null, Value::Null),
    };
    let stamp = |e: &crate::track::Entry| json!({"writer": e.writer.name(), "serial": e.serial});
    let midi = device::named(CLASS)
        .and_then(|c| c.encode(&note(0)).ok())
        .unwrap_or_default();
    let bridge = json!({"op": "bridge", "plugin": "kit", "class": CLASS, "bytes": crate::track::hex(&midi), "t": fl(3.0)});
    let sample = |name: &str| {
        let class = device::named(name)?;
        let bytes = device::recorded(&class).into_iter().next()?.1;
        class.decode(&bytes, false).ok()
    };
    let hardware = |at: f64, name: &str| json!({"op": "device", "class": name, "value": sample(name), "t": fl(at)});
    let ops = [
        notes()[0].clone(),
        bridge,
        hardware(3.5, "pen@1"),
        hardware(4.0, device::HANDS),
    ];
    let input = match play(planted, (60, 1), fallback, &ops) {
        Some(s) => {
            let entries = s.track.entries();
            let on = |id: &str| entries.iter().find(|e| e.control == id).map(stamp);
            let classes = json!({CLASS: on("c"), "pen@1": on("p"), device::HANDS: on("h")});
            let bridge = on("b").map(|mut b| {
                b["class"] = json!(CLASS);
                b
            });
            json!({"hardware": on("c"), "bridge": bridge, "classes": classes, "tool": null, "agent": 0})
        }
        None => Value::Null,
    };
    json!({
        "replay": {"hashes": hashes, "recorded": recorded, "replayed": replayed},
        "keyboard": {"keys": keys, "through": through, "before": before, "after": after},
        "input": input,
    })
}

pub fn value_fields() -> Value {
    json!({"player": "u32", "zero": "zero4", "value": format!("class:{}", device::PLUGIN_CAP)})
}

pub fn entry(planted: Planted, fallback: bool) -> Value {
    let value = value_fields();
    json!({
        "name": KIND,
        "classes": ["document", "viewer"],
        "sources": ["device", "bridge"],
        "value": value,
        "read_region": {"bytes": bytes_of(&value), "layout": layout_of(&value)},
        "role": "application",
        "keyboard": if planted.no_keyboard { "" } else { KEYBOARD },
        "fallback": if fallback { "required" } else { "" },
        "edges": ["zero", "bytes:0"],
        "fixture": fixture(planted, fallback),
    })
}
