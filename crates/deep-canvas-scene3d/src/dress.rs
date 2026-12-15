use deep_canvas_marks::color_transform;
use deep_canvas_marks::look::{self, Distance, Refusal};
use serde_json::{json, Value};

use crate::data_roles;
use crate::look::Look3;

#[derive(Clone)]
pub struct Dressed {
    pub look: Look3,
    pub json: Value,
    pub ty: deep_canvas_marks::scene::Type,
    pub status: Option<look::Status>,
}

pub fn binds_status(doc: &Value) -> bool {
    doc.get("status_bindings")
        .and_then(Value::as_object)
        .is_some_and(|b| !b.is_empty())
}

pub fn dress(
    doc: &Value,
    mut json: Value,
    bundled: &[&str],
    file_named: impl FnOnce(&str) -> Option<Vec<u8>>,
) -> Result<Dressed, &'static str> {
    let roles = if binds_status(doc) {
        look::resolve_in(&json, bundled, Distance::Everywhere)
            .map(|l| (l.light, l.light_type, l.status))
    } else {
        look::light_roles(&json, bundled).and_then(|light| {
            let ty = look::light_type(&json, bundled)?;
            Ok((light, ty, None))
        })
    };
    let (light, ty, status) = roles.map_err(|r| match r {
        Refusal::Font(_) => "font_unshippable",
        Refusal::Distance { .. } => data_roles::STATUS_DISTANCE,
        _ => "bad_look",
    })?;
    for (role, [r, g, b]) in &light {
        json["roles"][role] = json!(format!("#{r:02x}{g:02x}{b:02x}"));
    }
    let transform = color_transform::pinned(&json, file_named).map_err(|r| r.code)?;
    let look = Look3::read_admitted(&json, transform).map_err(|_| "bad_look")?;
    if let Some(status) = &status {
        if data_roles::clash(doc, &json, &look, status, "light").is_some() {
            return Err(data_roles::STATUS_DISTANCE);
        }
    }
    Ok(Dressed {
        look,
        json,
        ty,
        status,
    })
}
