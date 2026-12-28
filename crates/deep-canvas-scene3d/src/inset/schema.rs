use serde_json::{json, Value};

use crate::spec::{item, p, Spec, S};

pub fn schema() -> Spec {
    let ground = |role: &str| {
        json!({"ground": {"kind": "rect@1", "order": "a0",
            "params": {"box": [0, 0, 60, 40], "paint": {"fill": {"role": role}}}}})
    };
    let panel = || item("display@1", json!({"size": [0.6, 0.4], "bezel": 0.02}));
    let params = vec![
        p(
            "face",
            "named part | anchor",
            "",
            Value::Null,
            S,
            json!("panel#screen"),
            json!("other#screen"),
        )
        .takes("named part (ID#part or ID#anchor)"),
        p(
            "size",
            "[m, m]",
            "m",
            Value::Null,
            S,
            json!([0.3, 0.2]),
            json!([0.4, 0.2]),
        ),
        p(
            "px_per_unit",
            "px per m | proxy: auto",
            "",
            Value::Null,
            S,
            json!(200),
            json!({"proxy": "auto"}),
        )
        .takes("px | {proxy: auto}"),
        p(
            "recess",
            "{depth, bezel}",
            "m",
            Value::Null,
            S,
            Value::Null,
            json!({"depth": 0.01, "bezel": 0.005}),
        )
        .takes("{depth: m, bezel?: m}"),
        p(
            "content",
            "{ID → {kind, order}}",
            "",
            Value::Null,
            S,
            ground("accent"),
            ground("muted"),
        )
        .takes("{ID → {kind: text, order?: text, params?}}"),
        p(
            "view",
            "{camera, include, exclude, map, through}",
            "",
            Value::Null,
            S,
            Value::Null,
            json!({"camera": "cam"}),
        )
        .takes("{camera?: ID | none, include?: collection | [collection], exclude?: collection | [collection], map?: face | eye, through?: ID}"),
        p(
            "overflow",
            "mask",
            "",
            Value::Null,
            S,
            Value::Null,
            json!("mask"),
        ),
        p(
            "project",
            "{onto, from, depth, fade, shading, opacity}",
            "",
            Value::Null,
            S,
            Value::Null,
            json!({"shading": "unlit"}),
        )
        .takes("{onto?: ID | [ID], from?: down | axis | ID, depth?: m | auto, fade?: {edge?: m, angle?: deg}, shading?: lit | unlit | auto, opacity?: f32}"),
    ];
    Spec {
        kind: super::KIND,
        module: "scene3d",
        params,
        reads: None,
        fixture: json!({
            "panel": panel(),
            "other": panel(),
            "it": item(super::KIND, json!({
                "face": "panel#screen", "size": [0.3, 0.2], "px_per_unit": 200, "content": ground("accent"),
            })),
        }),
    }
}
