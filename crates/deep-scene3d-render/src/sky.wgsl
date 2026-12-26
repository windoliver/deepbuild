struct SkyFields {
    top: vec4<f32>,
    low: vec4<f32>,
    moon: vec4<f32>,
    sun: vec4<f32>,
    sun_color: vec4<f32>,
};

fn star(d: vec3<f32>, density: f32) -> f32 {
    let cell = vec3<i32>(floor(d * 160.0));
    var h = 0x9e3779b9u;
    for (var k = 0u; k < 3u; k++) {
        h = h ^ bitcast<u32>(cell[k]);
        h = h * 0x85ebca6bu;
        h = h ^ (h >> 13u);
    }
    let r = f32(h % 10000u) / 10000.0;
    let cut = density * 0.02;
    return select(0.0, 0.5 + 2.0 * r / max(cut, 1e-9), r < cut);
}

fn sky_fields(sky: SkyFields, d: vec3<f32>, bodies: bool) -> vec3<f32> {
    var c = mix(sky.low.rgb, sky.top.rgb, sqrt(max(d.y, 0.0)));
    if !bodies {
        return c;
    }
    if sky.moon.w <= 1.0 && dot(d, sky.moon.xyz) >= sky.moon.w {
        let k = max(1.0, 4.0 * max(sky.top.r, max(sky.top.g, sky.top.b)));
        c = vec3<f32>(k * 0.95, k * 0.97, k);
    }
    if sky.top.w > 0.0 && d.y > 0.0 {
        c += vec3<f32>(star(d, sky.top.w));
    }
    if sky.sun.w <= 1.0 && dot(d, sky.sun.xyz) >= sky.sun.w {
        c = sky.sun_color.rgb;
    }
    return c;
}

fn on_the_ground(d: vec3<f32>, eye: vec3<f32>, height: f32, reach: f32) -> vec3<f32> {
    let c = vec3<f32>(0.0, height, 0.0);
    let o = eye - c;
    let b = dot(o, d);
    let t = -b + sqrt(max(b * b - (dot(o, o) - reach * reach), 0.0));
    var p = eye + d * t;
    if p.y < 0.0 && d.y < 0.0 {
        p = eye + d * (-eye.y / d.y);
    }
    return normalize(p - c);
}
