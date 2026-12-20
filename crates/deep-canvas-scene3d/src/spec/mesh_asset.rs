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
            shade(),
            paint(),
        ],
        reads: None,
        fixture: json!({"it": item("mesh.asset@1", json!({"sha256": a, "node": 0, "paint": {"fill": {"role": "accent"}}}))}),
    }
}
