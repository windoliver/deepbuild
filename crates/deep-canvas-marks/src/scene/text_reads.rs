use serde_json::{Map, Value};

use super::{num, refuse, role, Palette, Planted, Refused, TextRun, TextSpec, Type};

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
            c.planted = p;
        }
        self
    }
}

pub(super) fn text_runs(
    (palette, ty): (&Palette, &Type),
    params: &Map<String, Value>,
    path: &str,
    code: Option<&crate::code::Display>,
) -> Result<Vec<TextRun>, Refused> {
    let mut out = Vec::new();
    let list = params.get("runs").and_then(Value::as_array);
    for (i, run) in list.into_iter().flatten().enumerate() {
        let index = |k: &str| run.get(k).and_then(Value::as_u64).map(|n| n as usize);
        let (Some(from), Some(to), Some(Value::String(name))) =
            (index("from"), index("to"), run.get("role"))
        else {
            continue;
        };
        if from >= to {
            continue;
        }
        let at = format!("{path}/params/runs/{i}/role");
        out.push(TextRun {
            from,
            to,
            color: role(palette, run.get("role"), &at)?,
            role: name.clone(),
            opacity: 1.0,
        });
    }
    crate::code::runs((palette, ty), params, code, path, out)
}
