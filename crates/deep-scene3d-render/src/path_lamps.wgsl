struct Left {
    p: vec3<f32>,
    n: vec3<f32>,
    pdf: f32,
    delta: bool,
    receivers: u32,
};

struct Reach {
    seed: u32,
    depth: u32,
    sample: u32,
    arrived: Arrived,
    casters: u32,
    enclosed: bool,
    scattered: u32,
};

struct Lamp {
    row: u32,
    pdf: f32,
};

struct Branch {
    node: u32,
    pdf: f32,
};

@group(0) @binding(17) var<storage, read> nodes: array<Node>;
@group(0) @binding(19) var ies_tables: texture_2d_array<f32>;
@group(0) @binding(20) var ies_sampler: sampler;

const LAMP_STACK: u32 = 32u;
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

fn lamp_normal(b: Bsdf, frame: mat3x3<f32>) -> vec3<f32> {
    return select(frame[2], vec3<f32>(0.0), b.trans > 0.0 || b.fiber || b.phase);
}

fn lamp_weight(li: PLight, p: vec3<f32>, n: vec3<f32>) -> f32 {
    let d = li.pos.xyz - p;
    let d2 = dot(d, d);
    let power = luminance(li.color.rgb) * lamp_facing(n, d, d2);
    if li.pos.w >= K_RECT {
        if dot(d, li.dir.xyz) >= 0.0 {
            return 0.0;
        }
        return 4.0 * power / max(d2, length(li.right.xyz) * length(li.up.xyz));
    }
    let toward = d * inverseSqrt(max(d2, 1e-12));
    return power * falloff(li, d2) * cone(li, toward) / max(d2, max(li.color.w * li.color.w, 1e-6));
}

fn node_weight(nd: Node, p: vec3<f32>, n: vec3<f32>) -> f32 {
    if nd.kids.x == LEAF {
        return lamp_weight(lights[nd.kids.z], p, n);
    }
    return cluster_weight(nd, p, n);
}

fn left_share(nd: Node, p: vec3<f32>, n: vec3<f32>) -> f32 {
    let left = node_weight(nodes[nd.kids.x], p, n);
    let both = left + node_weight(nodes[nd.kids.y], p, n);
    return select(-1.0, left / both, both > 0.0);
}

fn pick_lamp(p: vec3<f32>, n: vec3<f32>, first: f32) -> Lamp {
    let suns = u32(params.lamps.x);
    for (var i = 0u; i < suns; i++) {
        if first < lights[i].pick.y {
            return Lamp(i, lights[i].pick.x);
        }
    }
    let share = params.lamps.y;
    if share <= 0.0 {
        return Lamp(0u, 0.0);
    }
    var u = clamp((first - (1.0 - share)) / share, 0.0, LARGEST_BELOW_ONE);
    var nd = nodes[0];
    var pdf = share;
    var capped_n = 0u;
    while nd.kids.x != LEAF {
        capped_n += 1u;
        if capped_n > CAP_LEVELS {
            tell_capped(7u);
            return Lamp(0u, 0.0);
        }
        let pl = left_share(nd, p, n);
        if pl < 0.0 {
            return Lamp(0u, 0.0);
        }
        if u < pl {
            nd = nodes[nd.kids.x];
            pdf *= pl;
            u = u / pl;
        } else {
            nd = nodes[nd.kids.y];
            pdf *= 1.0 - pl;
            u = (u - pl) / (1.0 - pl);
        }
        u = min(u, LARGEST_BELOW_ONE);
    }
    return Lamp(nd.kids.z, pdf);
}

fn lamp_hit(row: u32, share: f32, ray: Ray, left: Left, reach: Reach) -> vec3<f32> {
    let li = lights[row];
    if !(planted_on(PLANT_RECEIVERS_NEE) || receives(li, left.receivers)) {
        return vec3<f32>(0.0);
    }
    let lh = light_hit(li, ray.o, ray.d);
    if lh.pdf <= 0.0 {
        return vec3<f32>(0.0);
    }
    let holds = mf_cuts(MF_CUT_HITS) && (li.pos.w == K_SUN || lamp_weight(li, mf_from, mf_from_n) > 0.0);
    if holds {
        let order = mf_holdable;
        mf_holdable += 1u;
        if order < mf_window || order >= mf_window + MF_HELD {
            return vec3<f32>(0.0);
        }
    } else if mf_window > 0u {
        return vec3<f32>(0.0);
    }
    let clear = lit(ray.o, ray.d, lh.t * 0.9999, li.info.y, reach.depth, reach.sample, reach.arrived, reach.casters, reach.enclosed);
    if clear.through.x <= 0.0 {
        return vec3<f32>(0.0);
    }
    var l = lh.l;
    if USES_SHAPED_LAMPS {
        l *= shaped(li, ray.o + ray.d * lh.t, ray.o);
    }
    if USES_MEDIA {
        if fogs_met(reach.depth, reach.scattered) > 0u {
            l *= fog_transmittance(ray.o, ray.d, lh.t, reach.seed + row);
        }
    }
    if holds {
        mf_held_hits[mf_held] = MfHeld(l, row, lh.t, share * mf_chance(li.pos.w, lh.pdf, dot(li.dir.xyz, ray.d), lh.t));
        mf_held += 1u;
        return vec3<f32>(0.0);
    }
    if left.delta {
        return l;
    }
    return l * power_heuristic(left.pdf, lh.pdf * share);
}

fn crosses(nd: Node, o: vec3<f32>, inv: vec3<f32>) -> bool {
    let extent = bitcast<f32>(nd.kids.w);
    if extent <= 0.0 {
        return false;
    }
    let a = (nd.lo.xyz - extent - o) * inv;
    let b = (nd.hi.xyz + extent - o) * inv;
    let near = min(a, b);
    let far = max(a, b);
    return max(near.x, max(near.y, near.z)) <= min(far.x, min(far.y, far.z)) && min(far.x, min(far.y, far.z)) > 0.0;
}

fn lamps_hit(ray: Ray, left: Left, reach: Reach) -> vec3<f32> {
    var l = vec3<f32>(0.0);
    mf_window = 0u;
    var passes_n = 0u;
    loop {
        passes_n += 1u;
        if passes_n > CAP_LEVELS {
            tell_capped(10u);
            break;
        }
        mf_held = 0u;
        mf_holdable = 0u;
        l += lamps_met(ray, left, reach);
        if USES_CAUSTICS {
            for (var i = 0u; i < mf_held; i++) {
                let h = mf_held_hits[i];
                l += h.light * mf_naive_share(lights[h.row], ray, h.reach, h.chance);
            }
        }
        if mf_holdable <= mf_window + MF_HELD {
            break;
        }
        mf_window += MF_HELD;
    }
    mf_window = 0u;
    return l;
}

fn lamps_met(ray: Ray, left: Left, reach: Reach) -> vec3<f32> {
    var l = vec3<f32>(0.0);
    let suns = u32(params.lamps.x);
    for (var i = 0u; i < suns; i++) {
        l += lamp_hit(i, lights[i].pick.x, ray, left, reach);
    }
    if params.lamps.y <= 0.0 {
        return l;
    }
    let inv = 1.0 / select(ray.d, vec3<f32>(1e-12), abs(ray.d) < vec3<f32>(1e-12));
    var stack: array<Branch, LAMP_STACK>;
    stack[0] = Branch(0u, params.lamps.y);
    var top = 1u;
    var capped_n = 0u;
    while top > 0u {
        capped_n += 1u;
        if capped_n > CAP_POPS {
            tell_capped(8u);
            break;
        }
        top -= 1u;
        let at = stack[top];
        let nd = nodes[at.node];
        if !crosses(nd, ray.o, inv) {
            continue;
        }
        if nd.kids.x == LEAF {
            l += lamp_hit(nd.kids.z, at.pdf, ray, left, reach);
            continue;
        }
        var pl = 0.0;
        let chained = left.delta && mf_cuts(MF_CUT_HITS);
        if !left.delta || chained {
            pl = max(left_share(nd, select(left.p, mf_from, chained), select(left.n, mf_from_n, chained)), 0.0);
        }
        stack[top] = Branch(nd.kids.y, at.pdf * (1.0 - pl));
        stack[top + 1u] = Branch(nd.kids.x, at.pdf * pl);
        top += 2u;
    }
    return l;
}
