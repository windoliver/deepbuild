use super::{checked, Plants};
use crate::budget::tests::{picture_pass_payload, refused_naming_picture};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use serde_json::json;

#[test]
fn envelope_refuses_a_pass_reading_an_image_it_does_not_hold() {
    let doc = picture_pass_payload("envelope");
    let look = deep_canvas_effects::particles::neutral_look(&json!({}));
    let look = Look3::read(&look).expect("the look reads");
    let look = crate::flat::CallLook::of(look, &json!({}));
    let refusal = checked(
        &doc,
        &look,
        "agent:alpha",
        Some([64, 64]),
        &mut Labels::new(),
        &Plants::of(None),
        None,
        None,
    )
    .err()
    .expect("the document is refused, not measured on its fallback");
    assert!(
        refused_naming_picture(&refusal),
        "asset_missing naming picture: {refusal}"
    );
}
