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
    let reflected = traced_along(in, r, rough, mix(sky_at(r), sky_at(n), rough * rough));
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
        return ambient_lobes(in, n, v, s, true);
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
    return diffuse * irr + spec * traced_along(in, r, rough, env_radiance(r, lod) * env.k.z);
}

// The ambient light along `d` at roughness `rough`: the environment's prefiltered radiance, or
// the sky's, its average over the hemisphere for a rough lobe.
fn ambient_along(d: vec3<f32>, n: vec3<f32>, rough: f32, from_env: bool) -> vec3<f32> {
    if from_env {
        return env_radiance(d, rough * env.k.y) * env.k.z;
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
    return array<vec3<f32>, 2>(max(even + odd, vec3<f32>(0.0)) * env.k.z, max(even - odd, vec3<f32>(0.0)) * env.k.z);
}

struct Sent {
    plastic: vec3<f32>,
    metal: vec3<f32>,
    kept: vec3<f32>,
};

fn sent_by(s: Surface, n: vec3<f32>, v: vec3<f32>, dfg_v: vec4<f32>, off: bool) -> Sent {
    let e = weighted_f0(s) * dfg_v.x + dielectric_f90(s) * dfg_v.y;
    var out = Sent(e, metal_ambient(s.base, dfg_v, off), 1.0 - e);
    let irid = lobe(s.k, 4u).w;
    if irid > 0.0 {
        let film = lobe(s.k, 5u);
        let to = leaned(n, v, s, brushing(s.k));
        if s.metallic < 1.0 {
            let below = lobe_f0(s);
            let filmed = film_ambient(film, below, to, dfg_v, off);
            let most = max((1.0 - filmed) / max(s.base, vec3<f32>(1e-4)), vec3<f32>(0.0));
            out.plastic = mix(e, filmed, irid);
            out.kept = mix(out.kept, min(vec3<f32>(film_lets_in(film, below, to.w.z)), most), irid);
        }
        if s.metallic > 0.0 {
            out.metal = mix(out.metal, film_ambient(film, s.base, to, dfg_v, off), irid);
        }
    }
    return out;
}

struct Spread {
    rho: vec3<f32>,
    front: vec3<f32>,
    back: vec3<f32>,
    dims: f32,
};

fn spread_by(s: Surface, nv: f32, kept: vec3<f32>) -> Spread {
    let L = entry_of(s.k);
    let whole = (1.0 - s.metallic) * (1.0 - L[3].x);
    let thin = L[2].w < 0.0;
    var rho = s.base * whole;
    if L[1].z > 0.0 && !planted(P_LAMBERT) {
        // FON alone keeps only its single scattering's albedo (the planted wrong program).
        rho = select(eon_albedo(rho, L[1].z, nv), rho * fon_e(nv, L[1].z), planted(P_FON));
    }
    var dims = 0.0;
    if max3(L[0].rgb) > 0.0 {
        dims = max3(L[0].rgb) * sheen_dims(nv, L[0].w);
    }
    let passes = (1.0 - dims) * sss_keep;
    let through = whole * L[2].rgb * L[7].y * (1.0 - max3(1.0 - kept));
    let wrapped = select(s.base * through, vec3<f32>(0.0), thin);
    let front = rho * kept * (1.0 - L[7].y) + wrapped;
    return Spread(rho, front * passes, select(vec3<f32>(0.0), through, thin) * passes, dims);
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
    let x1 = lobe(k, 1u);
    let dfg_v = base_albedo(n, v, s, brushing(k));
    let off = from_env && (lights.count.z & NO_COMP) != 0u;
    let film = lobe(k, 5u);
    let sent = sent_by(traced_tint(in, s), n, v, dfg_v, off);
    let spec = mix(sent.plastic, sent.metal, s.metallic);
    var r = reflect(-v, n);
    if x1.x != 0.0 {
        // The mirror ray bent toward the stretched lobe (KHR_materials_anisotropy's bent normal).
        let ab = cross(s.t, v);
        let an = cross(ab, s.t);
        let bend = 1.0 - abs(x1.x) * (1.0 - rough);
        r = reflect(-v, normalize(mix(an, n, bend * bend * bend * bend)));
    }
    let spread = spread_by(s, nv, sent.kept);
    var irr = ambient_irradiance2(n, from_env);
    let gi = gathered(in);
    if gi.w > 0.5 {
        irr[0] = gi.rgb;
    }
    let open = select(occlusion(in.pos.xy, in.world, normalize(in.normal), spread.rho), vec3<f32>(1.0), gi.w > 0.5);
    let diffuse = (spread.front * irr[0] + spread.back * irr[1]) * open;
    let sp = spec_on();
    var light = traced_along(in, r, rough, ambient_along(r, n, rough, from_env));
    let retro = select(x1.w, 0.0, planted(P_RETRO) || FLAKES_AS_PUBLISHED);
    if retro > 0.0 {
        light = mix(light, layer_mirrored(in, n, r, rough, false, from_env), retro);
    }
    var mirrored = spec * light * sp;
    let sheen = lobe(k, 0u);
    if max3(sheen.rgb) > 0.0 {
        mirrored = mirrored * (1.0 - mix(max3(sheen.rgb) * s.sheen_ev, spread.dims, rough * rough)) + sheen.rgb * s.sheen_ev * irr[0] * sp;
    }
    var out = diffuse + mirrored;
    if film.z > 0.0 {
        let cr = max(sqrt(sqrt(s.flake_a2)), 0.045);
        let flake = metal_ambient(lobe(k, 6u).rgb, dfg_at(max(dot(s.flake, v), 1e-4), cr), off);
        out = mix(out, flake * flake_mirrored(in, s.flake, n, v, cr, from_env) * sp, film.z);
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
    let e = probe_grid_irradiance(in.world, n) * sdf_open(in.pos.xy);
    let v = view_at(in.world);
    if s.k != 0u {
        return grid_lobes(in, n, v, s, e) / PI;
    }
    if all(e == vec3<f32>(0.0)) {
        return e;
    }
    let dfg_v = dfg_at(max(dot(n, v), 1e-4), clamp(s.rough, 0.045, 1.0));
    let spec = dielectric_f0(s) * dfg_v.x + dielectric_f90(s) * dfg_v.y;
    return s.base * (1.0 - s.metallic) * (1.0 - spec) * e / 3.14159265;
}

fn grid_lobes(in: MeshOut, n: vec3<f32>, v: vec3<f32>, s: Surface, e: vec3<f32>) -> vec3<f32> {
    var behind = vec3<f32>(0.0);
    if hair_on(s.k) || lobe(s.k, 7u).y > 0.0 {
        behind = probe_grid_irradiance(in.world, -n) * sdf_open(in.pos.xy);
    }
    if all(e + behind == vec3<f32>(0.0)) {
        return behind;
    }
    if slabs_on(s.k) {
        return slab_ambient(in, n, v, s, env.k.x > 0.0).diffuse * e;
    }
    if hair_on(s.k) {
        return hair_albedo(s.k, s.t, v) * 0.5 * (e + behind);
    }
    let nv = max(dot(n, v), 1e-4);
    let sent = sent_by(s, n, v, base_albedo(n, v, s, brushing(s.k)), false);
    let spread = spread_by(s, nv, sent.kept);
    let lit = spread.front * e + spread.back * behind + lobe(s.k, 0u).rgb * s.sheen_ev * e * spec_on();
    return lit * (1.0 - lobe(s.k, 5u).z);
}

fn metal_ambient(base: vec3<f32>, dfg_v: vec4<f32>, off: bool) -> vec3<f32> {
    let restored = select(metal_restored(base, dfg_v.xy, dfg_v.z + dfg_v.w), vec3<f32>(1.0), off);
    return (base * dfg_v.x + dfg_v.y) * restored;
}

fn film_turn(i: i32) -> vec3<f32> {
    let ahead = 0.8660254 * f32(1 - i % 3);
    return vec3<f32>(select(0.2113249, 0.7886751, i > 2), ahead, select(-1.0, 1.0, i % 2 == 0) * sqrt(1.0 - ahead * ahead));
}

fn film_ambient(film: vec4<f32>, below: vec3<f32>, to: Lean, dfg_v: vec4<f32>, off: bool) -> vec3<f32> {
    let slope = vec3<f32>(to.widths * to.w.xy, to.w.z);
    let seen = length(slope);
    let vs = slope / seen;
    let tilt = length(vs.xy);
    let ahead = select(vec2<f32>(1.0, 0.0), vs.xy / max(tilt, 1e-6), tilt > 1e-6);
    var sum = vec4<f32>(0.0);
    for (var i = 0; i < 6; i++) {
        let at = film_turn(i);
        let up = 1.0 - at.x * (1.0 + vs.z);
        let out = sqrt(max(1.0 - up * up, 0.0)) * at.yz;
        let c = vs.xy + ahead * out.x + vec2<f32>(-ahead.y, ahead.x) * out.y;
        let h = normalize(vec3<f32>(to.widths * c, max(up + vs.z, 1e-6)));
        let vh = min(dot(to.w, h), 1.0);
        let l = 2.0 * vh * h - to.w;
        if l.z > 0.0 {
            let w = l.z * (to.w.z + seen) / (l.z * seen + to.w.z * length(vec3<f32>(to.widths * l.xy, l.z)));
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
    return max(1.0 - sum / 6.0, 0.0);
}

fn ambient_light(in: MeshOut, n: vec3<f32>, s: Surface) -> vec3<f32> {
    let grid = grid_light(in, n, s);
    if env.k.x > 0.0 {
        return under_coat(in, n, s, env_light(in, n, s) + grid);
    }
    return under_coat(in, n, s, sky_light(in, n, s) + grid);
}

fn layer_mirrored(in: MeshOut, m: vec3<f32>, v: vec3<f32>, rough: f32, on_surface: bool, from_env: bool) -> vec3<f32> {
    let r = reflect(-v, m);
    let rest = ambient_along(r, m, rough, from_env);
    if on_surface && abs(rough - max(in.surface.y, 0.045)) < 1e-3 {
        return traced_along(in, r, rough, rest);
    }
    return probe_radiance(in.world, r, rough, rest, in.mask.w);
}

fn under_coat(in: MeshOut, n: vec3<f32>, s: Surface, below: vec3<f32>) -> vec3<f32> {
    if !coated(s) {
        return below;
    }
    let v = view_at(in.world);
    let cn = select(n, coat_n, coat_bent);
    let nv = max(dot(cn, v), 1e-4);
    let share = coat_share(s, nv);
    let from_env = env.k.x > 0.0;
    var mirrored = vec3<f32>(0.0);
    if from_env || frame.sky_top.w > 0.0 {
        let rough = clamp(s.coat_rough, 0.045, 1.0);
        let sent = dfg_at(nv, rough);
        mirrored = share * (sent.x + sent.y) * layer_mirrored(in, cn, v, rough, !coat_bent, from_env);
    }
    return below * past_coat(share) + mirrored * spec_on();
}
