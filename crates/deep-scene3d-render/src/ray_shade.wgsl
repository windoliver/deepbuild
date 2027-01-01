@group(2) @binding(5) var ray_t: texture_2d<f32>;
@group(2) @binding(8) var ray_tint_t: texture_2d<u32>;

fn ray_tint(pos: vec4<f32>, slot: u32) -> vec3<f32> {
    let k = textureLoad(ray_tint_t, vec2<i32>(pos.xy), 0)[slot];
    let root = 1.0 - vec3<f32>(vec3<u32>(k, k >> 10u, k >> 20u) & vec3<u32>(1023u)) / 1023.0;
    return root * root;
}

fn ray_seen(pos: vec4<f32>, slot: u32) -> f32 {
    if at_hit {
        return -1.0;
    }
    let dims = vec2<i32>(textureDimensions(ray_t));
    let px = vec2<i32>(pos.xy);
    if any(px >= dims) {
        return -1.0;
    }
    let d = textureLoad(ao_depth, px, 0);
    if abs(d - pos.z) > 1e-6 + 1e-5 * d {
        return -1.0;
    }
    return textureLoad(ray_t, px, 0)[slot];
}

fn ray_lit(lit: ptr<function, f32>, tint: ptr<function, vec3<f32>>, pos: vec4<f32>, ray: u32, receives: bool) {
    if ray == 0u || !receives {
        return;
    }
    var seen = vec4<f32>(-1.0);
    if at_hit {
        seen = traced_seen(ray - 1u);
    } else {
        seen.w = ray_seen(pos, ray - 1u);
        if seen.w >= 0.0 {
            seen = vec4<f32>(ray_tint(pos, ray - 1u), seen.w);
        }
    }
    if seen.w >= 0.0 {
        *lit = seen.w;
        *tint = seen.rgb;
    }
}

@group(2) @binding(6) var ray_reflect_t: texture_2d<f32>;
@group(2) @binding(7) var ray_indirect_t: texture_2d<f32>;

const RAY_UNTINTED: u32 = 1u;

fn traced_seen(slot: u32) -> vec4<f32> {
    return vec4<f32>(-1.0);
}

fn ray_texel(indirect: bool, pos: vec4<f32>) -> vec4<f32> {
    if at_hit {
        return vec4<f32>(0.0);
    }
    let dims = vec2<i32>(textureDimensions(ray_reflect_t));
    let px = vec2<i32>(pos.xy);
    if any(px >= dims) {
        return vec4<f32>(0.0);
    }
    let d = textureLoad(ao_depth, px, 0);
    if abs(d - pos.z) > 1e-6 + 1e-5 * d {
        return vec4<f32>(0.0);
    }
    if indirect {
        return textureLoad(ray_indirect_t, px, 0);
    }
    return textureLoad(ray_reflect_t, px, 0);
}

fn traced_along(in: MeshOut, r: vec3<f32>, rough: f32, rest: vec3<f32>) -> vec3<f32> {
    let t = ray_texel(false, in.pos);
    if t.w > 0.5 {
        return t.rgb;
    }
    let around = select(rest, hit_gi.rgb, hit_gi.w == MET_SURFACE);
    return probe_radiance(in.world, r, rough, around, in.mask.w);
}

const MET_NOTHING: f32 = 0.0;
const MET_SURFACE: f32 = 1.0;
const MET_SKY: f32 = 2.0;

var<private> hit_gi: vec4<f32> = vec4<f32>(0.0);

fn sdf_open(pos: vec2<f32>) -> f32 {
    return 1.0;
}

fn gathered(in: MeshOut) -> vec4<f32> {
    if at_hit {
        return hit_gi;
    }
    return ray_texel(true, in.pos);
}

fn traced_tint(in: MeshOut, s: Surface) -> Surface {
    var out = s;
    if (ao.steps.z & RAY_UNTINTED) != 0u && ray_texel(false, in.pos).w > 0.5 {
        out.specular = vec3<f32>(1.0);
    }
    return out;
}
