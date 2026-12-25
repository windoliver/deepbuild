use deep_canvas_motion::looks::Worn;
use deep_canvas_scene3d::dress::{dress, Dressed};
use deep_canvas_scene3d::scene::has_3d;
use serde_json::Value;

type Read<'a> = &'a dyn Fn(&str) -> Option<Vec<u8>>;

pub(crate) fn look_def(doc: &Value, name: &str, read: Read<'_>) -> Result<Value, &'static str> {
    let id = name.split('@').next().unwrap_or(name);
    let sha = doc.pointer(&format!("/assets/{id}/sha256"));
    let bytes = (sha.and_then(Value::as_str).and_then(read)).ok_or("asset_missing")?;
    serde_json::from_slice(&bytes).map_err(|_| "bad_look")
}

pub(crate) fn of_shots(doc: &Value, read: Read<'_>) -> Result<Option<Worn<Dressed>>, String> {
    if !has_3d(doc) {
        return Ok(None);
    }
    let faces: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let worn = Worn::of(doc, |name| {
        let dressed = dress(doc, look_def(doc, name, read)?, &faces, read)?;
        Ok((dressed.json.clone(), dressed))
    });
    worn.map_err(|r| format!("{}: {}", r.code, r.path))
}
