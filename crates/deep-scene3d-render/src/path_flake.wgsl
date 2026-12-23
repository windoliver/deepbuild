fn flake_seen(m: Mat, hit: Hit, g: Geo, n: vec3<f32>, face: vec3<f32>, d: vec3<f32>, width: f32, depth: u32, rough: f32) -> Flake {
    var pixel = basis(d);
    if depth == 0u {
        pixel = mat3x3<f32>(params.right.xyz, params.up.xyz, d);
    }
    let slope = face / min(dot(d, face), -1e-6);
    let x = pixel[0] - d * dot(pixel[0], slope);
    let y = pixel[1] - d * dot(pixel[1], slope);
    let own = mat3x3<f32>(unit_axis(hit.o2w[0]), unit_axis(hit.o2w[1]), unit_axis(hit.o2w[2]));
    let turn = turn_of(part_of(hit.o2w[0], hit.o2w[1], hit.o2w[2]).xyz);
    return flake_at((g.p - hit.o2w[3]) * own, turn, n, -d, width * max(length(x * own), length(y * own)), m.hair2.x, m.hair2.y, rough, bitcast<u32>(m.hair2.z));
}

fn become_flake(b: ptr<function, Bsdf>, m: Mat, f: Flake, n: vec3<f32>) {
    (*b).flaked = true;
    (*b).flake_n = to_local(basis(n), f.n);
    (*b).a = sqrt(f.a2);
    (*b).rough = sqrt((*b).a);
    (*b).base = m.hair.rgb;
    (*b).metallic = 1.0;
    (*b).trans = 0.0;
    (*b).film = 0.0;
    (*b).sheen = vec3<f32>(0.0);
    (*b).stretch = 0.0;
}

fn hold_flakes(b: ptr<function, Bsdf>, f: Flake, n: vec3<f32>) {
    (*b).flake_n = to_local(basis(n), f.n);
    for (var i = 0u; i < (*b).stack; i++) {
        if stack[i].kind == SLAB_FLAKE {
            stack[i].rough = widened(stack[i].rough, f.a2);
        }
    }
}

fn lay_flakes(b: ptr<function, Bsdf>, m: Mat, hit: Hit, g: Geo, n: vec3<f32>, face: vec3<f32>, d: vec3<f32>, width: f32, depth: u32, u: f32) {
    let covers = USES_FLAKES && u < m.hair2.w;
    (*b).turned = USES_RETRO && !covers && u < mix(m.hair2.w, 1.0, m.hair.w);
    if covers {
        become_flake(b, m, flake_seen(m, hit, g, n, face, d, width, depth, (*b).crough), n);
    } else if USES_FLAKES && USES_STACKS && (*b).stack > 0u && m.hair2.x > 0.0 {
        hold_flakes(b, flake_seen(m, hit, g, n, face, d, width, depth, 0.0), n);
    }
}

fn flake_eval(k: u32, b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if wi.z <= 0.0 {
        return vec4<f32>(0.0);
    }
    let f = basis(b.flake_n);
    let o = to_local(f, wo);
    return lobe_eval(k, b, o, to_local(f, wi)) + lobe_eval(k, b, o, to_local(f, vec3<f32>(wi.xy, -wi.z)));
}

fn flake_sample(k: u32, b: Bsdf, wo: vec3<f32>, u_lobe: f32, u: vec4<f32>) -> Sampled {
    let f = basis(b.flake_n);
    var s = lobe_sample(k, b, to_local(f, wo), u_lobe, u);
    s.wi = f * s.wi;
    s.wi.z = abs(s.wi.z);
    return s;
}

fn turned_back(k: u32, b: Bsdf, w: vec3<f32>) -> vec3<f32> {
    if USES_RETRO && b.turned && w.z > 0.0 && (k == L_SPEC || k == L_METAL || k == L_GLASS) {
        return vec3<f32>(-w.xy, w.z);
    }
    return w;
}
