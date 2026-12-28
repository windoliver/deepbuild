//! Compile, validate and cache (canvas primitives): an operator's JSON is read and checked, the
//! core writes its WGSL, and naga parses and validates that module with every validation flag and
//! no optional capability (no f64, subgroups, binding arrays or immediates) before wgpu sees it.
//! wgpu then builds it with its runtime checks on. A WGSL-subset source goes through the effects
//! module's front end first, which parses it with naga's WGSL parser and refuses, naming the line,
//! the column and the construct, anything the op table has no step for.

use std::collections::BTreeMap;
use std::path::PathBuf;

use deep_canvas_effects::check::{self, Checked};
use deep_canvas_effects::emit::{self, Options};
use deep_canvas_effects::graph::{self, Issue, Kind};
use serde_json::Value;

/// naga's validation, as the core runs it on every module it writes.
pub fn validate(wgsl: &str) -> Result<naga::Module, String> {
    let module = naga::front::wgsl::parse_str(wgsl).map_err(|e| e.emit_to_string(wgsl))?;
    naga::valid::Validator::new(
        naga::valid::ValidationFlags::all(),
        naga::valid::Capabilities::empty(),
    )
    .validate(&module)
    .map_err(|e| e.emit_to_string(wgsl))?;
    // The derivative uniformity naga 30 leaves off for fragment stages (#431).
    crate::uniformity::check(&module)?;
    Ok(module)
}

/// A checked operator with its WGSL, validated.
#[derive(Clone, Debug)]
pub struct Compiled {
    pub checked: Checked,
    pub wgsl: String,
}

impl Compiled {
    pub fn kind(&self) -> Kind {
        self.checked.op.kind
    }
}

/// Reads, checks, writes and validates one operator; a refusal names every issue, and nothing
/// that fails reaches naga, let alone the GPU.
pub fn compile_with(
    op: &Value,
    assets: &BTreeMap<String, PathBuf>,
    options: Options,
) -> Result<Compiled, Vec<Issue>> {
    compile_planted(op, assets, options, check::CheckOptions::default())
}

/// [`compile_with`] under the check's planted wrong programs.
pub fn compile_planted(
    op: &Value,
    assets: &BTreeMap<String, PathBuf>,
    options: Options,
    mut planted: check::CheckOptions,
) -> Result<Compiled, Vec<Issue>> {
    planted.table = planted.table.or_else(deep_effects_source::op_table);
    let lowered = match deep_canvas_effects::source::asset(op) {
        None => None,
        Some((_, id)) => {
            let text = assets
                .get(id)
                .and_then(|p| std::fs::read_to_string(p).ok())
                .or_else(|| deep_effects_source::read_asset(id))
                .ok_or_else(|| {
                    vec![Issue::at_path(
                        "operator_source",
                        "source",
                        format!("asset {id} isn't there"),
                    )]
                })?;
            Some(deep_effects_source::lower(op, &text, &planted.source)?.op)
        }
    };
    let read = graph::read_blended(lowered.as_ref().unwrap_or(op))?;
    let checked = check::check_with(&read, planted)?;
    let source = lowered.as_ref().unwrap_or(op);
    let plain = source.get("stepped").is_none()
        && source.get("light").is_none()
        && source.get("ambient").is_none()
        && !source.to_string().contains("\"iterate@1\"");
    let checked = match plain {
        true => graph::read_blended(&deep_canvas_effects::source::canonical_op(source))
            .and_then(|o| check::check_with(&o, planted))
            .unwrap_or(checked),
        false => checked,
    };
    let multi = checked
        .op
        .steps
        .values()
        .any(|s| deep_canvas_effects::table::multi_dispatch(&s.op));
    let wgsl = match checked.op.kind {
        // A sort, a scan or a compaction runs on the shipped kernels (structural.wgsl), never on
        // WGSL the core writes from its steps.
        Kind::Compute if multi => format!(
            "// {}: shipped multi-dispatch steps (structural.wgsl).\n@compute @workgroup_size(1)\nfn cs() {{}}\n",
            checked.op.id
        ),
        Kind::Pass => emit::pass(&checked, options),
        Kind::Compute => emit::compute(&checked, options),
        Kind::Material => emit::material_harness(&checked, options),
    };
    if let Err(e) = validate(&wgsl) {
        return Err(vec![Issue::at_path("operator_compile", "", e)]);
    }
    Ok(Compiled { checked, wgsl })
}

pub fn compile(op: &Value) -> Result<Compiled, Vec<Issue>> {
    compile_with(op, &BTreeMap::new(), Options::default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_effects::graph::Class;
    use serde_json::json;

    #[test]
    fn a_constant_pass_declared_exact_that_adds_reads_the_frame_and_stays_exact() {
        let g = json!({
            "id": "red", "kind": "pass", "origin": "composed", "about": "adds red",
            "inputs": {}, "determinism": "exact", "resolution": "full", "cost": {"ns_per_px": 0.1},
            "steps": {"out": {"op": "const@1", "args": {"value": [0.6, 0.0, 0.0, 0.0], "type": "vec4"}}},
            "outputs": {"color": "out", "blend": "add"},
        });
        let c = compile(&g).unwrap_or_else(|e| panic!("{e:?}"));
        assert_eq!(c.checked.class, Class::Exact);
        assert_eq!(
            c.checked.textures.len(),
            1,
            "it reads the frame's color to add onto"
        );
    }

    fn fbm_pass(octaves: u32, period: Option<u32>) -> String {
        let mut fbm = json!({"op": "fbm@1", "args": {"p": "p", "seed": 7, "octaves": octaves}});
        if let Some(period) = period {
            fbm["args"]["period"] = json!(period);
        }
        let g = json!({
            "id": "fbm", "kind": "pass", "origin": "composed", "about": "gray fbm",
            "inputs": {}, "determinism": "same_machine", "resolution": "full",
            "cost": {"ns_per_px": 50.0}, "fallback": "look", "chain": "effects", "order": "a0",
            "steps": {
                "uv": {"op": "screen_uv@1", "args": {}},
                "p": {"op": "mul@1", "args": {"a": "uv", "b": 64.0}},
                "n": fbm,
                "out": {"op": "compose@1", "args": {"x": "n", "y": "n", "z": "n", "w": 1.0}},
            },
            "outputs": {"color": "out"},
        });
        compile(&g).unwrap_or_else(|e| panic!("{e:?}")).wgsl
    }

    fn noise_calls(wgsl: &str) -> usize {
        wgsl.matches("deep_noise2(").count() - wgsl.matches("fn deep_noise2(").count()
    }

    #[test]
    fn an_fbm_pass_samples_noise_once_in_a_loop_whatever_its_octave_count() {
        for period in [None, Some(16)] {
            let calls: Vec<usize> = [1, 2, 4, 8]
                .map(|octaves| noise_calls(&fbm_pass(octaves, period)))
                .to_vec();
            assert_eq!(
                calls,
                [1, 1, 1, 1],
                "noise calls by octave count, period {period:?}"
            );
        }
        let (two, eight) = (fbm_pass(2, None), fbm_pass(8, None));
        assert!(
            two.contains(" < 2u;") && eight.contains(" < 8u;"),
            "{eight}"
        );
        assert!(
            eight.len() - two.len() < 200,
            "eight octaves write {} bytes, two {}",
            eight.len(),
            two.len()
        );
    }
}
