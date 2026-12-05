use serde_json::{Map, Value};

use super::{num, refuse, Planted, Refused, TextSpec};

pub(crate) fn counter_of(item: &Value) -> Option<&Map<String, Value>> {
    item.get("params")?.get("text")?.get("counter")?.as_object()
}

pub(crate) fn template_of(item: &Value) -> Option<&str> {
    item.get("params")?.get("template")?.as_str()
}

pub(super) fn flow_of(params: &Map<String, Value>, path: &str) -> Result<deep_text::Flow, Refused> {
    let rl = match params.get("flow") {
        None => return Ok(deep_text::Flow::Horizontal),
        Some(Value::String(f)) if f == "horizontal" => return Ok(deep_text::Flow::Horizontal),
        Some(Value::String(f)) if f == "vertical_rl" => true,
        Some(Value::String(f)) if f == "vertical_lr" => false,
        Some(_) => return refuse("bad_doc", format!("{path}/params/flow")),
    };
    let upright = match params.get("upright") {
        None => false,
        Some(Value::String(u)) if u == "auto" => false,
        Some(Value::String(u)) if u == "all" => true,
        Some(_) => return refuse("bad_doc", format!("{path}/params/upright")),
    };
    let combine = match params.get("combine_upright") {
        None => 2,
        Some(n) => match n.as_u64().filter(|n| *n <= 4) {
            Some(n) => n as u8,
            None => return refuse("bad_doc", format!("{path}/params/combine_upright")),
        },
    };
    let height = params.get("box").and_then(|b| num(b.get("h")));
    Ok(deep_text::Flow::Vertical(deep_text::Columns {
        upright,
        combine,
        height: height.map(|h| h as f32),
        ..deep_text::Columns::new(rl)
    }))
}

impl TextSpec {
    pub(super) fn planted(mut self, planted: Planted) -> TextSpec {
        if let (Planted::Vertical(p), deep_text::Flow::Vertical(c)) = (planted, &mut self.flow) {
            let _ = (c, p);
        }
        self
    }
}
