use std::collections::BTreeMap;

use serde_json::{json, Value};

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

    pub(super) fn pressed(&self, pause: &[String]) -> &'static str {
        match self {
            Input::Key(k) => match k.as_str() {
                "ArrowUp" | "Shift+Tab" => "up",
                "ArrowDown" | "Tab" => "down",
                "ArrowLeft" => "left",
                "ArrowRight" => "right",
                "Enter" | "Space" | " " => "confirm",
                "Escape" => "back",
                _ => "",
            },
            Input::Pad(p) => match p.as_str() {
                "up" => "up",
                "down" => "down",
                "left" => "left",
                "right" => "right",
                "south" => "confirm",
                "east" => "back",
                p if pause.iter().any(|b| b == p) => "pause",
                _ => "",
            },
            Input::Tap(_) | Input::Drag(_) => "",
        }
    }
}

pub type Inputs = BTreeMap<i64, Input>;

pub fn inputs_of(list: &Value) -> Option<Inputs> {
    let step = |v: &Value| v.get("step")?.as_i64().filter(|k| *k >= 0);
    let each = |v: &Value| Some((step(v)?, Input::parse(v)?));
    list.as_array()?.iter().map(each).collect()
}
