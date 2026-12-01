use std::sync::Arc;

use deep_canvas_media::mix::Source;
use deep_canvas_media::FLICKS;
use serde_json::json;

use crate::hub::Hub;

#[test]
fn a_voice_heard_from_a_body_follows_its_items_position_keys() {
    let doc = json!({
        "scene": {
            "camera": {"position": [0, 0, 0], "forward": [0, 0, -1]},
            "items": {"car": {"body": 7, "position": {"keys": [
                {"t": 0, "value": [0, 0, -10], "interp": "linear"},
                {"t": 2 * FLICKS, "value": [0, 0, -60], "interp": "linear"},
            ]}}},
        },
        "occurrences": {"horns": [{"t": 0, "kind": "horn", "a": 7, "b": 0}]},
        "spawns": {"horn": {
            "on": {"list": "horns"},
            "play": {"src": {"asset": "tone"}, "in": 0, "out": 2 * FLICKS},
            "at": "a",
            "distance": {"rolloff": 0},
            "air": {},
        }},
    });
    let tone = Arc::new(Source {
        rate: 48_000,
        channels: 1,
        samples: vec![0.0; 96_000].into(),
        loop_region: None,
    });
    let (strips, _) =
        Hub::voices(&doc, 0, None, &mut |_| Ok(tone.clone())).expect("the spawn plans");
    let emitter = strips[0]
        .emitter
        .as_ref()
        .expect("a voice at a body is heard from it");
    let z = |t: i64| (emitter.place)(t).source[2];
    assert_eq!(
        [z(0), z(FLICKS), z(2 * FLICKS), z(3 * FLICKS)],
        [-10.0, -35.0, -60.0, -60.0]
    );
    let air = emitter.air.expect("the voice has air");
    assert!(air.lowpass.is_some() && air.send.is_none());
}
