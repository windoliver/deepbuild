use deep_canvas_marks::scene::Drawn;
use serde_json::Value;

use crate::refused;

pub(super) fn gpui_lacks(item: &str) -> Value {
    refused("module_missing", &format!("items/{item}"))
}

pub(super) fn gpui_draws<'a>(marks: impl IntoIterator<Item = &'a Drawn>) -> Result<(), Value> {
    match crate::layer::gpui_lacks(marks) {
        Some(item) => Err(gpui_lacks(&item)),
        None => Ok(()),
    }
}
