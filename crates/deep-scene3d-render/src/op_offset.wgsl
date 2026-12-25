struct OffsetTargets {
    @location(0) color: vec4<f32>,
    @location(1) id: vec2<u32>,
    @builtin(frag_depth) depth: f32,
};

struct OffsetResolved {
    @location(0) color: vec4<f32>,
    @location(1) id: u32,
    @builtin(frag_depth) depth: f32,
};

struct OffsetShare {
    @location(0) share: vec4<f32>,
    @location(1) profile: vec4<f32>,
    @location(2) size: vec2<f32>,
    @builtin(frag_depth) depth: f32,
};

fn op_depth(in: MeshOut) -> f32 {
    let at = frame.clip * vec4<f32>(in.world, 1.0);
    let to = at + frame.clip * vec4<f32>(cross(frame.right.xyz, frame.up.xyz) * op_lift, 0.0);
    if to.w <= 0.0 {
        return select(1.0, 0.0, frame.px.w > 0.5);
    }
    return clamp(in.pos.z + (to.z / to.w - at.z / at.w), 0.0, 1.0);
}

@fragment
fn op_mesh_fs(in: MeshOut, @builtin(front_facing) front: bool, @builtin(sample_mask) samples: u32) -> OffsetTargets {
    covered_samples = samples;
    let t = op_mesh(in, front);
    return OffsetTargets(t.color, t.id, op_depth(in));
}

@fragment
fn op_glass_fs(in: MeshOut, @builtin(front_facing) front: bool) -> OffsetResolved {
    let t = op_mesh(in, front);
    return OffsetResolved(t.color, t.id.x | (t.id.y << 16u), op_depth(in));
}

@fragment
fn op_sss_fs(in: MeshOut, @builtin(front_facing) front: bool, @builtin(sample_mask) samples: u32) -> OffsetShare {
    covered_samples = samples;
    let s = share(op_overlay(in, run_op(in)), front, true);
    return OffsetShare(s.share, s.profile, s.size, op_depth(in));
}
