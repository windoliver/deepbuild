use serde_json::Value;

use super::Boxes;

#[derive(Clone, Copy)]
pub struct Layout(pub fn(&Value) -> Result<Boxes, (String, String)>);

impl std::fmt::Debug for Layout {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Layout")
    }
}

impl PartialEq for Layout {
    fn eq(&self, _: &Layout) -> bool {
        true
    }
}
