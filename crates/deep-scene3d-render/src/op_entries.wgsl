@fragment
fn op_mesh_fs(in: MeshOut, @builtin(front_facing) front: bool, @builtin(sample_mask) samples: u32) -> Targets {
    covered_samples = samples;
    return op_mesh(in, front);
}

@fragment
fn op_glass_fs(in: MeshOut, @builtin(front_facing) front: bool) -> Resolved {
    let t = op_mesh(in, front);
    return Resolved(t.color, t.id.x | (t.id.y << 16u));
}

@fragment
fn op_sss_fs(in: MeshOut, @builtin(front_facing) front: bool, @builtin(sample_mask) samples: u32) -> Share {
    covered_samples = samples;
    return share(op_overlay(in, run_op(in)), front, true);
}
