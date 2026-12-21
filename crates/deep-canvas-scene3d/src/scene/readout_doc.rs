use deep_canvas_motion::eval;
use deep_canvas_motion::program::{Program, State};
use serde_json::{Map, Value};

use super::Beside;

pub(super) fn readout_doc(
    map: &Map<String, Value>,
    program: &Program,
    state: &State,
    beside: &Beside,
) -> Value {
    let mut shown = eval::shown_doc(map, program, state);
    deep_canvas_marks::data::geo::spikes::shown(&mut shown);
    if let Some(own) = shown.get_mut("items").and_then(Value::as_object_mut) {
        own.extend(
            beside
                .items
                .iter()
                .map(|(id, item)| (id.clone(), item.clone())),
        );
    }
    shown
}
