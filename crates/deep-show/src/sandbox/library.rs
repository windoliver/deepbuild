use deep_canvas_sandbox::rewrite::hash;
use deep_sandbox_wasmtime::service::{refusals_json, Sandbox};
use serde_json::{json, Value};

use super::providers;
use super::{asset, Host};

impl Host {
    pub(super) fn vet_library(
        &mut self,
        manifest: &Value,
        gen: &str,
        spec: &Value,
    ) -> Result<(), (String, Value, String)> {
        for link in spec["links"].as_array().into_iter().flatten() {
            let name = link["name"].as_str().unwrap_or_default();
            if manifest.pointer(&format!("/libs/{name}/asset")) != Some(&link["asset"]) {
                return Err((
                    "links".into(),
                    json!({"provider": gen, "library": name}),
                    format!(
                        "provider `{gen}` links {name}, which its pack doesn't carry at {}",
                        link["asset"]
                    ),
                ));
            }
        }
        let Some(lib) = spec.get("library") else {
            return Ok(());
        };
        let fixture = &lib["fixture"];
        let given = fixture["params"].as_object().cloned().unwrap_or_default();
        let seed = fixture["seed"].as_i64().unwrap_or(0);
        let refuse = |actual: Value, what: String| Err(("library".into(), actual, what));
        let (Some(program), Some(form)) = (
            spec["program"]
                .as_str()
                .and_then(|sha| asset(manifest, sha)),
            lib["asset"].as_str().and_then(|sha| asset(manifest, sha)),
        ) else {
            return refuse(
                json!({"provider": gen}),
                format!("provider `{gen}`'s program or library form is none of its pack's assets"),
            );
        };
        let assets: Vec<Vec<u8>> = spec["assets"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| asset(manifest, a.as_str()?))
            .collect();
        let run = |sandbox: &Sandbox, bytes: &[u8]| match sandbox
            .provide(bytes, spec, &given, seed, &assets)
        {
            Ok(Ok(out)) => Ok(out),
            Ok(Err(trap)) => Err(json!({"trap": trap})),
            Err(e) => Err(e),
        };
        self.runs += 1;
        let made = match run(&self.sandbox, &program) {
            Ok(b) => b,
            Err(e) => {
                return refuse(
                    json!({"provider": gen, "form": "provider", "failed": e}),
                    format!("provider `{gen}` fails its equality fixture's run"),
                )
            }
        };
        if Some(hash(&made).as_str()) != fixture["expect"].as_str() {
            return refuse(
                json!({"provider": gen, "expect": fixture["expect"], "actual": hash(&made)}),
                format!("provider `{gen}`'s output for its fixture isn't its expect"),
            );
        }
        let version = manifest["version"].as_str().unwrap_or_default();
        let cap = spec
            .pointer("/out/data/max_bytes")
            .and_then(Value::as_u64)
            .unwrap_or(16 << 20);
        let exports = ["gen".to_string()];
        let object = deep_canvas_sandbox::link::Object {
            name: gen,
            label: &format!("{gen}@{version}"),
            bytes: &form,
            exports: &exports,
            implements: &[],
        };
        let linked =
            match deep_canvas_sandbox::link::link(&providers::driver(gen, cap), &[object], false) {
                Ok(l) => l,
                Err(r) => {
                    return refuse(
                        json!({"provider": gen, "refusals": refusals_json(&r)}),
                        format!("provider `{gen}`'s library form doesn't link"),
                    )
                }
            };
        self.runs += 1;
        let played = match run(&self.sandbox, &linked.bytes) {
            Ok(b) => b,
            Err(e) => {
                return refuse(
                    json!({"provider": gen, "form": "library", "failed": e}),
                    format!("provider `{gen}`'s library form fails its equality fixture's run"),
                )
            }
        };
        if let Some(offset) = providers::first_diff(&made, &played) {
            return refuse(json!({"provider": gen, "offset": offset}),
                format!("provider `{gen}`'s library form gives other bytes than its provider form, first at byte {offset}"));
        }
        let _ = self.put(&form);
        Ok(())
    }
}
