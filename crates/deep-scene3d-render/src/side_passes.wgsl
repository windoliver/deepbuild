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

const NORMAL_THROUGH_BIAS: bool = false;
const EMISSION_THROUGH_BIAS: bool = false;

@group(2) @binding(0) var shown_depth: texture_depth_2d;

fn shown_depth_at(p: vec2<i32>) -> f32 {
    let last = vec2<i32>(textureDimensions(shown_depth)) - vec2<i32>(1);
    return textureLoad(shown_depth, clamp(p, vec2<i32>(0), last), 0);
}

fn shows(in: MeshOut) -> bool {
    let p = vec2<i32>(in.pos.xy);
    let d = shown_depth_at(p);
    let x = vec2<i32>(1, 0);
    let y = vec2<i32>(0, 1);
    let sx = max(abs(shown_depth_at(p + x) - d), abs(d - shown_depth_at(p - x)));
    let sy = max(abs(shown_depth_at(p + y) - d), abs(d - shown_depth_at(p - y)));
    let clip = frame.clip * vec4<f32>(in.world, 1.0);
    return abs(clip.z / clip.w - d) <= 0.5 * (sx + sy) + 1e-5 * abs(d);
}

@fragment
fn emission_fs(in: MeshOut, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
    let g = array<vec4<f32>, 2>(dpdx(in.uv), dpdy(in.uv));
    if in.emission.w < 1.0 || ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x)
        || (!EMISSION_THROUGH_BIAS && !shows(in)) {
        discard;
    }
    var e = in.emission.rgb;
    if (in.flags & MAPS) != 0u && has_map(4u) {
        e = e * fetch(4u, map_emission, sampler_emission, in.uv, g).rgb;
    }
    return vec4<f32>(target_glow(in, front, g, e), 1.0);
}

fn solid_normal(in: MeshOut) -> vec4<f32> {
    if in.emission.w < 1.0 || ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.pick, in.mask.x) {
        discard;
    }
    return vec4<f32>(normalize(in.normal), 1.0);
}

const PUSH_STEP: f32 = 2.384e-7;

@fragment
fn ao_normal_fs(in: MeshOut) -> @location(0) vec4<f32> {
    let n = solid_normal(in);
    let pushed = max(in.object_n.w * in.pos.w / max(in.pos.z, 1e-12), 0.0);
    let told = min(sqrt(1.0 + select(0.0, pushed / PUSH_STEP, frame.right.w > 0.5)), 6e4);
    return vec4<f32>(n.xyz * told, select(1.0, in.surface.y, (in.flags & MATERIAL) != 0u));
}

@fragment
fn normal_fs(in: MeshOut) -> @location(0) vec4<f32> {
    if !NORMAL_THROUGH_BIAS && !shows(in) {
        discard;
    }
    return solid_normal(in);
}

@fragment
fn held_normal_fs(in: MeshOut) -> @location(0) vec4<f32> {
    return solid_normal(in);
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

const CUTOUT_PLANT: u32 = 0u;
const CUTOUT_FIXED: u32 = 1u;
const CUTOUT_BY_LEVEL: u32 = 2u;
const CUTOUT_BY_PIXEL: u32 = 3u;

fn mask_cutoff(in: MeshOut, g: array<vec4<f32>, 2>) -> f32 {
    let c = maps.values.z;
    let inset = (maps.has.x & (MAP_OVER | MAP_AT_PIXEL)) != 0u;
    if ((in.flags >> 7u) & 3u) != MASK || !has_map(0u) || inset || CUTOUT_PLANT == CUTOUT_FIXED {
        return c;
    }
    let size = vec2<f32>(textureDimensions(map_base));
    let across = length(map_d(0u, g[0]) * size);
    let down = length(map_d(0u, g[1]) * size);
    let long = max(across, down);
    let sampled = log2(max(min(across, down), long / max(maps.values.w, 1.0)));
    var spread = sqrt(clamp(long - 1.0, 0.0, 1.0));
    if CUTOUT_PLANT == CUTOUT_BY_LEVEL {
        spread = clamp(sampled, 0.0, 1.0);
    }
    if spread <= 0.0 {
        return c;
    }
    let top = f32(textureNumLevels(map_base) - 1u);
    let level = u32(clamp(round(sampled), 0.0, top));
    let texels = vec2<f32>(textureDimensions(map_base, level));
    var place = bitcast<vec2<u32>>(vec2<i32>(floor(map_uv(0u, in.uv) * texels)));
    if CUTOUT_PLANT == CUTOUT_BY_PIXEL {
        place = vec2<u32>(in.pos.xy);
    }
    let h = (f32(band_hash(place, level) >> 8u) + 0.5) / 16777216.0;
    return c + (2.0 * h - 1.0) * min(c, 1.0 - c) * spread;
}
