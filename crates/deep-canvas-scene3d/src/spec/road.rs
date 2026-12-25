use serde_json::{json, Value};

use super::{item, p, paint, ranged, shade, Spec, G};
use crate::road::KIND;

pub(super) fn road() -> Spec {
    Spec {
        kind: KIND,
        module: "scene3d",
        params: vec![
            p(
                "lines",
                "[{curve, width, lanes, lane, kind}] ≤ 256",
                "",
                Value::Null,
                G,
                json!([{"curve": "rail"}]),
                json!([{"curve": "rail", "width": 5}]),
            )
            .takes("[{curve: curve ID, width?: m, lanes?: u8, lane?: m (3.5 by default), kind?: street | path}] ≤ 256"),
            ranged(
                p("join", "m", "m", json!(0.5), G, json!(0.5), json!(1)),
                0.0,
                100.0,
            ),
            p(
                "bank",
                "deg | expression over u",
                "deg",
                json!(0),
                G,
                json!(0),
                json!(4),
            )
            .takes("deg | expr"),
            p(
                "kerb",
                "{height, width} | none",
                "m",
                Value::Null,
                G,
                json!({"height": 0.15, "width": 0.3}),
                json!("none"),
            )
            .takes("{height?: m (0.15 by default), width?: m (0.3 by default)} | none"),
            p(
                "pavement",
                "{width} | none",
                "m",
                Value::Null,
                G,
                json!({"width": 2}),
                json!("none"),
            )
            .takes("{width?: m (2 by default)} | none"),
            ranged(
                p("corner", "m", "m", json!(4), G, json!(4), json!(2)),
                0.0,
                1000.0,
            ),
            p(
                "crossings",
                "[{line, at, width}]",
                "",
                json!([]),
                G,
                json!([]),
                json!([{"line": 0, "at": 0.5}]),
            )
            .takes("[{line: integer, at: 0..1, width?: m (4 by default)}]"),
            ranged(
                p("segment", "m", "m", json!(2000), G, json!(2000), json!(10)),
                10.0,
                1_000_000.0,
            ),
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
