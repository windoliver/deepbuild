//! The media module's own fixtures.

use serde_json::{json, Value};

/// A board whose noise bed plays into a bus with a reverb: the carried-state part seeks from the
/// reverb's checkpoints, its tail among them.
pub fn reverb_board() -> Value {
    json!({
        "format": 1, "profile": "board", "title": "A room",
        "description": "A click train played into a bus whose reverb keeps ringing, for the media module's carried state.",
        "size": [320, 200],
        "requires": {"modules": {"scene3d": "^1", "media": "^1"}},
        "transport": {"span": "3s"},
        "items": {
            "room": {"id": "room", "kind": "mark.box@1", "name": "Room", "order": "a0",
                     "params": {"size": [0.3, 0.3, 0.3], "paint": {"fill": {"role": "muted"}}}}
        },
        "strips": {"clicks": {"track": 0, "src": {"synth": "clicks"}, "start": 0, "in": 0, "out": 2_116_800_000_i64, "bus": "room"}},
        "buses": {"room": {"processors": ["verb"], "out": "master", "layout": "stereo"}},
        "processors": {"verb": {"kind": "reverb", "ir": {"decay": 0.4, "size": 0.05, "damping": 0.5}, "mix": 0.5, "checkpoint_every": 1}}
    })
}

/// A bell on a box: a document with strips and an emitter (#427), its kit fixture; moved here from scene3d so media links no 3D code (#1821).
pub fn bell() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "A bell",
        "description": "A small box with a positional voice playing a sine chime.",
        "size": [320, 240], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "media": "^1"}},
        "transport": {"span": "2s"},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0],
                               "orbit": {"azimuth": 30, "elevation": 25, "distance": 6}, "fov": 40}},
            "bell": {"id": "bell", "kind": "mark.box@1", "name": "Bell", "order": "a1",
                     "params": {"size": [0.3, 0.3, 0.3], "paint": {"fill": {"role": "muted"}}},
                     "at": {"pos": [0, 0.5, 0]}}
        },
        "strips": {"chime": {"synth": "sine", "freq": 440, "span": "2s"}},
        "emitters": {"voice": {"item": "bell", "src": "chime",
                               "distance": {"model": "inverse", "ref": 1, "max": 12, "rolloff": 1},
                               "cone": {"inner": 40, "outer": 100, "outer_gain": 0.25}}}
    })
}
