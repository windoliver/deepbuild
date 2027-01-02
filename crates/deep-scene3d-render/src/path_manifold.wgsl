const MF_LONGEST: u32 = 4u;
const MF_STARTS: u32 = 6u;
const MF_FROM_LIGHT: u32 = 3u;
const MF_RESOLVE: u32 = 16u;
const MF_TRIES: u32 = 8u;
const MF_TOLERANCE: f32 = 1e-4;
const MF_SAME: f32 = 1e-2;
const MF_NEAR: f32 = 1e-5;
const MF_SPACINGS: f32 = 4e-7;
const MF_CUT_HITS: u32 = 1u;

struct MfVertex {
    at: vec3<f32>,
    face: vec3<f32>,
    normal: vec3<f32>,
    t0: vec3<f32>,
    t1: vec3<f32>,
    turn0: vec3<f32>,
    turn1: vec3<f32>,
    found: bool,
};

struct MfLight {
    at: vec3<f32>,
    normal: vec3<f32>,
    far: bool,
};

struct MfChain {
    inst: u32,
    len: u32,
    reflects: u32,
    ior: f32,
};

struct MfLinear {
    residual: f32,
    on_their_sides: bool,
    moves: array<mat3x2<f32>, 4>,
    first_leg: vec3<f32>,
};

struct MfRay {
    at: vec3<f32>,
    along: vec3<f32>,
    found: bool,
};

struct MfWalk {
    converged: bool,
    weight: f32,
    at: array<vec3<f32>, 4>,
    normal: array<vec3<f32>, 4>,
};

var<private> mf_may: bool;
var<private> mf_cut: u32;
var<private> mf_from: vec3<f32>;
var<private> mf_from_n: vec3<f32>;
var<private> mf_first: vec3<f32>;
var<private> mf_hue: u32;
var<private> mf_chained: u32;
var<private> mf_b: Bsdf;
var<private> mf_frame: mat3x3<f32>;
var<private> mf_wo: vec3<f32>;
var<private> mf_ng: vec3<f32>;
var<private> mf_look: Look;
var<private> mf_depth: u32;
var<private> mf_sample: u32;
var<private> mf_shared: bool;

const MF_HELD: u32 = 4u;

struct MfHeld {
    light: vec3<f32>,
    row: u32,
    reach: f32,
    chance: f32,
};

var<private> mf_held: u32;
var<private> mf_holdable: u32;
var<private> mf_window: u32;
var<private> mf_held_hits: array<MfHeld, MF_HELD>;

fn mf_reflects(chain: MfChain, i: u32) -> bool {
    return ((chain.reflects >> i) & 1u) != 0u;
}

fn mf_turns(chain: MfChain, i: u32, inside: bool) -> bool {
    return inside != !mf_reflects(chain, i);
}

fn mf_chain_of(inst: u32, channel: u32) -> MfChain {
    let m = mats[insts[inst].mat];
    if m.coat.z > 0.0 {
        return MfChain(inst, 2u, 0u, max(channel_ior(m.coat.w, m.sheen.w, channel), LEAST_IOR));
    }
    return MfChain(inst, 1u, 1u, 1.0);
}

fn mf_handles(inst: u32, len: u32, reflects: u32) -> bool {
    let chain = mf_chain_of(inst, 3u);
    return chain.len == len && chain.reflects == reflects && len <= params.caustics.y;
}

fn mf_cuts(bit: u32) -> bool {
    return USES_CAUSTICS && (mf_cut & bit) != 0u && params.caustics.w == 0u && !as_live();
}

fn mf_across(v: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
    return v - n * dot(v, n);
}

fn mf_vertex(inst: u32, prim: u32, bary: vec2<f32>, o2w: mat4x3<f32>, w2o: mat4x3<f32>, centre: vec3<f32>) -> MfVertex {
    let row = insts[inst];
    let a = vertex_at(row, prim, 0u);
    let b = vertex_at(row, prim, 1u);
    let c = vertex_at(row, prim, 2u);
    let linear = mat3x3<f32>(o2w[0], o2w[1], o2w[2]);
    let pa = linear * v3(a, 0u) + (o2w[3] - centre);
    let e1 = linear * (v3(b, 0u) - v3(a, 0u));
    let e2 = linear * (v3(c, 0u) - v3(a, 0u));
    let area = cross(e1, e2);
    let k = 1.0 / dot(area, area);
    let na = transform_normal(w2o, v3(a, 3u));
    let nb = transform_normal(w2o, v3(b, 3u));
    let nc = transform_normal(w2o, v3(c, 3u));
    var out: MfVertex;
    out.found = true;
    out.at = pa + e1 * bary.x + e2 * bary.y;
    out.face = normalize(area);
    let blend = na * (1.0 - bary.x - bary.y) + nb * bary.x + nc * bary.y;
    out.normal = normalize(blend);
    let f = basis(out.face);
    out.t0 = f[0];
    out.t1 = f[1];
    let inv = 1.0 / length(blend);
    let s0 = vec2<f32>(dot(cross(out.t0, e2), area), dot(cross(e1, out.t0), area)) * k;
    let s1 = vec2<f32>(dot(cross(out.t1, e2), area), dot(cross(e1, out.t1), area)) * k;
    out.turn0 = mf_across((nb - na) * s0.x + (nc - na) * s0.y, out.normal) * inv;
    out.turn1 = mf_across((nb - na) * s1.x + (nc - na) * s1.y, out.normal) * inv;
    return out;
}

fn mf_ball_of(inst: u32) -> vec4<f32> {
    for (var k = 0u; k < min(params.caustics.z, 4u); k++) {
        if params.casters[k] == inst {
            return params.caster_at[k];
        }
    }
    return vec4<f32>(0.0);
}

fn mf_spawn(p: vec3<f32>, ng: vec3<f32>, d: vec3<f32>, inst: u32, flags: u32) -> vec3<f32> {
    if !USES_CAUSTICS || (flags & I_CAUSTIC) == 0u {
        return spawn(p, ng, d);
    }
    let ball = mf_ball_of(inst);
    if ball.w <= 0.0 {
        return spawn(p, ng, d);
    }
    let r = p - ball.xyz;
    let side = select(-1.0, 1.0, dot(ng, d) >= 0.0);
    let scale = max(max(abs(r.x), abs(r.y)), max(abs(r.z), 1.0));
    let spacing = max(max(abs(p.x), abs(p.y)), abs(p.z));
    return p + ng * side * (1e-4 * scale + MF_SPACINGS * spacing);
}

fn mf_from_centre(light: MfLight, centre: vec3<f32>) -> MfLight {
    if light.far {
        return light;
    }
    return MfLight(light.at - centre, light.normal, false);
}

fn mf_met(inst: u32, leaving: vec3<f32>, along: vec3<f32>, inside: bool) -> MfVertex {
    var out: MfVertex;
    let len = length(along);
    if !(len > 0.0) {
        return out;
    }
    let d = along / len;
    let ball = mf_ball_of(inst);
    let origin = leaving + ball.xyz;
    var far = 1e30;
    if ball.w > 0.0 {
        let reach = ball.w * (1.0 + MF_SAME) + MF_NEAR;
        let oc = leaving;
        let b = dot(oc, d);
        let disc = b * b - (dot(oc, oc) - reach * reach);
        if disc < 0.0 {
            return out;
        }
        far = -b + sqrt(disc);
        if far <= MF_NEAR {
            return out;
        }
    }
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(FORCE_NO_OPAQUE, 0xffu, MF_NEAR, far, origin, d));
    var capped_n = 0u;
    while rayQueryProceed(&rq) {
        capped_n += 1u;
        if capped_n > CAP_CANDIDATES {
            tell_capped(4u);
            break;
        }
        let c = rayQueryGetCandidateIntersection(&rq);
        if c.instance_custom_data == inst {
            rayQueryConfirmIntersection(&rq);
        }
    }
    let c = rayQueryGetCommittedIntersection(&rq);
    if c.kind == 0u {
        return out;
    }
    let v = mf_vertex(inst, c.primitive_index, c.barycentrics, c.object_to_world, c.world_to_object, ball.xyz);
    if (dot(d, v.face) > 0.0) != inside {
        return out;
    }
    return v;
}

fn mf_iors(chain: MfChain, i: u32, inside: bool) -> vec2<f32> {
    return vec2<f32>(select(1.0, chain.ior, inside), select(1.0, chain.ior, mf_turns(chain, i, inside)));
}

fn mf_bent(along: vec3<f32>, normal: vec3<f32>, chain: MfChain, i: u32, inside: bool) -> vec4<f32> {
    let facing = select(normal, -normal, inside);
    let cosine = -dot(along, facing);
    if cosine <= 0.0 {
        return vec4<f32>(0.0);
    }
    if mf_reflects(chain, i) {
        return vec4<f32>(along + facing * (2.0 * cosine), 1.0);
    }
    let iors = mf_iors(chain, i, inside);
    let ratio = iors.x / iors.y;
    let through = 1.0 - ratio * ratio * (1.0 - cosine * cosine);
    if through <= 0.0 {
        return vec4<f32>(0.0);
    }
    return vec4<f32>(along * ratio + facing * (ratio * cosine - sqrt(through)), 1.0);
}

fn mf_traced(start: vec3<f32>, aim: vec3<f32>, chain: MfChain) -> array<MfVertex, 4> {
    var out: array<MfVertex, 4>;
    var leaving = start;
    var along = aim - start;
    var inside = false;
    for (var i = 0u; i < chain.len; i++) {
        let v = mf_met(chain.inst, leaving, along, inside);
        let bent = mf_bent(normalize(along), v.normal, chain, i, inside);
        if !v.found || bent.w == 0.0 {
            out[0].found = false;
            return out;
        }
        out[i] = v;
        along = bent.xyz;
        leaving = v.at;
        inside = mf_turns(chain, i, inside);
    }
    return out;
}

fn mf_out(start: vec3<f32>, aim: vec3<f32>, chain: MfChain) -> MfRay {
    var leaving = start;
    var along = aim - start;
    var inside = false;
    for (var i = 0u; i < chain.len; i++) {
        let v = mf_met(chain.inst, leaving, along, inside);
        let bent = mf_bent(normalize(along), v.normal, chain, i, inside);
        if !v.found || bent.w == 0.0 {
            return MfRay(start, along, false);
        }
        along = bent.xyz;
        leaving = v.at;
        inside = mf_turns(chain, i, inside);
    }
    return MfRay(leaving, normalize(along), true);
}

fn mf_nearest(ball: vec4<f32>, receiver: vec3<f32>, light: MfLight, chain: MfChain, start: u32, seed: u32) -> vec3<f32> {
    let toward = select(normalize(light.at - ball.xyz), light.at, light.far);
    let f = basis(toward);
    var best = ball.xyz;
    var miss = 3.0e38;
    for (var t = 0u; t < MF_TRIES; t++) {
        let drawn = (start * MF_TRIES + t) * 2u;
        let d = concentric(vec2<f32>(mf_unit(seed, drawn), mf_unit(seed, drawn + 1u))) * ball.w;
        let aim = ball.xyz + f[0] * d.x + f[1] * d.y;
        let origin = select(light.at, aim + toward * (4.0 * ball.w), light.far);
        let out = mf_out(origin, aim, chain);
        let to = receiver - out.at;
        let ahead = dot(to, out.along);
        let off = length(to - out.along * ahead);
        if out.found && ahead > 0.0 && off < miss {
            miss = off;
            best = out.at;
        }
    }
    return best;
}

fn mf_key(receiver: vec3<f32>, light: MfLight, k: u32) -> u32 {
    let r = bitcast<vec3<u32>>(receiver);
    let l = bitcast<vec3<u32>>(light.at);
    return mix32(mix32(mix32(mix32(r.x, r.y), mix32(r.z, l.x)), mix32(l.y, l.z)), k);
}

fn mf_inverse(m: mat2x2<f32>) -> mat2x2<f32> {
    let k = 1.0 / determinant(m);
    return mat2x2<f32>(vec2<f32>(m[1].y, -m[0].y), vec2<f32>(-m[1].x, m[0].x)) * k;
}

fn mf_moved_by(axes: mat3x3<f32>, way: vec3<f32>, scale: f32, by0: vec3<f32>, by1: vec3<f32>) -> mat2x2<f32> {
    let s0 = mf_across(by0, way) * scale;
    let s1 = mf_across(by1, way) * scale;
    return mat2x2<f32>(vec2<f32>(dot(axes[0], s0), dot(axes[1], s0)), vec2<f32>(dot(axes[0], s1), dot(axes[1], s1)));
}

fn mf_linear(receiver: vec3<f32>, light: MfLight, chain: MfChain, held: array<MfVertex, 4>) -> MfLinear {
    let last = chain.len - 1u;
    var lower: array<mat2x2<f32>, 4>;
    var diagonal: array<mat2x2<f32>, 4>;
    var upper: array<mat2x2<f32>, 4>;
    var out: MfLinear;
    out.on_their_sides = true;
    out.first_leg = held[0].at - receiver;
    var inside = false;
    for (var i = 0u; i <= last; i++) {
        let v = held[i];
        let back = select(held[max(i, 1u) - 1u].at, receiver, i == 0u) - v.at;
        let far = i == last && light.far;
        var on = held[min(i + 1u, 3u)].at - v.at;
        if i == last {
            on = select(light.at - v.at, light.at, far);
        }
        let lengths = vec2<f32>(length(back), select(length(on), 1.0, far));
        let way0 = back / lengths.x;
        let way1 = on / lengths.y;
        let iors = mf_iors(chain, i, inside);
        let leaves_inside = mf_turns(chain, i, inside);
        let half = way0 * iors.x + way1 * iors.y;
        let axes = basis(v.normal);
        let s0 = iors.x / lengths.x;
        let s1 = iors.y / lengths.y;
        if i > 0u {
            lower[i] = mf_moved_by(axes, way0, s0, held[i - 1u].t0, held[i - 1u].t1);
        }
        if i == last {
            let lf = basis(light.normal);
            upper[i] = mf_moved_by(axes, way1, s1, lf[0], lf[1]);
        } else {
            upper[i] = mf_moved_by(axes, way1, s1, held[i + 1u].t0, held[i + 1u].t1);
        }
        let end0 = mf_moved_by(axes, way0, s0, v.t0, v.t1);
        var end1 = mf_moved_by(axes, way1, s1, v.t0, v.t1);
        if far {
            end1 = mat2x2<f32>(vec2<f32>(0.0), vec2<f32>(0.0));
        }
        let turned = mat2x2<f32>(vec2<f32>(dot(axes[0], v.turn0), dot(axes[1], v.turn0)), vec2<f32>(dot(axes[0], v.turn1), dot(axes[1], v.turn1)));
        diagonal[i] = (end0 + end1 + turned * dot(v.normal, half)) * -1.0;
        let off = vec2<f32>(dot(axes[0], half), dot(axes[1], half));
        out.residual = max(out.residual, length(off));
        out.moves[i] = mat3x2<f32>(-off, vec2<f32>(0.0), vec2<f32>(0.0));
        if i == last {
            out.moves[i] = mat3x2<f32>(-off, -upper[i][0], -upper[i][1]);
        }
        for (var k = 0u; k < 2u; k++) {
            let n = select(v.normal, v.face, k == 0u);
            out.on_their_sides = out.on_their_sides && ((dot(way0, n) < 0.0) == inside) && ((dot(way1, n) < 0.0) == leaves_inside);
        }
        inside = leaves_inside;
    }
    for (var i = 1u; i <= last; i++) {
        let factor = lower[i] * mf_inverse(diagonal[i - 1u]);
        diagonal[i] = diagonal[i] - factor * upper[i - 1u];
        out.moves[i] = out.moves[i] - factor * out.moves[i - 1u];
    }
    out.moves[last] = mf_inverse(diagonal[last]) * out.moves[last];
    for (var j = 0u; j < last; j++) {
        let i = last - 1u - j;
        out.moves[i] = mf_inverse(diagonal[i]) * (out.moves[i] - upper[i] * out.moves[i + 1u]);
    }
    return out;
}

fn mf_moved(receiver: vec3<f32>, chain: MfChain, held: array<MfVertex, 4>, moves: array<mat3x2<f32>, 4>, step: f32) -> array<MfVertex, 4> {
    var out: array<MfVertex, 4>;
    var leaving = receiver;
    var inside = false;
    for (var i = 0u; i < chain.len; i++) {
        let aim = held[i].at + held[i].t0 * (moves[i][0].x * step) + held[i].t1 * (moves[i][0].y * step);
        let v = mf_met(chain.inst, leaving, aim - leaving, inside);
        if !v.found {
            out[0].found = false;
            return out;
        }
        out[i] = v;
        leaving = v.at;
        inside = mf_turns(chain, i, inside);
    }
    return out;
}

fn mf_weight(first: MfVertex, linear: MfLinear) -> f32 {
    let m = linear.moves[0];
    let spread = abs(m[1].x * m[2].y - m[2].x * m[1].y);
    let leg = linear.first_leg;
    return spread * abs(dot(normalize(leg), first.face)) / dot(leg, leg);
}

fn mf_unit(seed: u32, drawn: u32) -> f32 {
    return f32(mix32(seed, drawn) >> 8u) * (1.0 / 16777216.0);
}

fn mf_start(ball: vec4<f32>, receiver: vec3<f32>, light: MfLight, chain: MfChain, start: u32, seed: u32) -> array<MfVertex, 4> {
    if start == 0u {
        return mf_traced(receiver, ball.xyz, chain);
    }
    if start >= MF_FROM_LIGHT {
        return mf_traced(receiver, mf_nearest(ball, receiver, light, chain, start, seed), chain);
    }
    var out: array<MfVertex, 4>;
    let f = basis(normalize(ball.xyz - receiver));
    for (var t = 0u; t < MF_TRIES; t++) {
        let drawn = (start * MF_TRIES + t) * 2u;
        let d = concentric(vec2<f32>(mf_unit(seed, drawn), mf_unit(seed, drawn + 1u))) * ball.w;
        out = mf_traced(receiver, ball.xyz + f[0] * d.x + f[1] * d.y, chain);
        if out[0].found {
            return out;
        }
    }
    return out;
}

fn mf_walk(receiver: vec3<f32>, light: MfLight, chain: MfChain, first: array<MfVertex, 4>, most: u32) -> MfWalk {
    var out: MfWalk;
    var vertices = first;
    if !vertices[0].found {
        return out;
    }
    var iterations = 0u;
    var step = 1.0;
    loop {
        let linear = mf_linear(receiver, light, chain, vertices);
        if linear.residual < MF_TOLERANCE {
            let weight = mf_weight(vertices[0], linear);
            if linear.on_their_sides && weight > 0.0 && weight < 3.0e38 {
                out.converged = true;
                out.weight = weight;
                for (var i = 0u; i < chain.len; i++) {
                    out.at[i] = vertices[i].at;
                    out.normal[i] = vertices[i].normal;
                }
            }
            return out;
        }
        loop {
            if iterations >= most {
                return out;
            }
            iterations += 1u;
            let next = mf_moved(receiver, chain, vertices, linear.moves, step);
            if next[0].found {
                vertices = next;
                step = 1.0;
                break;
            }
            step *= 0.5;
        }
    }
    return out;
}

fn mf_passes(chain: MfChain, walk: MfWalk, receiver: vec3<f32>, channel: u32) -> vec3<f32> {
    let m = mats[insts[chain.inst].mat];
    var through = vec3<f32>(1.0);
    var inside = false;
    for (var i = 0u; i < chain.len; i++) {
        let at = walk.at[i];
        let back = normalize(select(walk.at[max(i, 1u) - 1u], receiver, i == 0u) - at);
        var b = mat_bsdf(m, vec4<f32>(0.0));
        let frame = basis(select(walk.normal[i], -walk.normal[i], inside));
        let wo = to_local(frame, back);
        if b.trans <= 0.0 {
            through *= schlick(b.base, 1.0, wo.z);
        } else {
            let ior = max(channel_ior(b.eta, m.sheen.w, channel), LEAST_IOR);
            b.eta = select(1.0 / ior, ior, !inside);
            if !inside {
                b.tint = b.base;
            }
            b.hero = channel;
            bsdf_weights(&b, wo);
            let parts = glass_split(b, wo);
            through *= select(parts.refracted, parts.reflected, mf_reflects(chain, i)) * b.w[L_GLASS];
        }
        let next_inside = mf_turns(chain, i, inside);
        if next_inside && i + 1u < chain.len {
            through *= exp(-m.atten.rgb * length(walk.at[i + 1u] - at));
        }
        inside = next_inside;
    }
    return through;
}

fn mf_seen(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, p: vec3<f32>, ng: vec3<f32>, look: Look, to: vec3<f32>, mask: u32, depth: u32, sample: u32) -> vec4<f32> {
    let d = normalize(to - p);
    let wi = to_local(frame, d);
    let e = bsdf_eval(b, wo, wi);
    if e.w <= 0.0 || all(e.xyz <= vec3<f32>(0.0)) || (look.reached && wi.z < 0.0) {
        return vec4<f32>(0.0);
    }
    let o = spawn(p, ng, d);
    return vec4<f32>(e.xyz * lit(o, d, length(to - o) * 0.999, mask, depth, sample, look.arrived, TINTS, false).through, e.w);
}

fn mf_chance(kind: f32, pdf: f32, facing: f32, reach: f32) -> f32 {
    if kind == K_SUN {
        return pdf;
    }
    if kind == K_RECT || kind == K_DISK {
        return pdf * abs(facing) / max(reach * reach, 1e-12);
    }
    return 0.0;
}

fn mf_connect(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, p: vec3<f32>, ng: vec3<f32>, look: Look, li: PLight, s: LightSample, pick: f32, k: u32, depth: u32, sample: u32, seed: u32) -> vec3<f32> {
    let inst = params.casters[k];
    let ball = params.caster_at[k];
    if !in_time(inst) {
        return vec3<f32>(0.0);
    }
    let m = mats[insts[inst].mat];
    var channel = b.hero;
    var spread = vec3<f32>(1.0);
    if channel > 2u && m.sheen.w > 0.0 && m.coat.z > 0.0 {
        channel = min(u32(mf_unit(seed, 0x6368u) * 3.0), 2u);
        spread = vec3<f32>(0.0);
        spread[channel] = 3.0;
    }
    let chain = mf_chain_of(inst, channel);
    if chain.len > params.caustics.y {
        return vec3<f32>(0.0);
    }
    let kind = li.pos.w;
    var light = MfLight(li.pos.xyz, normalize(ball.xyz - li.pos.xyz), false);
    var level = vec3<f32>(0.0);
    if kind == K_SUN {
        light = MfLight(s.wi, s.wi, true);
        level = s.l / s.pdf;
    } else if kind == K_RECT || kind == K_DISK {
        light = MfLight(p + s.wi * s.dist, li.dir.xyz, false);
        level = s.l * (s.dist * s.dist) / (s.pdf * max(dot(li.dir.xyz, -s.wi), 1e-6));
    }
    let chance = select(pick * mf_chance(kind, s.pdf, dot(li.dir.xyz, s.wi), s.dist), 0.0, s.delta);
    return mf_sum(b, frame, wo, p, ng, look, li, light, level, chain, channel, k, depth, sample, chance, vec4<f32>(0.0)).xyz * spread;
}

fn mf_sum(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, p: vec3<f32>, ng: vec3<f32>, look: Look, li: PLight, light: MfLight, level: vec3<f32>, chain: MfChain, channel: u32, k: u32, depth: u32, sample: u32, chance: f32, sought: vec4<f32>) -> vec4<f32> {
    let ball = vec4<f32>(0.0, 0.0, 0.0, params.caster_at[k].w);
    let centre = params.caster_at[k].xyz;
    let receiver = p - centre;
    let centred = mf_from_centre(light, centre);
    let kind = li.pos.w;
    var total = vec3<f32>(0.0);
    var found: array<vec3<f32>, MF_STARTS>;
    var count = 0u;
    let key = mf_key(p, light, k);
    for (var start = 0u; start < MF_STARTS; start++) {
        let walk = mf_walk(receiver, centred, chain, mf_start(ball, receiver, centred, chain, start, key), min(params.caustics.x, 8u));
        if !walk.converged {
            continue;
        }
        var again = false;
        for (var j = 0u; j < count; j++) {
            again = again || distance(found[j], walk.at[0]) < MF_SAME * ball.w;
        }
        if again {
            continue;
        }
        found[count] = walk.at[0];
        count += 1u;
        let last = walk.at[chain.len - 1u];
        var toward = light.at;
        var reach = 1e30;
        if !light.far {
            toward = normalize(centred.at - last);
            reach = distance(centred.at, last);
        }
        var weight = walk.weight;
        var from_light = level;
        if kind == K_RECT || kind == K_DISK {
            if dot(li.dir.xyz, -toward) <= 0.0 {
                continue;
            }
        } else if kind != K_SUN {
            from_light = li.color.rgb * falloff(li, reach * reach) * cone(li, toward);
            weight = weight / max(abs(dot(light.normal, toward)), 1e-6);
        }
        let seen = mf_seen(b, frame, wo, p, ng, look, walk.at[0] + centre, li.info.y, depth, sample);
        if all(seen.xyz <= vec3<f32>(0.0)) {
            continue;
        }
        let lit_at = last + centre;
        let o = lit_at + toward * (1e-4 * max(max(abs(lit_at.x), abs(lit_at.y)), max(abs(lit_at.z), 1.0)));
        let out = lit(o, toward, select(reach * 0.9999, 1e30, light.far), li.info.y, depth, sample, look.arrived, TINTS, false);
        let add = seen.xyz * out.through * mf_passes(chain, walk, receiver, channel) * from_light * weight;
        let bounced = seen.w * weight;
        var share = 1.0;
        if chance > 0.0 && mf_shared && params.caustics.w == 0u {
            share = power_heuristic(chance, bounced);
        }
        total += add * share;
        if sought.w > 0.0 && any(add > vec3<f32>(0.0)) && distance(walk.at[0], sought.xyz) < MF_SAME * ball.w {
            return vec4<f32>(total, bounced);
        }
    }
    return vec4<f32>(total, 0.0);
}

fn mf_through_casters(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, p: vec3<f32>, ng: vec3<f32>, look: Look, li: PLight, s: LightSample, pick: f32, depth: u32, sample: u32, seed: u32) -> vec3<f32> {
    var total = vec3<f32>(0.0);
    for (var k = 0u; k < min(params.caustics.z, 4u); k++) {
        total += mf_connect(b, frame, wo, p, ng, look, li, s, pick, k, depth, sample, seed);
    }
    return total / pick;
}

fn mf_naive_share(li: PLight, ray: Ray, reach: f32, chance: f32) -> f32 {
    if !receives(li, mf_look.receivers) {
        return 1.0;
    }
    for (var k = 0u; k < min(params.caustics.z, 4u); k++) {
        if params.casters[k] != mf_chained {
            continue;
        }
        let ball = params.caster_at[k];
        let chain = mf_chain_of(mf_chained, mf_hue);
        var light = MfLight(li.pos.xyz, normalize(ball.xyz - li.pos.xyz), false);
        if li.pos.w == K_SUN {
            light = MfLight(ray.d, ray.d, true);
        } else if li.pos.w == K_RECT || li.pos.w == K_DISK {
            light = MfLight(ray.o + ray.d * reach, li.dir.xyz, false);
        }
        let own = mf_walk(mf_from - ball.xyz, mf_from_centre(light, ball.xyz), chain, mf_traced(mf_from - ball.xyz, mf_first - ball.xyz, chain), MF_RESOLVE);
        if !own.converged {
            return 1.0;
        }
        let bounced = mf_sum(mf_b, mf_frame, mf_wo, mf_from, mf_ng, mf_look, li, light, vec3<f32>(1.0), chain, mf_hue, k, mf_depth, mf_sample, 0.0, vec4<f32>(own.at[0], 1.0)).w;
        if bounced <= 0.0 {
            return 1.0;
        }
        if chance <= 0.0 {
            return 0.0;
        }
        return power_heuristic(bounced, chance);
    }
    return 1.0;
}
