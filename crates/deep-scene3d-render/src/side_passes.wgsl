@fragment
fn shadow_fs(in: MeshOut) {
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x) {
        discard;
    }
}

@fragment
fn local_shadow_fs(in: MeshOut) -> @builtin(frag_depth) f32 {
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x) {
        discard;
    }
    return local_depth(in);
}

fn local_depth(in: MeshOut) -> f32 {
    return length(in.world - frame.light.xyz) / bitcast<f32>(frame.cut_info.w);
}

@fragment
fn occluder_fs(in: MeshOut, @builtin(front_facing) front: bool) {
    let material = (in.flags & MATERIAL) != 0u;
    if (in.flags & CUT) != 0u
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x)
        || (material && ((in.flags >> 7u) & 3u) == MASK)
        || (material && front == ((in.flags & MIRRORED) != 0u) && (in.flags & DOUBLE_SIDED) == 0u) {
        discard;
    }
}

@fragment
fn shadow_mask_fs(in: MeshOut) {
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x)
        || (((in.flags >> 7u) & 3u) == MASK && in.emission.w < ALPHA_CUTOFF) {
        discard;
    }
}

@fragment
fn shadow_mask_map_fs(in: MeshOut) {
    var coverage = in.emission.w;
    var cutoff = ALPHA_CUTOFF;
    if (in.flags & MAPS) != 0u {
        cutoff = maps.values.z;
        if has_map(0u) {
            coverage = coverage * textureSampleLevel(map_base, sampler_base, map_uv(0u, in.uv), 0.0).a;
        }
    }
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x)
        || (((in.flags >> 7u) & 3u) == MASK && coverage < cutoff) {
        discard;
    }
}

@fragment
fn local_shadow_mask_fs(in: MeshOut) -> @builtin(frag_depth) f32 {
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x)
        || (((in.flags >> 7u) & 3u) == MASK && in.emission.w < ALPHA_CUTOFF) {
        discard;
    }
    return local_depth(in);
}

@fragment
fn local_shadow_mask_map_fs(in: MeshOut) -> @builtin(frag_depth) f32 {
    var coverage = in.emission.w;
    var cutoff = ALPHA_CUTOFF;
    if (in.flags & MAPS) != 0u {
        cutoff = maps.values.z;
        if has_map(0u) {
            coverage = coverage * textureSampleLevel(map_base, sampler_base, map_uv(0u, in.uv), 0.0).a;
        }
    }
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x)
        || (((in.flags >> 7u) & 3u) == MASK && coverage < cutoff) {
        discard;
    }
    return local_depth(in);
}

@fragment
fn emission_fs(in: MeshOut) -> @location(0) vec4<f32> {
    let g = array<vec4<f32>, 2>(dpdx(in.uv), dpdy(in.uv));
    if in.emission.w < 1.0 || ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x) {
        discard;
    }
    var e = in.emission.rgb;
    if (in.flags & MAPS) != 0u && has_map(4u) {
        e = e * fetch(4u, map_emission, sampler_emission, in.uv, g).rgb;
    }
    return vec4<f32>(e, 1.0);
}

@fragment
fn ao_normal_fs(in: MeshOut) -> @location(0) vec4<f32> {
    if in.emission.w < 1.0 || ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x) {
        discard;
    }
    return vec4<f32>(normalize(in.normal), 1.0);
}

fn see_through(c: vec3<f32>, alpha: f32, mode: u32) -> vec4<f32> {
    if mode == ADD {
        return vec4<f32>(c * alpha, 0.0);
    }
    if mode == 2u {
        return vec4<f32>(c * alpha, alpha);
    }
    return vec4<f32>(c, 1.0);
}
