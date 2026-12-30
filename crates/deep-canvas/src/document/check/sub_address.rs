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
        (Section::Items, [at, field, component @ ..], _)
            if at == "at"
                && ["rot", "pos", "scale"].contains(&field.as_str())
                && (component.is_empty()
                    || (field == "rot"
                        && matches!(component, [k] if ["0", "1", "2", "3"].contains(&k.as_str()))))
                && kind_text(target) == Some("mesh.asset@1") =>
        {
            Ok(())
        }
        _ => Err(format!(
            "`#{sub}` names a part of {section}/{id}, and only a mark set's row key, followed by \
             one of its columns, or a mesh asset's bone, followed by at/rot, at/pos or at/scale, \
             or at/rot/0 to at/rot/3, names a part in this build"
        )),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn names_a_part(kind: &str, address: &str) -> bool {
        let path = Path::parse(address).unwrap();
        let sub = path.sub().unwrap().to_string();
        resolve_sub(&json!({"kind": kind, "params": {}}), &path, &sub).is_ok()
    }

    #[test]
    fn a_mesh_assets_bone_takes_a_whole_field_or_one_number_of_its_rotation() {
        for field in ["at/rot", "at/pos", "at/scale", "at/rot/0", "at/rot/3"] {
            let address = format!("items/arm#hand/{field}");
            assert!(names_a_part("mesh.asset@1", &address), "{address}");
            assert!(!names_a_part("mark.box@1", &address), "{address} on a box");
        }
        for field in [
            "at/rot/4",
            "at/rot/x",
            "at/rot/0/1",
            "at/pos/0",
            "at/scale/1",
            "at/skew/0",
        ] {
            let address = format!("items/arm#hand/{field}");
            assert!(!names_a_part("mesh.asset@1", &address), "{address}");
        }
    }
}
