struct Picked {
    on: bool,
    row: i32,
    weight: f32,
    seen: f32,
    tint: vec3<f32>,
};

struct TreeLit {
    add: vec3<f32>,
    total: f32,
    removed: f32,
};

fn picked_at(pos: vec4<f32>) -> Picked {
    let weight = ray_seen(pos, 3u);
    if lights.fill_view.z < 0.5 || weight < 0.0 {
        return Picked(false, -1, 0.0, 1.0, vec3<f32>(1.0));
    }
    let z = ray_seen(pos, 2u);
    let row = floor(z);
    return Picked(true, i32(row), weight, 2.0 * (z - row), ray_tint(pos, 3u));
}

fn tree_lit(in: MeshOut, n: vec3<f32>, v: vec3<f32>, s: Surface, a2: f32, dfg_v: vec2<f32>, p: Picked, catches: bool) -> TreeLit {
    var out = TreeLit(vec3<f32>(0.0), 0.0, 0.0);
    if !p.on || p.row < 0 {
        return out;
    }
    let f = FILL_LIGHTS + u32(p.row) * FILL_LIGHT_WORDS;
    let li = Light(fill_row(f), fill_row(f + 4u), fill_row(f + 8u), fill_row(f + 12u), fill_row(f + 16u), fill_row(f + 20u));
    let only = light_grid[f + 15u];
    if only != 0u && (in.mask.w & only) == 0u {
        return out;
    }
    let receives = (in.flags & NO_RECEIVE) == 0u;
    let lit = select(1.0, p.seen, receives);
    let tint = select(vec3<f32>(1.0), p.tint, receives);
    let table = u32(li.up.w) & 31u;
    if HAS_LIGHT && !catches {
        var a = arriving(li, in.world, u32(li.up.w));
        if li.pos.w > 2.5 {
            let d = li.pos.xyz - in.world;
            let d2 = max(dot(d, d), 1e-8);
            a.l = d * inverseSqrt(d2);
            a.e = li.color.rgb * 4.0 * max(dot(-a.l, li.dir.xyz), 0.0) / d2 * filter_at(li, u32(li.up.w), -a.l);
            if table > 0u {
                a.e = a.e * ies_at(table - 1u, li.dir.xyz, normalize(li.right.xyz), normalize(li.up.xyz), -a.l);
            }
        }
        let hash = light_grid[f + 24u];
        let eye = select(v, -v, planted(P_VIEW_AWAY));
        out.add = response_light(LightIn(to_view(n), to_view(eye), to_view(a.l), a.e * tint, lit, hash,
            s.base, in.emission.w, s.metallic, s.rough, s.level)) * p.weight;
        return out;
    }
    var add = vec3<f32>(0.0);
    if !CLEAR_CUT && li.pos.w > 2.5 {
        let w = normalize(in.world - li.pos.xyz);
        add = area_light(li, in.world, n, v, s, a2, dfg_v) * filter_at(li, u32(li.up.w), w);
        if table > 0u {
            add = add * ies_at(table - 1u, li.dir.xyz, normalize(li.right.xyz), normalize(li.up.xyz), w);
        }
    } else {
        let arrived = arriving(li, in.world, u32(li.up.w));
        let nl = dot(n, arrived.l);
        if s.k != 0u {
            add = fiber_or_lobes(n, v, arrived.l, s, a2, dfg_v) * arrived.e;
        } else if nl > 0.0 {
            let b = lobes(n, v, arrived.l, s, a2, dfg_v);
            add = (b.diffuse + b.spec) * arrived.e * nl;
        }
    }
    add = add * p.weight;
    if catches {
        out.total = dot(add, vec3<f32>(0.2126, 0.7152, 0.0722));
        out.removed = out.total * (1.0 - lit);
    } else {
        out.add = add * select(lit, 2.0 - lit, planted(P_SHADOW_BRIGHTENS)) * tint;
    }
    return out;
}
