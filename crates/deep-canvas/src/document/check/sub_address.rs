use serde_json::Value;

use crate::document::{kind_text, member};
use crate::grammar::{Path, Section};

pub fn resolve_sub(target: &Value, path: &Path, sub: &str) -> Result<(), String> {
    let (id, section) = (path.id().as_str(), path.section().as_str());
    let params = member(target, "params").and_then(Value::as_object);
    match (path.section(), path.fields(), params) {
        (Section::Items, [column], Some(params)) if params.contains_key("columns") => {
            crate::document::rows::row_column(params, sub, column)
                .map_err(|what| format!("`#{sub}` names no row of {section}/{id}: {what}"))
        }
        (Section::Items, [at, field], _)
            if at == "at"
                && ["rot", "pos", "scale"].contains(&field.as_str())
                && kind_text(target) == Some("mesh.asset@1") =>
        {
            Ok(())
        }
        _ => Err(format!(
            "`#{sub}` names a part of {section}/{id}, and only a mark set's row key, followed by \
             one of its columns, or a mesh asset's bone, followed by at/rot, at/pos or at/scale, \
             or in a driver's target by at/rot/0 to at/rot/3, names a part in this build"
        )),
    }
}
