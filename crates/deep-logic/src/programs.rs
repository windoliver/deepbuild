use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde_json::{json, Map, Value};

use crate::fixtures::differs;
use crate::Logic;

const DECLARED: [&str; 4] = ["writes", "emits", "budget", "links"];

fn fixture_of(assets: &Map<String, Value>, id: &str) -> Option<Value> {
    let bytes = B64.decode(assets.get(id)?.as_str()?).ok()?;
    (deep_canvas_sandbox::rewrite::hash(&bytes) == id)
        .then(|| serde_json::from_slice(&bytes).ok())
        .flatten()
}

fn fixture_item(program: &Value, asset: &str, given: Option<&Value>) -> Value {
    let mut params = given
        .and_then(|i| i.get("params"))
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    params.insert("program".into(), json!(asset));
    for key in DECLARED {
        match program.get(key) {
            Some(v) => params.insert(key.into(), v.clone()),
            None => params.shift_remove(key),
        };
    }
    if !params.contains_key("reads") {
        let reads: Vec<&String> = program
            .get("reads")
            .and_then(Value::as_object)
            .map(|r| r.keys().collect())
            .unwrap_or_default();
        params.insert("reads".into(), json!(reads));
    }
    json!({"kind": "logic@1", "params": params})
}

impl Logic {
    pub(crate) fn admit_programs(
        &mut self,
        pack_v: &Value,
        assets: &Map<String, Value>,
    ) -> Result<Vec<Value>, Vec<Value>> {
        let pack = pack_v["name"].as_str().unwrap_or_default();
        let mut admitted = Vec::new();
        for (name, program) in pack_v["programs"].as_object().into_iter().flatten() {
            let label = format!("{pack}.{name}");
            let refuse = |mut r: Value| {
                r["program"] = json!(label);
                vec![r]
            };
            let asset = program["asset"].as_str().unwrap_or_default();
            let carried = assets
                .get(asset)
                .and_then(Value::as_str)
                .and_then(|b| B64.decode(b).ok())
                .is_some_and(|b| deep_canvas_sandbox::rewrite::hash(&b) == asset);
            if !carried {
                return Err(refuse(
                    json!({"rule": "asset", "what": format!("the pack's program {label} isn't at {asset}"), "asset": asset}),
                ));
            }
            let fixtures: Vec<&str> = program["fixtures"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            if fixtures.is_empty() {
                return Err(refuse(
                    json!({"rule": "fixture", "what": format!("{label} ships no fixture: a pack's program is admitted only once its fixtures pass")}),
                ));
            }
            let mut records = Vec::new();
            for id in fixtures {
                let Some(fixture) = fixture_of(assets, id) else {
                    return Err(refuse(
                        json!({"rule": "fixture", "what": format!("{label}'s fixture {id} isn't a fixture the pack carries"), "fixture": id}),
                    ));
                };
                let mut items = fixture["items"].as_object().cloned().unwrap_or_default();
                items.insert(
                    "fixture".into(),
                    fixture_item(program, asset, fixture.get("item")),
                );
                let piece = json!({"seed": fixture.get("seed").cloned().unwrap_or(json!(0)),
                    "controls": fixture.get("controls").cloned().unwrap_or(json!({})),
                    "packs": [pack_v], "items": items, "assets": assets});
                let line = json!({"call": "bake", "piece": piece,
                    "track": fixture.get("track").cloned().unwrap_or(json!([])),
                    "steps": fixture.get("steps").cloned().unwrap_or(json!(1))});
                let (bake, det) = self.fixture_runs(line).map_err(|r| {
                    let found = r["refusals"]
                        .as_array()
                        .cloned()
                        .unwrap_or_else(|| vec![r.clone()]);
                    found
                        .into_iter()
                        .map(|mut f| {
                            f["program"] = json!(label);
                            f["fixture"] = json!(id);
                            f
                        })
                        .collect::<Vec<_>>()
                })?;
                let det = det.map_err(|r| refuse(json!({"rule": "fixture", "what": format!("{label}'s fixture {id} fails logic.determinism"), "fixture": id, "failures": r})))?;
                if let Some(r) = differs(("program", &label), id, &fixture["expect"], &bake) {
                    return Err(vec![r]);
                }
                if det["verdict"] != json!("PASS") {
                    return Err(refuse(
                        json!({"rule": "fixture", "what": format!("{label}'s fixture {id} fails logic.determinism"), "fixture": id, "failures": det["failures"]}),
                    ));
                }
                records.push(json!({"fixture": id, "verdict": "PASS"}));
            }
            admitted.push(json!({"name": label, "hash": asset, "fixtures": records}));
        }
        Ok(admitted)
    }
}
