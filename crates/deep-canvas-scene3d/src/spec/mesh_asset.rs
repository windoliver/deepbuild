use serde_json::{json, Value};

use super::extras::overrides;
use super::{item, p, paint, shade, Spec, G};

pub(super) fn mesh_asset() -> Spec {
    let a = "a".repeat(64);
    let b = "b".repeat(64);
    Spec {
        kind: "mesh.asset@1",
        module: "scene3d",
        params: vec![
            p("sha256", "sha256", "", Value::Null, G, json!(a), json!(b))
                .takes("sha256 | {gen: <pack>.<provider>, params}"),
            p("node", "index | name", "", json!(0), G, json!(0), json!(1))
                .takes("index | name | {scene: index}"),
            overrides(),
            p(
                "strands",
                "{from, root, width: m}",
                "m",
                Value::Null,
                G,
                Value::Null,
                json!({"from": "hair", "root": "scalp"}),
            )
            .takes("{from: named part, root: named part, width: m}"),
            p(
                "weights",
                "{target name: channel}",
                "",
                Value::Null,
                G,
                Value::Null,
                json!({"smile": 0.6}),
            )
            .takes("{target name: channel}"),
            p(
                "visemes",
                "{set, map, fade: ms, influence: channel}",
                "ms",
                Value::Null,
                G,
                Value::Null,
                json!({"set": "narration", "map": {"A": "jaw_open"}, "fade": 60, "influence": 1}),
            )
            .takes("{set, map: {viseme → target name | {target name → number}}, fade?: ms (60 when left out), influence?: number (1 when left out)}"),
            shade(),
            paint(),
        ],
        reads: None,
        fixture: json!({"it": item("mesh.asset@1", json!({"sha256": a, "node": 0, "paint": {"fill": {"role": "accent"}}}))}),
    }
}
