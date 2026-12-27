use serde_json::json;

use super::{from_default, item, p, paint, ranged, shade, without_default, Spec, G};

pub(super) fn tree() -> Spec {
    Spec {
        kind: "tree@1",
        module: "scene3d",
        params: vec![
            from_default("seed", "u32", "", G, 0, 1),
            ranged(
                p("levels", "u8", "", json!(4), G, json!(3), json!(4)),
                1.0,
                5.0,
            ),
            ranged(from_default("length", "m", "m", G, 4, 3), 0.001, 1000.0),
            ranged(
                from_default("radius", "m", "m", G, 0.15, 0.2),
                0.0001,
                100.0,
            ),
            ranged(from_default("exponent", "f32", "", G, 2.0, 2.5), 1.0, 4.0),
            ranged(from_default("split", "u8", "", G, 3, 2), 1.0, 8.0),
            ranged(from_default("angle", "deg", "deg", G, 40, 30), 0.0, 90.0),
            ranged(
                from_default("roll", "deg", "deg", G, 137.5, 90),
                -360.0,
                360.0,
            ),
            ranged(from_default("gravity", "f32", "", G, 0, 0.4), -4.0, 4.0),
            without_default(
                "leaves",
                "{per_twig: u8 ≤ 64, size: m}",
                "",
                G,
                json!({"per_twig": 4, "size": 0.1}),
                json!({"per_twig": 6, "size": 0.15}),
            )
            .takes("{per_twig: u8, size: m}"),
            ranged(from_default("segments", "u16", "", G, 8, 6), 3.0, 64.0),
            ranged(from_default("rings", "u16", "", G, 8, 6), 2.0, 64.0),
            shade(),
            paint(),
        ],
        reads: None,
        fixture: json!({"it": item("tree@1", json!({"seed": 1, "levels": 3, "length": 2, "radius": 0.1, "leaves": {"per_twig": 4, "size": 0.1}, "paint": {"fill": {"role": "accent"}}}))}),
    }
}
