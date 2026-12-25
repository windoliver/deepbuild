const COVERED: u32 = 8u;

fn hit_camera() -> HitCamera {
    return HitCamera(frame.clip, frame.inverse_clip, frame.viewport.xy, frame.eye.w, first_viewer());
}

fn hit_starts(pixel: vec2<f32>) {
    hit_pixel = pixel;
}

fn hit_placed(index: u32, prim: u32, bary: vec2<f32>, foot: f32) -> HitPoint {
    let row = hits[index];
    let corners = vec3<u32>(vertex_at(row, prim, 0u), vertex_at(row, prim, 1u), vertex_at(row, prim, 2u));
    let e = materials[index];
    let model = transpose(mat3x4<f32>(e.r0, e.r1, e.r2));
    return hit_point(index, corners, bary, model, foot);
}

fn hit_hidden(row: Hit, c: RayIntersection, at: vec3<f32>, dir: vec3<f32>, arrived: Arrived) -> bool {
    if !HIT_THROUGH || (row.flags & COVERED) == 0u {
        return false;
    }
    let index = c.instance_custom_data;
    let point = hit_placed(index, c.primitive_index, c.barycentrics, footprint(arrived, c.t));
    return hit_coverage(point, arrived, materials[index].emission.w) <= 0.0;
}

fn hit_drawn(in: ptr<function, MeshOut>, n: vec3<f32>, c: Closest, arrived: Arrived) -> Mapped {
    let at = hit_placed(c.row, c.prim, c.bary, footprint(arrived, c.t));
    op_occlusion = 1.0;
    op_normal = vec4<f32>(0.0);
    op_coat_normal = vec4<f32>(0.0);
    coat_bent = false;
    if HIT_OPERATORS && hit_rows[at.row].op.x != 0u {
        *in = op_overlay(*in, hit_outputs(at, arrived, false));
    }
    let t = hit_texels(at);
    var s = surface_of(*in, normalize((*in).object_n.xyz));
    s.base = hit_painted(at, vec4<f32>(s.base, 1.0)).rgb;
    s.rough = s.rough * t.rough;
    s.metallic = s.metallic * t.metallic;
    var m = Mapped(s, (*in).emission.w, n, t.occlusion * op_occlusion, (*in).emission.rgb * t.emission, t.spread);
    if op_normal.w > 0.0 {
        m.n = hit_bent(at, n, op_normal.xyz);
    } else if t.bent {
        m.n = hit_bent(at, n, t.normal);
    }
    if op_coat_normal.w > 0.0 {
        coat_n = hit_bent(at, n, op_coat_normal.xyz);
        coat_bent = true;
    }
    return m;
}
