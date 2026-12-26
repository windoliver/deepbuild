const SLABS_UNATTENUATED: bool = false;
const SLABS_CLEAR: bool = false;

var<private> slab_seen: array<vec4<f32>, 4>;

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

fn slab_reflected(c: Slab, seen: vec4<f32>) -> f32 {
    if c.kind == SLAB_DIELECTRIC {
        return dot(slab_fresnel(c), seen.xy);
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
            slab_seen[i] = vec4<f32>(min(whole, 1.0), max(whole, 1.0), 0.0, 0.0);
        } else if c.kind != SLAB_BASE && c.kind != SLAB_SUBSURFACE {
            slab_seen[i] = dfg_at(mu, sqrt(sqrt(slab_a2(c, s))));
        }
    }
    return s;
}

fn slab_lobes(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, s: Surface, a2: f32) -> Lobes {
    var out = Lobes(vec3<f32>(0.0), vec3<f32>(0.0));
    let nl = dot(n, l);
    if nl <= 0.0 {
        return out;
    }
    let nv = max(dot(n, v), 1e-4);
    var left = vec3<f32>(1.0);
    for (var i = slab_count(s.k); i > 0u; i--) {
        let c = slab_at(s.k, i - 1u);
        let seen = slab_seen[i - 1u];
        let lit = left * c.coverage;
        if c.kind == SLAB_BASE {
            out.diffuse += lit * eon_shone(c.color, c.rough, n, v, l, true) * nl;
        } else if c.kind == SLAB_SUBSURFACE {
            out.diffuse += lit * c.color / PI * nl;
        } else if c.kind == SLAB_SHEEN {
            let r = max(c.rough, SHEEN_FLOOR);
            out.spec += lit * c.color * sheen_shone(n, v, l, r * r) / seen.y;
        } else if c.kind == SLAB_FLAKE {
            let sent = flake_sent(n, v, l, s.flake, max(slab_a2(c, s), a2), c.color);
            out.spec += lit * sent * metal_restored(c.color, seen.xy, seen.z + seen.w);
        } else {
            let at = glint(n, v, l, vec3<f32>(0.0), 0.0, max(slab_a2(c, s), a2));
            if c.kind == SLAB_DIELECTRIC {
                let f = slab_fresnel(c);
                out.spec += lit * at.xyz * schlick(vec3<f32>(f.x), f.y, at.w);
            } else {
                out.spec += lit * at.xyz * schlick(c.color, 1.0, at.w) * metal_restored(c.color, seen.xy, seen.z + seen.w);
            }
        }
        if !SLABS_UNATTENUATED {
            left *= slab_passes(c, slab_reflected(c, seen), slab_secant(nv, c.ior) + slab_secant(nl, c.ior));
        }
    }
    return out;
}

fn slab_ambient(in: MeshOut, n: vec3<f32>, v: vec3<f32>, s: Surface, from_env: bool) -> Lobes {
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
                share = metal_ambient(c.color, seen, false);
            }
            let r = sqrt(sqrt(slab_a2(c, s)));
            var light: vec3<f32>;
            if c.kind == SLAB_FLAKE {
                light = flake_mirrored(in, s.flake, n, v, r, from_env);
            } else {
                light = layer_mirrored(in, n, v, r, true, from_env);
            }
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
    let light = slab_ambient(in, n, v, s, from_env);
    let gi = gathered(in);
    var irr = gi.rgb;
    if gi.w <= 0.5 {
        irr = ambient_irradiance2(n, from_env)[0] * occlusion(in.pos.xy, in.world, normalize(in.normal), light.diffuse);
    }
    return light.diffuse * irr + light.spec;
}
