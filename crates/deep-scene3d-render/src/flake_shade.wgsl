const FLAKES_AS_PUBLISHED: bool = false;

fn past_flakes(k: u32) -> f32 {
    return 1.0 - select(lobe(k, 5u).z, 0.0, FLAKES_AS_PUBLISHED);
}

fn flaked(in: MeshOut, n: vec3<f32>, s0: Surface) -> Surface {
    var s = s0;
    let size = lobe(s.k, 5u).w;
    var at = in.local;
    if planted(P_FLAKES_BY_PIXEL) {
        at = vec3<f32>(in.pos.xy / 8.0, 0.5) * size;
    }
    let turn = vec4<f32>(unpack2x16snorm(in.mask.y), unpack2x16snorm(in.mask.z));
    let smooth_n = normalize(in.normal);
    let v = view_at(in.world);
    let foot = max(laid_on(smooth_n, v, dpdx(in.world)), laid_on(smooth_n, v, dpdy(in.world)));
    let eye = v * select(1.0, 0.0, FLAKES_AS_PUBLISHED);
    let flake = flake_at(at, turn, n, eye, foot, size, lobe(s.k, 6u).w, s.coat_rough, bitcast<u32>(lobe(s.k, 7u).x));
    s.flake = flake.n;
    s.flake_a2 = flake.a2;
    return s;
}

fn flake_sent(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, m: vec3<f32>, a2: f32, color: vec3<f32>) -> vec3<f32> {
    let up = glint(m, v, l, vec3<f32>(0.0), 0.0, a2);
    let sent = up.xyz * schlick(color, 1.0, up.w);
    if FLAKES_AS_PUBLISHED || lamp_on {
        return sent;
    }
    let down = glint(reflect(m, n), reflect(v, n), l, vec3<f32>(0.0), 0.0, a2);
    return sent + down.xyz * schlick(color, 1.0, down.w);
}

fn flake_mirrored(in: MeshOut, m: vec3<f32>, n: vec3<f32>, v: vec3<f32>, rough: f32, from_env: bool) -> vec3<f32> {
    var r = reflect(-v, m);
    if dot(r, n) < 0.0 && !FLAKES_AS_PUBLISHED {
        r = reflect(r, n);
    }
    return probe_radiance(in.world, r, rough, ambient_along(r, m, rough, from_env), in.color);
}
