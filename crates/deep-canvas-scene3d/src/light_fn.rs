use serde_json::Value;

use crate::light::LightKind;
use crate::scene::{bad, Refused};
use crate::spec::{from_default, P, S};

#[derive(Clone, Debug, PartialEq)]
pub struct LightFunction {
    pub op: String,
    pub flux: bool,
    pub layer: Option<u32>,
}

pub(crate) fn function_params() -> [P; 2] {
    let none = || Value::Null;
    [
        from_default(
            "function",
            "operator ID | <pack>.<name>@major",
            "",
            S,
            none(),
            "gobo",
        ),
        from_default("normalize", "flux | none", "", S, "flux", "none"),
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
    let refuse = |k: &str| bad("out_of_range", field(k));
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
