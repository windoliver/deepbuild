use serde_json::json;

use super::{from_default, item, paint, ranged, shade, without_default, Spec, G};
use crate::road::KIND;

pub(super) fn road() -> Spec {
    Spec {
        kind: KIND,
        module: "scene3d",
        params: vec![
            without_default(
                "lines",
                "[{curve, width, lanes, lane, kind}] ≤ 256",
                "",
                G,
                json!([{"curve": "rail"}]),
                json!([{"curve": "rail", "width": 5}]),
            )
            .takes("[{curve: curve ID, width?: m, lanes?: u8, lane?: m (3.5 by default), kind?: street | `path`}] ≤ 256"),
            ranged(from_default("join", "m", "m", G, 0.5, 1), 0.0, 100.0),
            from_default("bank", "deg | expression over u", "deg", G, 0, 4).takes("deg | expr"),
            without_default(
                "kerb",
                "{height, width} | none",
                "m",
                G,
                json!({"height": 0.15, "width": 0.3}),
                "none",
            )
            .takes("{height?: m (0.15 by default), width?: m (0.3 by default)} | none"),
            without_default(
                "pavement",
                "{width} | none",
                "m",
                G,
                json!({"width": 2}),
                "none",
            )
            .takes("{width?: m (2 by default)} | none"),
            ranged(from_default("corner", "m", "m", G, 4, 2), 0.0, 1000.0),
            from_default(
                "crossings",
                "[{line, at, width}]",
                "",
                G,
                json!([]),
                json!([{"line": 0, "at": 0.5}]),
            )
            .takes("[{line: integer, at: 0..1, width?: m (4 by default)}]"),
            ranged(from_default("segment", "m", "m", G, 2000, 10), 10.0, 1_000_000.0),
            shade(),
            paint(),
        ],
        reads: None,
        fixture: json!({
            "rail": item("curve@1", json!({"points": [[-20, 0, 0], [0, 0, 2], [20, 0, 0]], "mode": "catmull_rom"})),
            "it": item(KIND, json!({"lines": [{"curve": "rail"}], "paint": {"fill": {"role": "muted"}}})),
        }),
    }
}
