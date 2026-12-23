use std::fmt::Write as _;

use super::{atomic_bufs, input_ident, slot, uses_noise, Options, FRAME, HASH, NOISE, SAMPLE3D};
use crate::check::Checked;
use crate::graph::{From, Ty};

const WINDOW: &str = "fn deep_window_on(i: u32) -> bool {
    return (frame.window_inputs.x & (1u << i)) != 0u;
}
fn deep_window_uv(i: u32, uv: vec2<f32>) -> vec2<f32> {
    if !deep_window_on(i) {
        return uv;
    }
    let at = frame.window_at.xy + uv * frame.window_at.zw;
    return clamp(at, frame.window_keep.xy, frame.window_keep.zw) / frame.window_size.xy;
}
fn deep_window_px(i: u32, at: vec2<i32>) -> vec2<i32> {
    if !deep_window_on(i) {
        return at;
    }
    let lo = vec2<i32>(frame.window_keep.xy);
    return clamp(at + vec2<i32>(frame.window_at.xy), lo, vec2<i32>(frame.window_keep.zw));
}
fn deep_window_dims(i: u32, dims: vec2<u32>) -> vec2<u32> {
    return select(dims, vec2<u32>(frame.window_at.zw), deep_window_on(i));
}
";

const WINDOW_FIELDS: &str = "    seed: vec4<u32>,
    window_at: vec4<f32>,
    window_keep: vec4<f32>,
    window_size: vec4<f32>,
    window_inputs: vec4<u32>,
";

pub(super) fn inputs_struct(c: &Checked, name: &str) -> String {
    let mut m = format!("struct {name} {{\n    unused: vec4<f32>,\n");
    for (n, i) in &c.op.inputs {
        if !matches!(i.ty, Ty::Tex(_) | Ty::Tex3(_) | Ty::Storage(..))
            && !matches!(i.from, From::Time | From::Seed)
            && !i.bind_read()
        {
            let _ = writeln!(m, "    {n}: {},", slot(&i.ty));
        }
    }
    m.push_str("};\n");
    m
}

pub(super) fn bindings(c: &Checked, options: Options, m: &mut String) {
    if options.windowed {
        m.push_str(&FRAME.replace("    seed: vec4<u32>,\n", WINDOW_FIELDS));
        m.push_str(WINDOW);
    } else {
        m.push_str(FRAME);
    }
    m.push_str(HASH);
    if uses_noise(&c.op.steps) || c.responses.values().any(|r| uses_noise(&r.op.steps)) {
        m.push_str(NOISE);
    }
    if c.op.steps.values().any(|s| s.op == "sample3d@1") {
        m.push_str(SAMPLE3D);
    }
    m.push_str(&inputs_struct(c, "Inputs"));
    m.push_str("@group(1) @binding(0) var<uniform> inputs: Inputs;\n");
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
