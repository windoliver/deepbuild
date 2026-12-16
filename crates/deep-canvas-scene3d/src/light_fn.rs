use serde_json::{json, Value};

use crate::light::LightKind;
use crate::scene::Refused;
use crate::spec::{p, P, S};

#[derive(Clone, Debug, PartialEq)]
pub struct LightFunction {
    pub op: String,
    pub flux: bool,
    pub layer: Option<u32>,
}

pub(crate) fn function_params() -> [P; 2] {
    let none = || Value::Null;
    [
        p(
            "function",
            "operator ID | <pack>.<name>@major",
            "",
            none(),
            S,
            none(),
            json!("gobo"),
        ),
        p(
            "normalize",
            "flux | none",
            "",
            json!("flux"),
            S,
            json!("flux"),
            json!("none"),
        ),
    ]
}

pub(crate) fn read(
    kind: LightKind,
    params: &Value,
    field: &dyn Fn(&str) -> String,
) -> Result<Option<LightFunction>, Refused> {
    let Some(f) = params.get("function").filter(|f| !f.is_null()) else {
        return Ok(None);
    };
    let refuse = |k: &str| Refused {
        code: "out_of_range",
        path: field(k),
    };
    let flux = match params.get("normalize").and_then(Value::as_str) {
        None | Some("flux") => true,
        Some("none") => false,
        Some(_) => return Err(refuse("normalize")),
    };
    let op = f
        .as_str()
        .filter(|_| kind != LightKind::Sun)
        .ok_or_else(|| refuse("function"))?;
    Ok(Some(LightFunction {
        op: op.to_string(),
        flux,
        layer: None,
    }))
}
