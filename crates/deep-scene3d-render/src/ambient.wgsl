// Ambient lighting: sky and environment terms, fed by ao_shade.wgsl visibility.
// A sky's ambient light (#418) on a material: its diffuse share by the normal under ambient
// occlusion, and its specular share from the mirror direction through the DFG table with the
// multiple scattering restored, so rough metal under the sky keeps its brightness. None without
// a sky.
fn sky_light(in: MeshOut, n: vec3<f32>, s: Surface) -> vec3<f32> {
    if frame.sky_top.w <= 0.0 {
        return vec3<f32>(0.0);
    }
    let v = view_at(in.world);
    if s.k != 0u {
        return ambient_lobes(in, n, v, s, false);
    }
    let rough = clamp(s.rough, 0.045, 1.0);
    let dfg_v = dfg_at(max(dot(n, v), 1e-4), rough);
    let f0 = dielectric_f0(traced_tint(in, s));
    let e = f0 * dfg_v.x + dielectric_f90(s) * dfg_v.y;
    let spec = mix(e, metal_ambient(s.base, dfg_v, false), s.metallic);
    let r = reflect(-v, n);
    // A rough lobe sees the sky's average over the hemisphere, as a diffuse one does.
    let reflected = traced_along(in, r, rough, mix(sky_at(r), sky_at(n), rough * rough), 1.0);
    let diffuse = s.base * (1.0 - s.metallic) * (1.0 - e);
    let gi = gathered(in);
    let irr = select(sky_at(n) * occlusion(in.pos.xy, in.world, normalize(in.normal), diffuse), gi.rgb, gi.w > 0.5);
    return diffuse * irr + spec * reflected;
}

// The environment's light on a material (#422): its irradiance by the normal on the diffuse
// lobe under ambient occlusion, and its prefiltered radiance along the mirror direction at the
// lobe's roughness on the specular lobes, each through the DFG table with the multiple
// scattering restored, the dielectric and metal lobes shaded apart and mixed by metallic.
fn env_light(in: MeshOut, n: vec3<f32>, s: Surface) -> vec3<f32> {
    let v = view_at(in.world);
    if s.k != 0u {
        return ambient_lobes(in, n, v, s, true) * env.k.z;
    }
    let rough = clamp(s.rough, 0.045, 1.0);
    let dfg_v = dfg_at(max(dot(n, v), 1e-4), rough);
    let off = (lights.count.z & NO_COMP) != 0u;
    let f0 = dielectric_f0(traced_tint(in, s));
    let e = f0 * dfg_v.x + dielectric_f90(s) * dfg_v.y;
    var spec: vec3<f32>;
    if (lights.count.z & PREMIX) != 0u {
        let pf0 = mix(f0, s.base, s.metallic);
        let pf90 = mix(dielectric_f90(s), 1.0, s.metallic);
        spec = (pf0 * dfg_v.x + pf90 * dfg_v.y) * compensation(pf0, dfg_v, off);
    } else {
        spec = mix(e, metal_ambient(s.base, dfg_v, off), s.metallic);
    }
    let diffuse = s.base * (1.0 - s.metallic) * (1.0 - e);
    let r = reflect(-v, n);
    let lod = rough * env.k.y;
    let gi = gathered(in);
    let irr = select(env_irradiance(n) * occlusion(in.pos.xy, in.world, normalize(in.normal), diffuse) * env.k.z, gi.rgb, gi.w > 0.5);
    return diffuse * irr + spec * traced_along(in, r, rough, env_radiance(r, lod) * env.k.z, 1.0);
}

// The ambient light along `d` at roughness `rough`: the environment's prefiltered radiance, or
// the sky's, its average over the hemisphere for a rough lobe.
fn ambient_along(d: vec3<f32>, n: vec3<f32>, rough: f32, from_env: bool) -> vec3<f32> {
    if from_env {
        return env_radiance(d, rough * env.k.y);
    }
    return mix(sky_at(d), sky_at(n), rough * rough);
}

// The ambient irradiance ÷ π facing `n` and facing −n, in one pass over the coefficients: the
// first band's terms change sign with the direction.
fn ambient_irradiance2(n: vec3<f32>, from_env: bool) -> array<vec3<f32>, 2> {
    if !from_env {
        return array<vec3<f32>, 2>(sky_at(n), sky_at(-n));
    }
    let d = env_dir(n);
    let w = env.m.x;
    let c = array<vec3<f32>, 9>(
        mix(env.sh[0].rgb, env.sh_to[0].rgb, w), mix(env.sh[1].rgb, env.sh_to[1].rgb, w),
        mix(env.sh[2].rgb, env.sh_to[2].rgb, w), mix(env.sh[3].rgb, env.sh_to[3].rgb, w),
        mix(env.sh[4].rgb, env.sh_to[4].rgb, w), mix(env.sh[5].rgb, env.sh_to[5].rgb, w),
        mix(env.sh[6].rgb, env.sh_to[6].rgb, w), mix(env.sh[7].rgb, env.sh_to[7].rgb, w),
        mix(env.sh[8].rgb, env.sh_to[8].rgb, w),
    );
    let odd = 0.488603 * (c[1] * d.y + c[2] * d.z + c[3] * d.x);
    let even = 0.282095 * c[0]
        + 1.092548 * (c[4] * (d.x * d.y) + c[5] * (d.y * d.z) + c[7] * (d.x * d.z))
        + 0.315392 * (3.0 * d.z * d.z - 1.0) * c[6]
        + 0.546274 * (d.x * d.x - d.y * d.y) * c[8];
    return array<vec3<f32>, 2>(max(even + odd, vec3<f32>(0.0)), max(even - odd, vec3<f32>(0.0)));
}

// The environment's or the sky's light on a part with extra lobes (#428), as `env_light` and
// `sky_light` shade the base lobes: the diffuse by its irradiance (EON's albedo for rough
// diffuse, the back's irradiance through thin translucency), the specular through the DFG table
// with its Fresnel replaced by the film's and its mirror ray bent toward the anisotropy, sheen
// by its albedo over both, and the flakes' mirror rays mixed in by weight.
fn ambient_lobes(in: MeshOut, n: vec3<f32>, v: vec3<f32>, s: Surface, from_env: bool) -> vec3<f32> {
    let k = s.k;
    if slabs_on(k) {
        return stack_ambient(in, n, v, s, from_env);
    }
    var fiber = vec3<f32>(0.0);
    if hair_on(k) {
        let both = ambient_irradiance2(n, from_env);
        let albedo = hair_albedo(k, s.t, v);
        fiber = albedo * 0.5 * (both[0] + both[1]) * occlusion(in.pos.xy, in.world, normalize(in.normal), albedo);
        if !HAIR_OVER_BASE {
            return fiber;
        }
    }
    let rough = clamp(s.rough, 0.045, 1.0);
    let nv = max(dot(n, v), 1e-4);
    let dfg_v = dfg_at(nv, rough);
    let off = from_env && (lights.count.z & NO_COMP) != 0u;
    let L = entry_of(k);
    let x1 = L[1];
    let tr = L[2];
    let film = L[5];
    let irid = L[4].w;
    let amount = L[7].y;
    let f0 = lobe_weight(s) * lobe_f0(traced_tint(in, s));
    var e = f0 * dfg_v.x + lobe_weight(s) * dfg_v.y;
    var kept = 1.0 - e;
    var metal = metal_ambient(s.base, dfg_v, off);
    if irid > 0.0 {
        let below = lobe_f0(traced_tint(in, s));
        let filmed = film_ambient(film, below, nv, rough, dfg_v, off);
        let most = (1.0 - filmed) / max(s.base, vec3<f32>(1e-4));
        e = mix(e, filmed, irid);
        kept = mix(kept, min(vec3<f32>(film_lets_in(film, below, nv)), most), irid);
        if s.metallic > 0.0 {
            metal = mix(metal, film_ambient(film, s.base, nv, rough, dfg_v, off), irid);
        }
    }
    let spec = mix(e, metal, s.metallic);
    var r = reflect(-v, n);
    if x1.x != 0.0 {
        // The mirror ray bent toward the stretched lobe (KHR_materials_anisotropy's bent normal).
        let ab = cross(s.t, v);
        let an = cross(ab, s.t);
        let bend = 1.0 - abs(x1.x) * (1.0 - rough);
        r = reflect(-v, normalize(mix(an, n, bend * bend * bend * bend)));
    }
    var rho = s.base * (1.0 - s.metallic) * (1.0 - L[3].x);
    if x1.z > 0.0 && !planted(P_LAMBERT) {
        // FON alone keeps only its single scattering's albedo (the planted wrong program).
        rho = select(eon_albedo(rho, x1.z, nv), rho * fon_e(nv, x1.z), planted(P_FON));
    }
    var irr = ambient_irradiance2(n, from_env);
    let gi = gathered(in);
    let scale = select(1.0, env.k.z, from_env);
    if gi.w > 0.5 {
        irr[0] = gi.rgb / max(scale, 1e-6);
    }
    var diffuse = rho * kept * irr[0];
    if tr.w < 0.0 {
        diffuse = diffuse * (1.0 - amount)
            + (1.0 - s.metallic) * tr.rgb * amount * (1.0 - max3(1.0 - kept)) * irr[1];
    }
    diffuse = diffuse * select(occlusion(in.pos.xy, in.world, normalize(in.normal), rho), vec3<f32>(1.0), gi.w > 0.5) * sss_keep;
    let sp = spec_on();
    var mirrored = spec * traced_along(in, r, rough, ambient_along(r, n, rough, from_env), scale) * sp;
    let sheen = L[0];
    if max3(sheen.rgb) > 0.0 {
        let dims = max3(sheen.rgb) * sheen_dims(nv, sheen.w);
        diffuse = diffuse * (1.0 - dims);
        mirrored = mirrored * (1.0 - mix(max3(sheen.rgb) * s.sheen_ev, dims, rough * rough)) + sheen.rgb * s.sheen_ev * irr[0] * sp;
    }
    var out = diffuse + mirrored;
    if film.z > 0.0 {
        let fv = max(dot(s.flake, v), 1e-4);
        let col = lobe(k, 6u).rgb;
        let cr = max(sqrt(sqrt(s.flake_a2)), 0.045);
        let fd = dfg_at(fv, cr);
        let flake = (col * fd.x + fd.y) * compensation(col, fd, off);
        out = mix(out, flake * ambient_along(reflect(-v, s.flake), s.flake, cr, from_env) * sp, film.z);
    }
    return out + fiber;
}

// A direction turned into the environment's own frame: back by its rotation about +Y.
fn env_dir(d: vec3<f32>) -> vec3<f32> {
    let c = cos(env.k.w);
    let s = sin(env.k.w);
    return vec3<f32>(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
}

// The prefiltered radiance along `d` at mip `lod`, mixed toward the second environment by `by`.
fn env_radiance(d: vec3<f32>, lod: f32) -> vec3<f32> {
    let e = env_dir(d);
    let a = textureSampleLevel(env_cube, env_sampler, e, 0, lod).rgb;
    if env.m.x <= 0.0 {
        return a;
    }
    return mix(a, textureSampleLevel(env_cube, env_sampler, e, 1, lod).rgb, env.m.x);
}

// The irradiance ÷ π a surface facing `n` gets, from the nine coefficients.
fn env_irradiance(n: vec3<f32>) -> vec3<f32> {
    let d = env_dir(n);
    let b0 = 0.282095;
    let b = array<f32, 9>(
        b0,
        0.488603 * d.y,
        0.488603 * d.z,
        0.488603 * d.x,
        1.092548 * d.x * d.y,
        1.092548 * d.y * d.z,
        0.315392 * (3.0 * d.z * d.z - 1.0),
        1.092548 * d.x * d.z,
        0.546274 * (d.x * d.x - d.y * d.y),
    );
    var a = vec3<f32>(0.0);
    var t = vec3<f32>(0.0);
    for (var k = 0u; k < 9u; k++) {
        a += env.sh[k].rgb * b[k];
        t += env.sh_to[k].rgb * b[k];
    }
    return max(mix(a, t, env.m.x), vec3<f32>(0.0));
}

// The sky's ambient light along `d`, from below to above.
fn sky_at(d: vec3<f32>) -> vec3<f32> {
    let k = select(d.y * 0.5 + 0.5, 0.5, colored_planted(AMBIENT_IGNORES_NORMAL));
    return mix(frame.sky_low.rgb, frame.sky_top.rgb, k) * select(1.0, 0.0, colored_planted(AMBIENT_DROPPED));
}

fn grid_light(in: MeshOut, n: vec3<f32>, s: Surface) -> vec3<f32> {
    if (at_hit && !hit_grid) || gathered(in).w > 0.5 {
        return vec3<f32>(0.0);
    }
    let e = probe_grid_irradiance(in.world, n);
    if all(e == vec3<f32>(0.0)) {
        return e;
    }
    let v = view_at(in.world);
    if slabs_on(s.k) {
        return slab_ambient(in, n, v, s, env.k.x > 0.0, 1.0).diffuse * e / 3.14159265;
    }
    let dfg_v = dfg_at(max(dot(n, v), 1e-4), clamp(s.rough, 0.045, 1.0));
    let spec = dielectric_f0(s) * dfg_v.x + dielectric_f90(s) * dfg_v.y;
    return s.base * (1.0 - s.metallic) * (1.0 - spec) * e / 3.14159265;
}

fn metal_ambient(base: vec3<f32>, dfg_v: vec4<f32>, off: bool) -> vec3<f32> {
    let restored = select(metal_restored(base, dfg_v.xy, dfg_v.z + dfg_v.w), vec3<f32>(1.0), off);
    return (base * dfg_v.x + dfg_v.y) * restored;
}

fn film_turn(i: i32) -> vec2<f32> {
    return vec2<f32>(select(0.2113249, 0.7886751, i > 2), 0.8660254 * f32(1 - i % 3));
}

fn film_ambient(film: vec4<f32>, below: vec3<f32>, nv: f32, rough: f32, dfg_v: vec4<f32>, off: bool) -> vec3<f32> {
    let a = rough * rough;
    let a2 = a * a;
    let sv = sqrt(max(1.0 - nv * nv, 0.0));
    let vs = normalize(vec2<f32>(a * sv, nv));
    let seen = sqrt(nv * nv * (1.0 - a2) + a2);
    var sum = vec4<f32>(0.0);
    for (var i = 0; i < 6; i++) {
        let at = film_turn(i);
        let up = 1.0 - at.x * (1.0 + vs.y);
        let out = sqrt(max(1.0 - up * up, 0.0));
        let h = normalize(vec3<f32>(a * (out * at.y + vs.x), a * out * sqrt(1.0 - at.y * at.y), max(up + vs.y, 1e-6)));
        let vh = min(sv * h.x + nv * h.z, 1.0);
        let nl = 2.0 * vh * h.z - nv;
        if nl > 0.0 {
            let w = nl * (nv + seen) / (nl * seen + nv * sqrt(nl * nl * (1.0 - a2) + a2));
            sum += vec4<f32>(iridescence(film.x, vh, film.y, below), 1.0) * w;
        }
    }
    let restored = compensation(iridescence(film.x, 1.0, film.y, below), dfg_v, off);
    return sum.rgb / max(sum.w, 1e-6) * (dfg_v.x + dfg_v.y) * restored;
}

fn film_lets_in(film: vec4<f32>, below: vec3<f32>, nv: f32) -> f32 {
    let sv = sqrt(max(1.0 - nv * nv, 0.0));
    var sum = 0.0;
    for (var i = 0; i < 6; i++) {
        let at = film_turn(i);
        let vl = nv * sqrt(1.0 - at.x) + sv * sqrt(at.x) * at.y;
        sum += max3(iridescence(film.x, sqrt(0.5 + 0.5 * vl), film.y, below));
    }
    return 1.0 - sum / 6.0;
}

fn ambient_light(in: MeshOut, n: vec3<f32>, s: Surface) -> vec3<f32> {
    if env.k.x > 0.0 {
        return env_light(in, n, s);
    }
    return sky_light(in, n, s);
}

fn under_coat(in: MeshOut, n: vec3<f32>, s: Surface, below: vec3<f32>) -> vec3<f32> {
    let from_env = env.k.x > 0.0;
    if s.coat <= 0.0 || (!from_env && frame.sky_top.w <= 0.0) {
        return below;
    }
    let v = view_at(in.world);
    let cn = select(n, coat_n, coat_bent);
    let nv = max(dot(cn, v), 1e-4);
    let share = coat_share(s, nv);
    let rough = clamp(s.coat_rough, 0.045, 1.0);
    let sent = dfg_at(nv, rough);
    let r = reflect(-v, cn);
    let scale = select(1.0, env.k.z, from_env);
    let mirrored = traced_along(in, r, rough, ambient_along(r, cn, rough, from_env) * scale, 1.0);
    return below * coat_keeps(share) + share * (sent.x + sent.y) * mirrored * spec_on();
}
