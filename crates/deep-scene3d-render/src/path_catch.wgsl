@group(0) @binding(21) var catchers_as: acceleration_structure;
@group(0) @binding(22) var<storage, read_write> caught: array<vec4<f32>>;

const CATCH_LIGHT: u32 = 3u;
const CATCH_PICK: u32 = 4u;
const CATCH_AROUND: u32 = 5u;
const CATCH_SKY: u32 = 6u;

struct Catcher {
    hit: Hit,
    strength: f32,
};

fn catcher_hit(ray: Ray, arrived: Arrived) -> Catcher {
    var out: Catcher;
    var rq: ray_query;
    rayQueryInitialize(&rq, catchers_as, RayDesc(FORCE_NO_OPAQUE, 0xffu, 0.0, 1e30, ray.o, ray.d));
    var capped_n = 0u;
    while rayQueryProceed(&rq) {
        capped_n += 1u;
        if capped_n > CAP_CANDIDATES {
            tell_capped(5u);
            break;
        }
        let c = rayQueryGetCandidateIntersection(&rq);
        let row = insts[c.instance_custom_data];
        if !in_time(c.instance_custom_data) || (out.hit.found && c.t >= out.hit.t) {
            continue;
        }
        let h = hit_of(c);
        if dot(geometry(h, ray).ng, ray.d) >= 0.0 && (row.flags & I_TWO_SIDED) == 0u {
            continue;
        }
        var alpha = mats[row.mat].base.a;
        if (row.flags & I_COVERED) != 0u {
            alpha = hit_alpha(row, c, arrived, alpha);
        }
        if alpha > 0.0 {
            out.hit = h;
            out.strength = clamp(alpha, 0.0, 1.0) * mats[row.mat].surf.x;
        }
    }
    return out;
}

struct Receiver {
    p: vec3<f32>,
    ng: vec3<f32>,
    sample: u32,
    seed: u32,
    arrived: Arrived,
};

fn reaching(at: Receiver, wi: vec3<f32>, light: vec3<f32>, dist: f32, mask: u32) -> vec2<f32> {
    let open = luminance(light);
    if open <= 0.0 {
        return vec2<f32>(0.0);
    }
    let o = spawn(at.p, at.ng, wi);
    var seen = light * lit(o, wi, dist * 0.9999, mask, 0u, at.sample, at.arrived, TINTS, false).through;
    if USES_MEDIA {
        if !as_live() {
            seen *= fog_transmittance(o, wi, min(dist, 1e30), mix32(at.seed, bitcast<u32>(wi.x)));
        }
    }
    return vec2<f32>(open, luminance(seen));
}

fn lights_on(at: Receiver, n: vec3<f32>, receivers: u32, u: vec2<f32>, pick: f32) -> vec2<f32> {
    if params.path.z == 0u {
        return vec2<f32>(0.0);
    }
    let share = 1.0 - params.pick.x;
    let chosen = pick_lamp(at.p, n, params.pick.x + pick * share);
    if chosen.pdf <= 0.0 {
        return vec2<f32>(0.0);
    }
    let li = lights[chosen.row];
    let s = lamp_sample(li, at.p, u);
    if !receives(li, receivers) || s.pdf <= 0.0 {
        return vec2<f32>(0.0);
    }
    let light = s.l * max(dot(n, s.wi), 0.0) * share / (s.pdf * chosen.pdf);
    return reaching(at, s.wi, light, s.dist, li.info.y);
}

fn sky_on(at: Receiver, n: vec3<f32>, around: vec2<f32>, toward: vec2<f32>) -> vec2<f32> {
    let c = cosine_sample(around);
    let d = basis(n) * c;
    let spread = power_heuristic(c.z * INV_PI, sky_pdf(d));
    var sum = reaching(at, d, sky_radiance(d) * PI * spread, 1e30, CASTS_MASK);
    let s = sky_sample(toward);
    let facing = dot(n, s.d);
    if s.pdf > 0.0 && facing > 0.0 {
        let aimed = power_heuristic(s.pdf, facing * INV_PI);
        sum += reaching(at, s.d, sky_radiance(s.d) * facing * aimed / s.pdf, 1e30, CASTS_MASK);
    }
    return sum;
}

fn catch_shadow(px: vec2<u32>, pseed: u32, sample: u32, global_sample: u32, pixel: u32, seen: PathOut) {
    let ray = camera_ray(px, group_pair(pseed, sample, 0u), group_pair(pseed, sample, 1u));
    let first = first_arrival(ray);
    let catcher = catcher_hit(ray, first);
    let h = catcher.hit;
    if !h.found || intersect(ray.o, ray.d, h.t, 0u, global_sample, first).found {
        return;
    }
    let seed = mix32(pseed, sample);
    if USES_MEDIA {
        let back = before_near(ray);
        if fog_collide(ray.o - ray.d * back, ray.d, h.t + back, mix32(mix32(seed, 0u), 0x766f6cu), fogs_met(0u, 0u)).found {
            return;
        }
    }
    let g = geometry(h, ray);
    let side = select(-1.0, 1.0, dot(g.ng, ray.d) < 0.0);
    let n = g.ns * side;
    let at = Receiver(g.p, g.ng * side, global_sample, mix32(seed, 0x6361u), at_surface(first, h.t));
    let row = insts[h.inst];
    let pick = group_pair(pseed, sample, CATCH_PICK).x;
    var light = lights_on(at, n, row.receivers, group_pair(pseed, sample, CATCH_LIGHT), pick);
    if mats[row.mat].surf.y > 0.0 {
        light += sky_on(at, n, group_pair(pseed, sample, CATCH_AROUND), group_pair(pseed, sample, CATCH_SKY));
    }
    let split = select(vec3<f32>(0.0), seen.split.xyz * 3.0, seen.split.w < 2.5);
    caught[pixel * 2u] += vec4<f32>(catcher.strength * (light.x - light.y), light.x, 1.0, 0.0);
    caught[pixel * 2u + 1u] += vec4<f32>(seen.l + split, seen.hit);
}

fn over_white(slot: u32, light: f32, samples: f32) -> f32 {
    let shadow = caught[slot * 2u];
    let behind = caught[slot * 2u + 1u];
    let share = select(0.0, shadow.x / shadow.y, shadow.y > 0.0);
    let dimmed = light - share * luminance(behind.rgb) / samples;
    return max(dimmed + (1.0 - share) * (shadow.z - behind.w) / samples, 0.0);
}

fn catcher_item(ray: Ray, nearest: Hit, item: u32) -> u32 {
    let h = catcher_hit(ray, first_arrival(ray)).hit;
    if h.found && !(nearest.found && nearest.t < h.t) {
        return insts[h.inst].item;
    }
    return item;
}
