const SLABS_UNATTENUATED: bool = false;
const SLABS_CLEAR: bool = false;

var<private> slab_seen: array<vec2<f32>, 4>;

fn slabs_on(k: u32) -> bool {
    return k != 0u && !op_lobes_on && lobe(k, 7u).z < -1.5;
}

fn slab_count(k: u32) -> u32 {
    return u32(lobe(k, 7u).w);
}

fn slab_at(k: u32, i: u32) -> Slab {
    var c = slab_from(lobe_table[k].v[2u * i], lobe_table[k].v[2u * i + 1u]);
    if op_slabs_on {
        c = slab_from(op_slabs[2u * i], op_slabs[2u * i + 1u]);
    }
    if SLABS_CLEAR {
        c.depth = vec3<f32>(0.0);
    }
    return c;
}

fn slab_a2(c: Slab, s: Surface) -> f32 {
    let r = max(c.rough, 0.045);
    return min(r * r * r * r + select(0.0, s.flake_a2, c.kind == SLAB_FLAKE), 1.0);
}

fn slab_facing(c: Slab, n: vec3<f32>, s: Surface) -> vec3<f32> {
    return select(n, s.flake, c.kind == SLAB_FLAKE);
}

fn slab_reflected(c: Slab, seen: vec2<f32>) -> f32 {
    if c.kind == SLAB_DIELECTRIC {
        return dot(slab_fresnel(c), seen);
    }
    return select(0.0, seen.x, c.kind == SLAB_SHEEN);
}

fn with_slabs(in: MeshOut, n: vec3<f32>, s0: Surface) -> Surface {
    var s = s0;
    if !slabs_on(s.k) {
        return s;
    }
    s.rough = 0.0;
    let v = view_at(in.world);
    for (var i = 0u; i < slab_count(s.k); i++) {
        let c = slab_at(s.k, i);
        let mu = max(dot(slab_facing(c, n, s), v), 1e-4);
        if c.kind == SLAB_SHEEN {
            let whole = sheen_e(mu, max(c.rough, SHEEN_FLOOR), 1e9);
            slab_seen[i] = vec2<f32>(min(whole, 1.0), max(whole, 1.0));
        } else if c.kind != SLAB_BASE && c.kind != SLAB_SUBSURFACE {
            slab_seen[i] = dfg_at(mu, sqrt(sqrt(slab_a2(c, s))));
        }
    }
    return s;
}

fn slab_lobes(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, s: Surface, a2: f32, widened: f32) -> Lobes {
    var out = Lobes(vec3<f32>(0.0), vec3<f32>(0.0));
    let nl = dot(n, l);
    if nl <= 0.0 {
        return out;
    }
    let nv = max(dot(n, v), 1e-4);
    let h = normalize(l + v);
    let vh = max(dot(v, h), 0.0);
    var left = vec3<f32>(1.0);
    for (var i = slab_count(s.k); i > 0u; i--) {
        let c = slab_at(s.k, i - 1u);
        let seen = slab_seen[i - 1u];
        let lit = left * c.coverage;
        if c.kind == SLAB_BASE {
            out.diffuse += lit * eon(c.color, c.rough, n, v, l, true);
        } else if c.kind == SLAB_SUBSURFACE {
            out.diffuse += lit * c.color / PI;
        } else if c.kind == SLAB_SHEEN {
            let r = max(c.rough, SHEEN_FLOOR);
            let once = sheen_d(max(dot(n, h), 0.0), r * r) * sheen_v(nv, nl, r * r);
            out.spec += lit * c.color * once / seen.y;
        } else {
            let m = slab_facing(c, n, s);
            let narrow = max(slab_a2(c, s), a2);
            let r = min(sqrt(sqrt(narrow)) + widened, 1.0);
            let wide = select(r * r * r * r, narrow, widened == 0.0);
            let mirrored = spec_d_vis(m, v, l, s, wide) * (narrow / wide) * max(dot(m, l), 0.0) / nl;
            if c.kind == SLAB_DIELECTRIC {
                let f = slab_fresnel(c);
                out.spec += lit * mirrored * (f.x + (f.y - f.x) * pow(1.0 - vh, 5.0));
            } else {
                out.spec += lit * mirrored * schlick3(c.color, vh) * compensation(c.color, seen, false);
            }
        }
        if !SLABS_UNATTENUATED {
            left *= slab_passes(c, slab_reflected(c, seen), slab_secant(nv, c.ior) + slab_secant(nl, c.ior));
        }
    }
    return out;
}

fn slab_spread(n: vec3<f32>, v: vec3<f32>, toward: vec3<f32>, s: Surface) -> vec3<f32> {
    let l = normalize(toward + n * max(0.05 - dot(n, toward), 0.0));
    return slab_lobes(n, v, l, s, 1.0, 0.0).diffuse;
}

fn slab_mirrored(in: MeshOut, c: Slab, n: vec3<f32>, v: vec3<f32>, s: Surface, from_env: bool, scale: f32) -> vec3<f32> {
    let m = slab_facing(c, n, s);
    let rough = sqrt(sqrt(slab_a2(c, s)));
    let r = reflect(-v, m);
    let rest = ambient_along(r, m, rough, from_env);
    if c.kind != SLAB_FLAKE && abs(rough - max(in.surface.y, 0.045)) < 1e-3 {
        return traced_along(in, r, rough, rest, scale);
    }
    return probe_radiance(in.world, r, rough, rest, in.mask.w);
}

fn slab_ambient(in: MeshOut, n: vec3<f32>, v: vec3<f32>, s: Surface, from_env: bool, scale: f32) -> Lobes {
    var out = Lobes(vec3<f32>(0.0), vec3<f32>(0.0));
    let nv = max(dot(n, v), 1e-4);
    var mirrored = vec3<f32>(1.0);
    var spread = vec3<f32>(1.0);
    for (var i = slab_count(s.k); i > 0u; i--) {
        let c = slab_at(s.k, i - 1u);
        let seen = slab_seen[i - 1u];
        let e = slab_reflected(c, seen);
        if c.kind == SLAB_BASE {
            out.diffuse += spread * c.coverage * eon_albedo(c.color, c.rough, nv);
        } else if c.kind == SLAB_SUBSURFACE {
            out.diffuse += spread * c.coverage * c.color;
        } else if c.kind == SLAB_SHEEN {
            out.diffuse += spread * c.coverage * c.color * e;
        } else {
            var share = vec3<f32>(e);
            if c.kind != SLAB_DIELECTRIC {
                share = (c.color * seen.x + seen.y) * compensation(c.color, seen, false);
            }
            let light = slab_mirrored(in, c, n, v, s, from_env, scale);
            out.spec += mirrored * c.coverage * share * light;
        }
        if !SLABS_UNATTENUATED {
            let view = slab_secant(nv, c.ior);
            mirrored *= slab_passes(c, e, 2.0 * view);
            spread *= slab_passes(c, e, view + slab_mean_secant(c.ior));
        }
    }
    return out;
}

fn stack_ambient(in: MeshOut, n: vec3<f32>, v: vec3<f32>, s: Surface, from_env: bool) -> vec3<f32> {
    let scale = select(1.0, env.k.z, from_env);
    let light = slab_ambient(in, n, v, s, from_env, scale);
    let gi = gathered(in);
    var irr = gi.rgb / max(scale, 1e-6);
    if gi.w <= 0.5 {
        irr = ambient_irradiance2(n, from_env)[0] * occlusion(in.pos.xy, in.world, normalize(in.normal), light.diffuse);
    }
    return light.diffuse * irr + light.spec;
}
