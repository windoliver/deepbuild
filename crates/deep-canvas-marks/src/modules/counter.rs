use deep_canvas::schedule::{OpError, Val, View};
use serde_json::Map;

use super::{fields_of, record_of, refused};
use crate::scene::{self, Shown};

pub(super) fn counter(v: &mut View<'_>) -> Result<(), OpError> {
    let item = fields_of(v)?;
    if let Some(copy) = v.typed::<Option<Shown>>("text.copy")? {
        return v.write("text.counter", Val::typed((*copy).clone()));
    }
    let doc = v.document()?;
    let record = record_of(v.outside()?);
    let locale = v.locale()?;
    let id = v.id().unwrap_or_default();
    let empty = Map::new();
    let shown = scene::number_marks::with_planted(v.planted(), || {
        scene::bound_text(
            doc.as_object().unwrap_or(&empty),
            id,
            &item,
            &record,
            locale,
        )
    })
    .map_err(refused)?;
    v.write("text.counter", Val::typed(shown))
}
