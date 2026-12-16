use serde_json::{json, Value};

use crate::device::{self, Class, Replica, Shape, Ty};

pub const WIDE: &str = "test.wide@1";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fault {
    None,
    PenF32,
    Wide129,
}

pub fn backends() -> Vec<(&'static str, &'static str)> {
    vec![
        ("macos", "input.macos"),
        ("web", "input.web"),
        ("test", "input.test"),
    ]
}

pub fn backends_of(class: &Class) -> Vec<(&'static str, &'static str)> {
    match class.name.as_str() {
        device::HANDS => vec![("macos", "input.macos"), ("test", device::CLIP)],
        _ => backends(),
    }
}

pub const CAMERA_ACCESS: &str = "the camera, for input: started only by your press on the piece's camera control in its view, with a gesture serial, behind the OS permission; held while the piece plays live and has focus; keeps no frame; never started by an agent, a plug-in or a timer";

pub fn entry(class: &Class) -> Value {
    let fixture = device::fixture(class, &device::recorded(class), Replica::default(), true);
    let mut v = class.entry(fixture, &backends_of(class));
    if class.name == device::HANDS {
        v["access"] = json!(CAMERA_ACCESS);
    }
    v
}

pub fn entries(fault: Fault) -> Vec<(String, Value)> {
    let mut out: Vec<(String, Value)> = (device::first_party().iter())
        .map(|c| {
            let mut v = entry(c);
            if fault == Fault::PenF32 && c.name == "pen@1" {
                v["fields"]["pressure"] = json!("f32");
                v["bytes"] = json!(c.bytes() + 2);
            }
            (c.name.clone(), v)
        })
        .collect();
    if fault == Fault::Wide129 {
        let wide = Class {
            name: WIDE.into(),
            fields: vec![("blob".into(), Shape::Array(Ty::U8, 129))],
            max_per_step: 1,
            class: "document".into(),
            plugin: None,
            declared_types: None,
            body: false,
        };
        out.push((WIDE.into(), entry(&wide)));
    }
    out
}
