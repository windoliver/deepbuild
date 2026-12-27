//! #182: a character body's readings after a step, and its own state as a reply holds it.

use super::shape_use;
pub use super::PLANTED;
use crate::Rapier;
use deep_canvas_physics::backend::{Backend, CharacterState};
use deep_canvas_physics::doc::{Read, World};
use serde_json::{json, Value};

/// Each character output's reading after a step into `t`'s readings: grounded, sliding or
/// crouched, 0 or 1; (#2248) each valued output's value after it into `t`'s values (reading.rs);
/// and the character bodies' states.
pub(super) fn readings(
    b: &Rapier,
    w: &World,
    (joints, inputs): (
        &[deep_canvas_physics::backend::JointState],
        Option<&Vec<deep_canvas_physics::backend::Input>>,
    ),
    read: Option<&deep_canvas_physics::backend::State>,
    t: &mut super::Trace,
) -> Vec<CharacterState> {
    let walkers = b.characters();
    let own = |o: &deep_canvas_physics::doc::Output| o.read.of_character() && !o.valued();
    for (id, o) in w.outputs.iter().filter(|(_, o)| own(o)) {
        if let Some(c) = walkers.iter().find(|x| x.id == o.from) {
            let on = match o.read {
                Read::Grounded => c.grounded,
                Read::Sliding => c.sliding,
                Read::Seated => c.seated.is_some(),
                _ => c.crouched,
            };
            let e = t.readings.entry(id.clone()).or_insert((false, Vec::new()));
            e.1.push([f64::from(u8::from(on)), 0.0]);
        }
    }
    if let Some(s) = read {
        deep_canvas_physics::reading::take(
            s,
            w,
            (joints, &walkers),
            (&mut t.change, inputs.map_or(&[][..], Vec::as_slice)),
            &mut t.values,
        );
    }
    walkers
}

/// Body `id`'s state as a reply holds it, with its own state when it is a character body, each
/// shape use it touches named.
pub(super) fn with_character(
    mut state: Value,
    id: &str,
    walkers: &[CharacterState],
    w: &World,
) -> Value {
    if let Some(c) = walkers.iter().find(|c| c.id == id) {
        let touching: Vec<Value> = c.touching.iter().map(|r| shape_use(w, r)).collect();
        state["character"] = json!({"wants": c.wants, "vertical": c.vertical, "grounded": c.grounded,
                                    "sliding": c.sliding, "crouched": c.crouched, "touching": touching,
                                    "stands_on": c.stands_on, "carried": c.carried,
                                    "seated": c.seated});
        if let Some(k) = c.knocked {
            state["character"]["knocked"] = json!(k);
        }
    }
    state
}
