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

pub fn entry(class: &Class) -> Value {
    let fixture = device::fixture(class, &device::recorded(class), Replica::default(), true);
    class.entry(fixture, &backends())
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
        };
        out.push((WIDE.into(), entry(&wide)));
    }
    out
}
