use std::sync::Arc;

use deep_canvas_marks::look::{self, Look};
use deep_canvas_scene3d::dress::{dress, Dressed};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Assets;
use serde_json::Value;

use super::{absent, maps, Reason, ASSET};

pub(super) fn session_look(def: &Value) -> Option<Look> {
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    look::resolve_in(def, &bundled, look::Distance::WhereStatusShows)
        .or_else(|_| look::unguarded(def, &bundled))
        .ok()
}

pub(super) fn dressed(
    doc: &Value,
    session: Option<&Look>,
    read: Assets<'_>,
) -> Result<(Dressed, Dirt), Reason> {
    let unfit = |code: &str| Reason::from(format!("{code}: {}", &ASSET[1..]));
    let named = doc.pointer(ASSET).and_then(Value::as_str);
    #[cfg(feature = "canvas-fixture")]
    let named = named.filter(|_| !crate::canvas_fixture::draws_default_look());
    let Some(name) = named else {
        let look = session
            .cloned()
            .unwrap_or_else(deep_canvas_marks::modules::clean);
        let dressed = Dressed {
            look: Look3::from_roles(look.light),
            json: Value::Null,
            ty: look.light_type,
            status: look.status,
        };
        return Ok((dressed, None));
    };
    let id = name.split('@').next().unwrap_or(name);
    let sha = doc.pointer(&format!("/assets/{id}/sha256"));
    let bytes =
        (sha.and_then(Value::as_str).and_then(read)).ok_or_else(|| unfit("asset_missing"))?;
    let json: Value = serde_json::from_slice(&bytes).map_err(|_| unfit("bad_look"))?;
    #[cfg(feature = "canvas-fixture")]
    let json = crate::canvas_fixture::drawn_look(json);
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let dressed = dress(doc, json, &bundled, |sha| read(sha)).map_err(unfit)?;
    let json = &dressed.json;
    let finish = json["finish"].as_array().into_iter().flatten();
    let operator = finish
        .filter_map(deep_canvas_effects::look_finish::op_name)
        .next();
    if operator.is_some() {
        return Err(absent("look/finish"));
    }
    let dirt = json["bloom"]["dirt"]["texture"]
        .as_str()
        .filter(|t| *t != "seeded");
    let dirt = dirt
        .map(|sha| maps::dirt(sha, read).map_err(unfit))
        .transpose()?;
    Ok((dressed, dirt))
}

pub(super) type Dirt = Option<Arc<deep_canvas_effects::interp::Image>>;
