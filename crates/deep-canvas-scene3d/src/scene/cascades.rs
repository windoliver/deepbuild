use serde_json::Value;

use super::{num, Cascades, Refused};

impl Default for Cascades {
    fn default() -> Self {
        Cascades {
            count: 3,
            split: 0.5,
            far: None,
            fade: true,
        }
    }
}

pub(super) fn cascades(params: &Value, path: &str) -> Result<Cascades, Refused> {
    let mut c = Cascades::default();
    if let Some(v) = params.get("cascades") {
        c.count = v
            .as_u64()
            .filter(|n| (1..=4).contains(n))
            .ok_or_else(|| Refused {
                code: "out_of_range",
                path: format!("{path}/cascades"),
            })? as u32;
    }
    if let Some(v) = params.get("split") {
        c.split = num(Some(v))
            .filter(|s| (0.0..=1.0).contains(s))
            .ok_or_else(|| Refused {
                code: "out_of_range",
                path: format!("{path}/split"),
            })?;
    }
    match params.get("shadow_far") {
        None => {}
        Some(Value::String(s)) if s == "auto" => {}
        Some(v) => {
            c.far = Some(num(Some(v)).filter(|f| *f >= 0.0).ok_or_else(|| Refused {
                code: "out_of_range",
                path: format!("{path}/shadow_far"),
            })?)
        }
    }
    if let Some(v) = params.get("fade") {
        c.fade = v.as_bool().ok_or_else(|| Refused {
            code: "out_of_range",
            path: format!("{path}/fade"),
        })?;
    }
    Ok(c)
}
