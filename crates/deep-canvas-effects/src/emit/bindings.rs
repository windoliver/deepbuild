use std::fmt::Write as _;

use super::{atomic_bufs, input_ident, slot, uses_noise, Options, FRAME, HASH, NOISE, SAMPLE3D};
use crate::check::Checked;
use crate::graph::{From, Ty};

pub(super) fn bindings(c: &Checked, options: Options, m: &mut String) {
    m.push_str(FRAME);
    m.push_str(HASH);
    if uses_noise(&c.op.steps) || c.responses.values().any(|r| uses_noise(&r.op.steps)) {
        m.push_str(NOISE);
    }
    if c.op.steps.values().any(|s| s.op == "sample3d@1") {
        m.push_str(SAMPLE3D);
    }
    m.push_str("struct Inputs {\n    unused: vec4<f32>,\n");
    for (n, i) in &c.op.inputs {
        if !matches!(i.ty, Ty::Tex(_) | Ty::Tex3(_) | Ty::Storage(..))
            && !matches!(i.from, From::Time | From::Seed)
        {
            let _ = writeln!(m, "    {n}: {},", slot(&i.ty));
        }
    }
    m.push_str("};\n@group(1) @binding(0) var<uniform> inputs: Inputs;\n");
    m.push_str("@group(1) @binding(1) var smp: sampler;\n");
    let mut b = 2;
    for name in &c.textures {
        let input = &c.op.inputs[name];
        let _ = writeln!(
            m,
            "@group(1) @binding({b}) var {}: {};",
            input_ident(name),
            match input.from {
                From::Layers(_) => "texture_2d_array<f32>".to_string(),
                _ => input.ty.wgsl(),
            }
        );
        b += 1;
    }
    for name in &c.storage_inputs {
        let input = &c.op.inputs[name];
        let ty = match (&input.from, &input.ty) {
            (From::Attribute { lanes: l @ 2.., .. }, Ty::Storage(sc, _))
                if options.attribute_stride_16 =>
            {
                format!("array<vec{l}<{}>>", sc.wgsl())
            }
            _ => input.ty.wgsl(),
        };
        let _ = writeln!(
            m,
            "@group(1) @binding({b}) var<storage, read> {}: {ty};",
            input_ident(name),
        );
        b += 1;
    }
    let atomic = atomic_bufs(&c.op.steps);
    for (name, out) in &c.op.storage {
        let ty = if atomic.contains(name) {
            format!("array<atomic<{}>>", out.sc.wgsl())
        } else {
            Ty::Storage(out.sc, out.count).wgsl()
        };
        let _ = writeln!(
            m,
            "@group(1) @binding({b}) var<storage, read_write> out_{name}: {ty};"
        );
        b += 1;
    }
    for (name, t) in &c.op.textures {
        let dim = if t.dim3 { "3d" } else { "2d" };
        let _ = writeln!(
            m,
            "@group(1) @binding({b}) var out_{name}: texture_storage_{dim}<{}, write>;",
            t.format
        );
        b += 1;
    }
}
