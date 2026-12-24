fn environment(d: vec3<f32>, layer: i32, mip: f32) -> vec3<f32> {
    let a = textureSampleLevel(env_cube, env_sampler, env_dir(d), layer, mip).rgb;
    if params.env.w <= 0.0 {
        return a * params.env.z;
    }
    return mix(a, textureSampleLevel(env_cube, env_sampler, env_dir(d), layer + 1, mip).rgb, params.env.w) * params.env.z;
}

const PLAYS: f32 = 2.0;

fn background(d: vec3<f32>, disk: bool) -> vec3<f32> {
    if params.sky_low.w == 0.0 {
        return params.ground.rgb;
    }
    if params.shown_from.w == 0.0 {
        let sun = select(vec4<f32>(0.0, 0.0, 0.0, 2.0), params.shown_sun, disk);
        return sky_fields(SkyFields(params.shown_top, params.shown_low, params.shown_moon, sun, params.shown_sun_color), d, true) * params.shown_on.w;
    }
    if params.shown_from.w == PLAYS {
        return around(env_dir(d)) * params.shown_on.w;
    }
    var along = d;
    if params.shown_on.z > 0.0 {
        along = on_the_ground(d, params.shown_from.xyz, params.shown_on.y, params.shown_on.z);
    }
    if params.shown_on.x >= 0.0 {
        return environment(along, 2, params.shown_on.x) * params.shown_on.w;
    }
    return sky_radiance(along) * params.shown_on.w;
}

fn sky_seen(d: vec3<f32>, viewed: bool) -> vec3<f32> {
    if viewed {
        return background(d, false);
    }
    return sky_radiance(d);
}
