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

const LAMP_STACK: u32 = 32u;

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
    while nd.kids.x != LEAF {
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
    let clear = lit(ray.o, ray.d, lh.t * 0.9999, li.info.y, reach.depth, reach.sample, reach.arrived, reach.casters, reach.enclosed);
    if clear.through.x <= 0.0 {
        return vec3<f32>(0.0);
    }
    var l = lh.l;
    if USES_MEDIA {
        if fogs_met(reach.depth, reach.scattered) > 0u {
            l *= fog_transmittance(ray.o, ray.d, lh.t, reach.seed + row);
        }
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
    while top > 0u {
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
        if !left.delta {
            pl = max(left_share(nd, left.p, left.n), 0.0);
        }
        stack[top] = Branch(nd.kids.y, at.pdf * (1.0 - pl));
        stack[top + 1u] = Branch(nd.kids.x, at.pdf * pl);
        top += 2u;
    }
    return l;
}
