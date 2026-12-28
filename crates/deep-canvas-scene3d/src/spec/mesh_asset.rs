use serde_json::{json, Value};

use super::extras::overrides;
use super::{from_default, item, paint, shade, without_default, Spec, G};

pub(super) fn mesh_asset() -> Spec {
    let a = "a".repeat(64);
    let b = "b".repeat(64);
    Spec {
        kind: "mesh.asset@1",
        module: "scene3d",
        params: vec![
            without_default("sha256", "sha256", "", G, json!(a), json!(b))
                .takes("sha256 | {gen: <pack>.<provider>, params}"),
            from_default("chunks", "sha256", "", G, Value::Null, json!(b))
                .takes("the SHA-256 of a chunks@1 tree of mesh payloads, in place of sha256"),
            from_default("node", "index | name", "", G, 0, 1)
                .takes("index | name | {scene: index}"),
            overrides(),
            from_default("strands", "{from, root, width: m}", "m", G, Value::Null, json!({"from": "hair", "root": "scalp"}))
            .takes("{from: named part, root: named part, width: m}"),
            from_default("weights", "{target name: channel}", "", G, Value::Null, json!({"smile": 0.6}))
            .takes("{target name: channel}"),
            from_default("visemes", "{set, map, fade: ms, influence: channel}", "ms", G, Value::Null, json!({"set": "narration", "map": {"A": "jaw_open"}, "fade": 60, "influence": 1}))
            .takes("{set?, map: {viseme → name | {target → ratio}}, fade?: ms (60 by default), influence?: 0..1 (1 by default)}"),
            shade(),
            paint(),
        ],
        reads: None,
        fixture: json!({"it": item("mesh.asset@1", json!({"sha256": a, "node": 0, "paint": {"fill": {"role": "accent"}}}))}),
    }
}
