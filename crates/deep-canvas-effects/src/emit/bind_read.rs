use crate::check::Checked;
use crate::graph::From;

pub fn bind_index(c: &Checked, name: &str) -> usize {
    let bone = matches!(c.op.inputs[name].from, From::Bone { .. });
    c.op.inputs
        .iter()
        .filter(|(_, i)| i.bind_read() && matches!(i.from, From::Bone { .. }) == bone)
        .filter(|(_, i)| !matches!(i.from, From::Bind(_)))
        .position(|(n, _)| n == name)
        .unwrap_or(0)
}

pub const BIND_STUBS: &str = "fn op_bone(k: u32) -> mat4x4<f32> {
    return mat4x4<f32>(vec4<f32>(1.0, 0.0, 0.0, 0.0), vec4<f32>(0.0, 1.0, 0.0, 0.0), vec4<f32>(0.0, 0.0, 1.0, 0.0), vec4<f32>(0.0, 0.0, 0.0, 1.0));
}
fn op_attribute(k: u32) -> vec4<f32> {
    return vec4<f32>(0.0);
}
";
