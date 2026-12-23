const TABLE_LOBES: u32 = 2048u | 4096u | 16384u | 32768u | 65536u | 131072u | 262144u | 524288u | 1048576u | 4194304u | 8388608u;

fn op_wrote(o: MatOut, bit: u32) -> bool {
    return (o.wrote.x & bit) != 0u;
}

fn op_overlay(in: MeshOut, o: MatOut) -> MeshOut {
    var m = in;
    if op_wrote(o, 1u) {
        m.base = vec4<f32>(max(o.base.rgb, vec3<f32>(0.0)), in.base.w);
    }
    if op_wrote(o, 2u) {
        m.emission.w = clamp(o.base.w, 0.0, 1.0) * bitcast<f32>(in.op.z);
    }
    if op_wrote(o, 4u) {
        m.emission = vec4<f32>(o.emission.rgb, m.emission.w);
    }
    if op_wrote(o, 8u) {
        m.surface.x = clamp(o.mr.x, 0.0, 1.0);
    }
    if op_wrote(o, 16u) {
        m.surface.y = clamp(o.mr.y, 0.0, 1.0);
    }
    let scales = planted(P_LOBE_SCALES);
    if op_wrote(o, 32u) {
        m.surface.z = max(select(o.mr.z, o.mr.z * in.surface.z, scales), 0.0);
    }
    if op_wrote(o, 64u) {
        op_occlusion = clamp(o.mr.w, 0.0, 1.0);
    }
    if op_wrote(o, 128u) {
        op_normal = vec4<f32>(o.normal.xyz, 1.0);
    }
    if op_wrote(o, 256u) {
        op_coat_normal = vec4<f32>(o.coat_normal.xyz, 1.0);
    }
    if op_wrote(o, 512u) {
        m.surface.w = clamp(select(o.coat.x, o.coat.x * in.surface.w, scales), 0.0, 1.0);
    }
    if op_wrote(o, 1024u) {
        m.specular.w = clamp(select(o.coat.y, o.coat.y * in.specular.w, scales), 0.0, 1.0);
    }
    if op_wrote(o, 8192u) {
        m.specular = vec4<f32>(max(o.specular.rgb, vec3<f32>(0.0)), m.specular.w);
    }
    let k = lobe_index(in);
    if slabs_on(k) {
        let mirrors = abs(slab_at(k, 0u).rough - in.surface.y) < 1e-3;
        op_slabs = slabs_over(lobe_table[k].v, o, o.mr.y);
        op_slabs_on = true;
        m.base = in.base;
        m.surface.y = select(in.surface.y, m.surface.y, mirrors);
        return m;
    }
    if k != 0u && (o.wrote.x & TABLE_LOBES) != 0u {
        var e = lobe_table[k - 1u].v;
        if (o.wrote.x & (2048u | 4096u | 32768u)) != 0u {
            let color = select(e[0].rgb, max(o.sheen.rgb, vec3<f32>(0.0)), op_wrote(o, 32768u));
            let weight = select(e[7].w, clamp(o.coat.z, 0.0, 1.0), op_wrote(o, 2048u));
            let rough = select(e[0].w, clamp(o.coat.w, 0.0, 1.0), op_wrote(o, 4096u));
            e[0] = vec4<f32>(color * weight, rough);
        }
        if op_wrote(o, 1048576u) {
            e[1].x = clamp(o.aniso.x, -1.0, 1.0);
            e[1].y = radians(o.aniso.y);
        }
        if op_wrote(o, 16384u) {
            e[1].z = clamp(o.specular.w, 0.0, 1.0);
        }
        if op_wrote(o, 262144u) {
            e[3].x = clamp(o.lobes.y, 0.0, 1.0);
        }
        if op_wrote(o, 65536u) {
            e[5].y = max(o.sheen.w, 0.0);
        }
        if op_wrote(o, 4194304u) {
            e[3].w = max(o.lobes.w, 0.0) * e[3].w;
        }
        if op_wrote(o, 8388608u) {
            e[4].w = clamp(o.aniso.z, 0.0, 1.0);
        }
        if op_wrote(o, 131072u) {
            e[7].y = clamp(o.lobes.x, 0.0, 1.0);
        }
        if op_wrote(o, 524288u) && e[7].z > 0.0 {
            e[7].z = clamp(o.lobes.z, 0.0, 1.0);
        }
        op_lobes = e;
        op_lobes_on = true;
    }
    return m;
}
