@group(0) @binding(16) var ies_tables: texture_2d_array<f32>;
@group(0) @binding(17) var ies_sampler: sampler;

const TAU: f32 = 6.2831853;

struct Light {
    pos: vec4<f32>,
    dir: vec4<f32>,
    cone: vec4<f32>,
    right: vec4<f32>,
    up: vec4<f32>,
};

fn shaped(li: PLight, place: vec3<f32>, p: vec3<f32>) -> vec3<f32> {
    let picture = li.info.w;
    let cone = vec4<f32>(li.right.w, li.up.w, 0.0, 0.0);
    var light = lamp_shape(Light(li.pos, li.dir, cone, li.right, li.up), li.info.z, normalize(p - li.pos.xyz));
    if picture != 0u {
        let layer = i32(picture - 1u);
        let q = place - li.pos.xyz;
        let st = vec2<f32>(
            dot(q, li.right.xyz) / dot(li.right.xyz, li.right.xyz),
            dot(q, li.up.xyz) / dot(li.up.xyz, li.up.xyz),
        );
        light *= emission_level(layer, 0.5 - 0.5 * st, 0u, emission_size(layer));
    }
    return light;
}

fn lamp_sample(li: PLight, p: vec3<f32>, u: vec2<f32>) -> LightSample {
    var s = light_sample(li, p, u);
    if USES_SHAPED_LAMPS {
        if s.pdf > 0.0 {
            s.l *= shaped(li, p + s.wi * s.dist, p);
        }
    }
    return s;
}
