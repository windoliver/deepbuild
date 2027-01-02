struct Params {
    inv: mat4x4<f32>,
    view: mat4x4<f32>,
    eye: vec4<f32>,
    forward: vec4<f32>,
    right: vec4<f32>,
    up: vec4<f32>,
    size: vec4<u32>,
    seed: vec4<u32>,
    path: vec4<u32>,
    env: vec4<f32>,
    sky_top: vec4<f32>,
    sky_low: vec4<f32>,
    pick: vec4<f32>,
    media: vec4<f32>,
    lamps: vec4<f32>,
    stop: vec4<f32>,
    ground: vec4<f32>,
    tile: vec4<u32>,
    shown_top: vec4<f32>,
    shown_low: vec4<f32>,
    shown_moon: vec4<f32>,
    shown_sun: vec4<f32>,
    shown_sun_color: vec4<f32>,
    shown_from: vec4<f32>,
    shown_on: vec4<f32>,
    caustics: vec4<u32>,
    casters: vec4<u32>,
    caster_at: array<vec4<f32>, 4>,
    reading_at: vec4<f32>,
    reading_u: vec4<f32>,
    reading_v: vec4<f32>,
    reading_n: vec4<f32>,
};

struct Inst {
    first_index: u32,
    first_vertex: u32,
    mat: u32,
    flags: u32,
    receivers: u32,
    item: u32,
    seed: u32,
    slot: u32,
};

var<private> path_slot: u32;
var<private> rr: array<f32, 8>;

const RR_SLOTS: u32 = 8u;
const DELTA_EXTRA: u32 = 32u;
const GLASS_SPLITS: u32 = 2u;

struct Held {
    o: vec3<f32>,
    d: vec3<f32>,
    arrived: Arrived,
    beta: vec3<f32>,
    sigma: vec3<f32>,
    eta_scale: f32,
    depth: u32,
    receivers: u32,
    scattered: u32,
    coupled: u32,
    channel: u32,
};

fn survives(scattered: u32, q: f32, u: f32) -> bool {
    let slot = scattered - params.path.y;
    if slot >= RR_SLOTS {
        return u < q;
    }
    let a = rr[slot] + (1.0 - q);
    if a >= 1.0 {
        rr[slot] = a - 1.0;
        return false;
    }
    rr[slot] = a;
    return true;
}

fn slots() -> u32 {
    return params.tile.x * params.tile.y * halves();
}

fn rr_base() -> u32 {
    return slots() * 2u;
}

fn split_base() -> u32 {
    return slots() * 4u;
}

fn tile_index(local: vec2<u32>) -> u32 {
    return local.y * params.tile.x + local.x;
}

fn in_tile(local: vec2<u32>) -> bool {
    return all(local < params.tile.xy) && all(batch.zw + local < params.size.xy);
}

fn in_time(inst: u32) -> bool {
    let s = insts[inst].slot;
    return s == 0u || s == path_slot;
}

struct Mat {
    base: vec4<f32>,
    surf: vec4<f32>,
    spec: vec4<f32>,
    coat: vec4<f32>,
    sheen: vec4<f32>,
    atten: vec4<f32>,
    film: vec4<f32>,
    sss: vec4<f32>,
    sss_r: vec4<f32>,
    emit: vec4<f32>,
    hair: vec4<f32>,
    hair2: vec4<f32>,
    info: vec4<u32>,
    slabs: array<vec4<f32>, 8>,
};

struct PLight {
    pos: vec4<f32>,
    dir: vec4<f32>,
    color: vec4<f32>,
    right: vec4<f32>,
    up: vec4<f32>,
    info: vec4<u32>,
    pick: vec4<f32>,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var scene_as: acceleration_structure;
@group(0) @binding(2) var<storage, read> insts: array<Inst>;
@group(0) @binding(3) var<storage, read> verts: array<f32>;
@group(0) @binding(4) var<storage, read> tris: array<u32>;
@group(0) @binding(5) var<storage, read> mats: array<Mat>;
@group(0) @binding(6) var<storage, read> lights: array<PLight>;
@group(0) @binding(7) var<storage, read> tables: array<f32>;
@group(0) @binding(8) var<storage, read_write> accum: array<vec4<f32>>;
@group(0) @binding(9) var<storage, read_write> aux: array<vec4<f32>>;
@group(0) @binding(10) var env_cube: texture_cube_array<f32>;
@group(0) @binding(11) var env_sampler: sampler;
@group(0) @binding(12) var<storage, read_write> sky_table: array<f32>;
@group(0) @binding(13) var<uniform> batch: vec4<u32>;
@group(0) @binding(14) var<storage, read_write> ids_out: array<u32>;
@group(0) @binding(18) var video_frame: texture_2d<f32>;

const FLOATS: u32 = 15u;
const SEEN_MASK: u32 = 0x80u;
const CASTS_MASK: u32 = 0x01u;

const I_LIT_THROUGH: u32 = 1u;
const I_BODY: u32 = 2u;
const I_PASS: u32 = 4u;
const FORCE_NO_OPAQUE: u32 = 2u;
const LEVEL_SHARE: f32 = 1e-6;
const I_CLEAR: u32 = 8u;
const I_COLORED: u32 = 16u;
const I_TWO_SIDED: u32 = 32u;
const I_COVERED: u32 = 64u;
const I_SHEET: u32 = 128u;
const I_LEFT_OUT: u32 = 256u;
const I_CAUSTIC: u32 = 512u;
const TIE_SHIFT: u32 = 11u;
const CAP_CANDIDATES: u32 = 4096u;
const CAP_LEVELS: u32 = 64u;
const CAP_POPS: u32 = 4096u;
const CAP_BRANCHES: u32 = 16u;
const BROKEN_CAPPED: u32 = 3u;

fn tell_capped(which: u32) {
    ids_out[params.tile.x * params.tile.y] = (BROKEN_CAPPED << 30u) | which;
}

const M_UNLIT: u32 = 1u;
const M_HAIR: u32 = 2u;
const M_BLEND: u32 = 4u;

const K_SUN: f32 = 0.0;
const K_POINT: f32 = 1.0;
const K_SPOT: f32 = 2.0;
const K_RECT: f32 = 3.0;
const K_DISK: f32 = 4.0;

const PLANT_SHORT: u32 = 1u;
const PLANT_ROULETTE: u32 = 2u;
const PLANT_CAMERA_OFF: u32 = 4u;
const PLANT_PARTIALS: u32 = 8u;
const PLANT_NO_MS: u32 = 16u;
const PLANT_FILM_ADDED: u32 = 32u;
const PLANT_ONE_IOR: u32 = 64u;
const PLANT_RECEIVERS_NEE: u32 = 128u;
const PLANT_ALBEDO_DELTA: u32 = 256u;
const PLANT_SAMPLER: u32 = 512u;
const PLANT_SPEC_JACOBIAN: u32 = 1024u;
const PLANT_FIBER_UNIFORM: u32 = 2048u;
const PLANT_RADIUS_CM: u32 = 0x400000u;
const PLANT_TILE_SEED: u32 = 0x8000000u;
const PLANT_BRIGHT: u32 = 8192u;
const PLANT_COAT_TWICE: u32 = 0x4000000u;

fn planted_on(bit: u32) -> bool {
    return (params.seed.w & bit) != 0u;
}

fn planted_sampler() -> bool {
    return planted_on(PLANT_SAMPLER);
}

fn ior_to_f0(t: f32, i: f32) -> f32 {
    let r = (t - i) / (t + i);
    return r * r;
}

struct Ray {
    o: vec3<f32>,
    d: vec3<f32>,
};

struct Hit {
    found: bool,
    t: f32,
    inst: u32,
    prim: u32,
    bary: vec2<f32>,
    front: bool,
    veiled: bool,
    w2o: mat4x3<f32>,
    o2w: mat4x3<f32>,
};

fn vertex_at(row: Inst, prim: u32, corner: u32) -> u32 {
    return row.first_vertex + tris[row.first_index + prim * 3u + corner];
}

fn v3(v: u32, at: u32) -> vec3<f32> {
    return vec3<f32>(verts[v * FLOATS + at], verts[v * FLOATS + at + 1u], verts[v * FLOATS + at + 2u]);
}

fn srgb_word(w: f32) -> vec3<f32> {
    let u = u32(abs(w)) - 1u;
    let c = vec3<f32>(f32((u >> 16u) & 255u), f32((u >> 8u) & 255u), f32(u & 255u)) / 255.0;
    return select(pow((c + 0.055) / 1.055, vec3<f32>(2.4)), c / 12.92, c <= vec3<f32>(0.04045));
}

fn vertex_tint(row: Inst, corners: vec3<u32>, w: vec3<f32>) -> vec4<f32> {
    let a = verts[corners.x * FLOATS + 6u];
    if abs(a) < 1.0 || (hit_mapped(row) && verts[corners.x * FLOATS + 14u] != 0.0) {
        return vec4<f32>(0.0);
    }
    return vec4<f32>(srgb_word(a) * w.x + srgb_word(verts[corners.y * FLOATS + 6u]) * w.y + srgb_word(verts[corners.z * FLOATS + 6u]) * w.z, 1.0);
}

fn alpha_passes(c: RayIntersection, depth: u32, sample: u32, arrived: Arrived) -> bool {
    let row = insts[c.instance_custom_data];
    if (row.flags & I_PASS) == 0u {
        return false;
    }
    var a = mats[row.mat].base.a;
    if (row.flags & I_COVERED) != 0u {
        a = hit_alpha(row, c, arrived, a);
    }
    if a >= 1.0 {
        return false;
    }
    let h = mix32(mix32(row.seed, c.primitive_index), bitcast<u32>(c.t) ^ (sample * 0x2545f491u + depth));
    return f32(h >> 8u) * (1.0 / 16777216.0) >= a;
}

fn left_out(c: RayIntersection, depth: u32) -> bool {
    return depth == 0u && (insts[c.instance_custom_data].flags & I_LEFT_OUT) != 0u;
}

fn intersect(o: vec3<f32>, d: vec3<f32>, t_max: f32, depth: u32, sample: u32, arrived: Arrived) -> Hit {
    var veil = 3.0e38;
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(0u, SEEN_MASK, 0.0, t_max, o, d));
    var capped_n = 0u;
    while rayQueryProceed(&rq) {
        capped_n += 1u;
        if capped_n > CAP_CANDIDATES {
            tell_capped(1u);
            break;
        }
        let c = rayQueryGetCandidateIntersection(&rq);
        if !in_time(c.instance_custom_data) || left_out(c, depth) {
            continue;
        }
        if alpha_passes(c, depth, sample, arrived) {
            if (insts[c.instance_custom_data].flags & I_LIT_THROUGH) != 0u {
                veil = min(veil, c.t);
            }
            continue;
        }
        rayQueryConfirmIntersection(&rq);
    }
    let c = rayQueryGetCommittedIntersection(&rq);
    var h: Hit;
    h.found = c.kind != 0u;
    h.veiled = veil < select(1e30, c.t, h.found);
    if h.found {
        h.t = c.t;
        h.inst = c.instance_custom_data;
        h.prim = c.primitive_index;
        h.bary = c.barycentrics;
        h.front = c.front_face;
        h.w2o = c.world_to_object;
        h.o2w = c.object_to_world;
    }
    return h;
}

fn rank_of(inst: u32) -> u32 {
    return insts[inst].flags >> TIE_SHIFT;
}

fn of_glass(inst: u32) -> bool {
    return (insts[inst].flags & (I_BODY | I_SHEET)) != 0u;
}

fn foremost(near: Hit, ray: Ray, depth: u32, sample: u32, arrived: Arrived) -> Hit {
    if !near.found || rank_of(near.inst) == 0u || of_glass(near.inst) {
        return near;
    }
    let facing = abs(dot(geometry(near, ray).ng, ray.d));
    let level = LEVEL_SHARE * (near.t + length(ray.o)) / max(facing, 1.0 / 64.0);
    var first = near;
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(FORCE_NO_OPAQUE, SEEN_MASK, max(near.t - level, 0.0), near.t + level, ray.o, ray.d));
    var capped_n = 0u;
    while rayQueryProceed(&rq) {
        capped_n += 1u;
        if capped_n > CAP_CANDIDATES {
            tell_capped(2u);
            break;
        }
        let c = rayQueryGetCandidateIntersection(&rq);
        let inst = c.instance_custom_data;
        if rank_of(inst) < rank_of(first.inst) && in_time(inst) && !of_glass(inst) && !left_out(c, depth) && !alpha_passes(c, depth, sample, arrived) {
            first = hit_of(c);
            first.veiled = near.veiled;
        }
    }
    return first;
}

fn transmits(base: vec4<f32>, through: f32, open: f32, blends: bool) -> vec3<f32> {
    let tau = select(base.rgb, through * base.rgb, through > 0.0) * open;
    let a = select(1.0, clamp(base.a, 0.0, 1.0), blends);
    return clamp(vec3<f32>(1.0 - a) + a * tau, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn exits(row: Inst, c: RayIntersection, d: vec3<f32>) -> bool {
    let a = v3(vertex_at(row, c.primitive_index, 0u), 0u);
    let face = cross(v3(vertex_at(row, c.primitive_index, 1u), 0u) - a, v3(vertex_at(row, c.primitive_index, 2u), 0u) - a);
    return dot(face, c.world_to_object * vec4<f32>(d, 0.0)) > 0.0;
}

fn colored(c: RayIntersection, d: vec3<f32>, arrived: Arrived) -> vec3<f32> {
    let row = insts[c.instance_custom_data];
    let corners = vec3<u32>(vertex_at(row, c.primitive_index, 0u), vertex_at(row, c.primitive_index, 1u), vertex_at(row, c.primitive_index, 2u));
    if !exits(row, c, d) && (row.flags & I_TWO_SIDED) == 0u {
        return vec3<f32>(1.0);
    }
    let m = mats[row.mat];
    let tint = vertex_tint(row, corners, vec3<f32>(1.0 - c.barycentrics.x - c.barycentrics.y, c.barycentrics));
    let base = vec4<f32>(select(m.base.rgb, tint.rgb, tint.w > 0.5), m.base.a);
    let open = select(1.0, 1.0 - m.hair2.w, USES_FLAKES && (m.info.x & M_HAIR) == 0u);
    return hit_through(row, c, arrived, base, m.coat.z, open, (m.info.x & M_BLEND) != 0u);
}

struct Lit {
    through: vec3<f32>,
    tinted: bool,
};

const TINTS: u32 = 0u;
const BLOCKS: u32 = 1u;
const AS_SURFACE: u32 = 2u;

fn lit(o: vec3<f32>, d: vec3<f32>, t_max: f32, mask: u32, depth: u32, sample: u32, arrived: Arrived, casters: u32, enclosed: bool) -> Lit {
    var out = Lit(vec3<f32>(1.0), false);
    if t_max <= 0.0 {
        return out;
    }
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(4u, mask, 0.0, t_max, o, d));
    var capped_n = 0u;
    while rayQueryProceed(&rq) {
        capped_n += 1u;
        if capped_n > CAP_CANDIDATES {
            tell_capped(3u);
            break;
        }
        let c = rayQueryGetCandidateIntersection(&rq);
        if !in_time(c.instance_custom_data) {
            continue;
        }
        let flags = insts[c.instance_custom_data].flags;
        if casters != AS_SURFACE && (flags & I_LIT_THROUGH) != 0u {
            if casters == TINTS && !(enclosed && (flags & I_BODY) != 0u) {
                if (flags & I_COLORED) != 0u {
                    out.through = out.through * colored(c, d, arrived);
                }
                out.tinted = true;
                continue;
            }
        } else if alpha_passes(c, depth, sample, arrived) {
            continue;
        }
        rayQueryConfirmIntersection(&rq);
        rayQueryTerminate(&rq);
    }
    if rayQueryGetCommittedIntersection(&rq).kind != 0u {
        out.through = vec3<f32>(0.0);
    }
    return out;
}

struct Geo {
    p: vec3<f32>,
    ng: vec3<f32>,
    ns: vec3<f32>,
    rise: vec3<f32>,
    uv: vec2<f32>,
    tangent: vec3<f32>,
    tint: vec4<f32>,
    creased: bool,
    coat_n: vec3<f32>,
};

const CREASE_COS: f32 = 0.8660254;

fn crease_off(n: vec3<f32>, face: vec3<f32>) -> bool {
    return dot(n, n) > 1e-12 && abs(dot(normalize(n), face)) < CREASE_COS;
}

fn transform_normal(w2o: mat4x3<f32>, n: vec3<f32>) -> vec3<f32> {
    return normalize(vec3<f32>(dot(w2o[0], n), dot(w2o[1], n), dot(w2o[2], n)));
}

fn up_to_plane(p: vec3<f32>, at: vec3<f32>, n: vec3<f32>, side: f32) -> vec3<f32> {
    return n * (min(side * dot(p - at, n), 0.0) * -side / max(dot(n, n), 1e-12));
}

fn geometry(h: Hit, ray: Ray) -> Geo {
    let row = insts[h.inst];
    let a = vertex_at(row, h.prim, 0u);
    let b = vertex_at(row, h.prim, 1u);
    let c = vertex_at(row, h.prim, 2u);
    let w = vec3<f32>(1.0 - h.bary.x - h.bary.y, h.bary.x, h.bary.y);
    let pa = v3(a, 0u);
    let pb = v3(b, 0u);
    let pc = v3(c, 0u);
    var g: Geo;
    let po = pa * w.x + pb * w.y + pc * w.z;
    g.p = h.o2w * vec4<f32>(po, 1.0);
    let ng_o = cross(pb - pa, pc - pa);
    g.ng = transform_normal(h.w2o, ng_o);
    let na = v3(a, 3u);
    let nb = v3(b, 3u);
    let nc = v3(c, 3u);
    let face = normalize(ng_o);
    g.creased = crease_off(na, face) || crease_off(nb, face) || crease_off(nc, face);
    let n_o = na * w.x + nb * w.y + nc * w.z;
    g.ns = select(g.ng, transform_normal(h.w2o, n_o), dot(n_o, n_o) > 1e-12);
    if dot(g.ns, g.ng) < 0.0 {
        g.ns = -g.ns;
    }
    let sharp = min(verts[a * FLOATS + 6u], min(verts[b * FLOATS + 6u], verts[c * FLOATS + 6u])) < 0.0;
    if !sharp && (any(na != nb) || any(nb != nc)) {
        let side = select(-1.0, 1.0, dot(g.ng, ray.d) <= 0.0) * select(-1.0, 1.0, dot(n_o, ng_o) >= 0.0);
        let rise = up_to_plane(po, pa, na, side) * w.x + up_to_plane(po, pb, nb, side) * w.y + up_to_plane(po, pc, nc, side) * w.z;
        g.rise = h.o2w * vec4<f32>(rise, 0.0);
    }
    g.uv = vec2<f32>(verts[a * FLOATS + 7u], verts[a * FLOATS + 8u]) * w.x
        + vec2<f32>(verts[b * FLOATS + 7u], verts[b * FLOATS + 8u]) * w.y
        + vec2<f32>(verts[c * FLOATS + 7u], verts[c * FLOATS + 8u]) * w.z;
    let t_o = v3(a, 11u) * w.x + v3(b, 11u) * w.y + v3(c, 11u) * w.z;
    g.tangent = select(vec3<f32>(0.0), normalize(h.o2w * vec4<f32>(t_o, 0.0)), dot(t_o, t_o) > 1e-12);
    g.tint = vertex_tint(row, vec3<u32>(a, b, c), w);
    return g;
}

fn basis(n: vec3<f32>) -> mat3x3<f32> {
    let s = select(-1.0, 1.0, n.z >= 0.0);
    let a = -1.0 / (s + n.z);
    let b = n.x * n.y * a;
    let t = vec3<f32>(1.0 + s * n.x * n.x * a, s * b, -s * n.x);
    let bt = vec3<f32>(b, s + n.y * n.y * a, -n.y);
    return mat3x3<f32>(t, bt, n);
}

fn to_local(f: mat3x3<f32>, v: vec3<f32>) -> vec3<f32> {
    return vec3<f32>(dot(f[0], v), dot(f[1], v), dot(f[2], v));
}

fn env_dir(d: vec3<f32>) -> vec3<f32> {
    let c = cos(params.env.y);
    let s = sin(params.env.y);
    return vec3<f32>(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
}

fn sky_radiance(d: vec3<f32>) -> vec3<f32> {
    if params.env.x > 0.5 {
        return environment(d, 0, 0.0);
    }
    if params.sky_top.w > 0.0 {
        return mix(params.sky_low.rgb, params.sky_top.rgb, d.y * 0.5 + 0.5);
    }
    return vec3<f32>(0.0);
}

fn has_sky() -> bool {
    return params.env.x > 0.5 || params.sky_top.w > 0.0;
}

fn power_heuristic(a: f32, b: f32) -> f32 {
    let a2 = a * a;
    let b2 = b * b;
    return select(a2 / (a2 + b2), 1.0, b2 == 0.0);
}

struct LightSample {
    wi: vec3<f32>,
    dist: f32,
    l: vec3<f32>,
    pdf: f32,
    delta: bool,
};

fn falloff(li: PLight, d2: f32) -> f32 {
    if li.dir.w <= 0.0 {
        return 1.0;
    }
    let q = d2 / (li.dir.w * li.dir.w);
    let fade = clamp(1.0 - q * q, 0.0, 1.0);
    return fade * fade;
}

fn cone(li: PLight, toward_light: vec3<f32>) -> f32 {
    if li.pos.w != K_SPOT {
        return 1.0;
    }
    let c = dot(-toward_light, li.dir.xyz);
    if USES_SHAPED_LAMPS && (li.info.z & 31u) != 0u {
        return select(0.0, 1.0, c >= li.right.w);
    }
    let t = clamp((c - li.right.w) / max(li.up.w - li.right.w, 1e-4), 0.0, 1.0);
    return t * t;
}

fn concentric(u: vec2<f32>) -> vec2<f32> {
    let a = 2.0 * u - vec2<f32>(1.0);
    if all(a == vec2<f32>(0.0)) {
        return vec2<f32>(0.0);
    }
    if abs(a.x) > abs(a.y) {
        let phi = 0.78539816 * (a.y / a.x);
        return a.x * vec2<f32>(cos(phi), sin(phi));
    }
    let phi = 1.5707963 - 0.78539816 * (a.x / a.y);
    return a.y * vec2<f32>(cos(phi), sin(phi));
}

fn cap_height(sin2: f32) -> f32 {
    return sin2 / (1.0 + sqrt(max(1.0 - sin2, 0.0)));
}

fn light_sample(li: PLight, p: vec3<f32>, u: vec2<f32>) -> LightSample {
    var s: LightSample;
    let kind = li.pos.w;
    if kind == K_SUN {
        let tan_r = li.color.w;
        if tan_r <= 0.0 {
            s.wi = li.dir.xyz;
            s.dist = 1e30;
            s.l = li.color.rgb;
            s.pdf = 1.0;
            s.delta = true;
            return s;
        }
        let cos_max = 1.0 / sqrt(1.0 + tan_r * tan_r);
        let z = 1.0 - u.x * (1.0 - cos_max);
        let r = sqrt(max(1.0 - z * z, 0.0));
        let phi = 2.0 * PI * u.y;
        let f = basis(li.dir.xyz);
        s.wi = normalize(f * vec3<f32>(r * cos(phi), r * sin(phi), z));
        s.dist = 1e30;
        let omega = 2.0 * PI * (1.0 - cos_max);
        s.l = li.color.rgb / omega;
        s.pdf = 1.0 / omega;
        return s;
    }
    if kind == K_RECT || kind == K_DISK {
        var q: vec3<f32>;
        var area: f32;
        let hx = length(li.right.xyz);
        let hy = length(li.up.xyz);
        if kind == K_RECT {
            q = li.pos.xyz + li.right.xyz * (2.0 * u.x - 1.0) + li.up.xyz * (2.0 * u.y - 1.0);
            area = 4.0 * hx * hy;
        } else {
            let d = concentric(u);
            q = li.pos.xyz + li.right.xyz * d.x + li.up.xyz * d.y;
            area = PI * hx * hy;
        }
        let to = q - p;
        let d2 = max(dot(to, to), 1e-10);
        let dist = sqrt(d2);
        s.wi = to / dist;
        let facing = dot(li.dir.xyz, -s.wi);
        if facing <= 0.0 {
            return s;
        }
        s.dist = dist;
        s.l = li.color.rgb * 4.0 / area;
        s.pdf = d2 / (facing * area);
        return s;
    }
    let to = li.pos.xyz - p;
    let d2 = max(dot(to, to), 1e-10);
    let dist = sqrt(d2);
    let wc = to / dist;
    let r = li.color.w;
    if r <= 0.0 || d2 <= r * r * 1.0001 {
        s.wi = wc;
        s.dist = dist;
        s.l = li.color.rgb * falloff(li, d2) * cone(li, wc) / max(d2, r * r);
        s.pdf = 1.0;
        s.delta = true;
        return s;
    }
    let height = cap_height(r * r / d2);
    let down = u.x * height;
    let rr = sqrt(down * (2.0 - down));
    let phi = 2.0 * PI * u.y;
    let f = basis(wc);
    s.wi = normalize(f * vec3<f32>(rr * cos(phi), rr * sin(phi), 1.0 - down));
    let b = dot(to, s.wi);
    let c = d2 - r * r;
    s.dist = b - sqrt(max(b * b - c, 0.0));
    let omega = 2.0 * PI * height;
    s.l = li.color.rgb * falloff(li, d2) * cone(li, wc) / (PI * r * r);
    s.pdf = 1.0 / omega;
    return s;
}

struct LightHit {
    l: vec3<f32>,
    pdf: f32,
    t: f32,
};

fn light_hit(li: PLight, o: vec3<f32>, d: vec3<f32>) -> LightHit {
    var out: LightHit;
    let kind = li.pos.w;
    if kind == K_SUN {
        let tan_r = li.color.w;
        if tan_r <= 0.0 {
            return out;
        }
        let cos_max = 1.0 / sqrt(1.0 + tan_r * tan_r);
        if dot(d, li.dir.xyz) < cos_max {
            return out;
        }
        let omega = 2.0 * PI * (1.0 - cos_max);
        out.l = li.color.rgb / omega;
        out.pdf = 1.0 / omega;
        out.t = 1e30;
        return out;
    }
    if kind == K_RECT || kind == K_DISK {
        let n = li.dir.xyz;
        let denom = dot(d, n);
        if denom >= 0.0 {
            return out;
        }
        let t = dot(li.pos.xyz - o, n) / denom;
        if t <= 0.0 {
            return out;
        }
        let q = o + d * t - li.pos.xyz;
        let hx = length(li.right.xyz);
        let hy = length(li.up.xyz);
        let sx = dot(q, li.right.xyz) / (hx * hx);
        let sy = dot(q, li.up.xyz) / (hy * hy);
        var area = 4.0 * hx * hy;
        if kind == K_RECT {
            if abs(sx) > 1.0 || abs(sy) > 1.0 {
                return out;
            }
        } else {
            if sx * sx + sy * sy > 1.0 {
                return out;
            }
            area = PI * hx * hy;
        }
        out.l = li.color.rgb * 4.0 / area;
        out.pdf = t * t / (-denom * area);
        out.t = t;
        return out;
    }
    let r = li.color.w;
    if r <= 0.0 {
        return out;
    }
    let oc = o - li.pos.xyz;
    let b = dot(oc, d);
    let c = dot(oc, oc) - r * r;
    if c <= 0.0 {
        return out;
    }
    let disc = b * b - c;
    if disc < 0.0 {
        return out;
    }
    let t = -b - sqrt(disc);
    if t <= 0.0 {
        return out;
    }
    let d2 = dot(oc, oc);
    let wc = -oc / sqrt(d2);
    let omega = 2.0 * PI * cap_height(r * r / d2);
    out.l = li.color.rgb * falloff(li, d2) * cone(li, wc) / (PI * r * r);
    out.pdf = 1.0 / omega;
    out.t = t;
    return out;
}

fn receives(li: PLight, receivers: u32) -> bool {
    return li.info.x == 0u || (li.info.x & receivers) != 0u;
}

fn mat_bsdf(m: Mat, tint: vec4<f32>) -> Bsdf {
    var b: Bsdf;
    let base = select(m.base.rgb, tint.rgb, tint.w > 0.5);
    b.base = base;
    b.metallic = m.surf.x;
    b.rough = m.surf.y;
    b.drough = m.surf.w;
    b.a = alpha_of(m.surf.y);
    let level = m.surf.z;
    b.f0 = min(vec3<f32>(m.sss_r.w * level) * m.spec.rgb, vec3<f32>(1.0));
    b.f90 = min(2.0 * level, 1.0);
    b.coat = m.spec.w;
    b.crough = m.coat.x;
    b.ca = alpha_of(m.coat.x);
    b.sheen = m.sheen.rgb;
    b.srough = m.coat.y;
    b.trans = m.coat.z;
    b.eta = m.coat.w;
    b.grough = m.surf.y;
    b.ga = alpha_of(m.surf.y);
    b.film = m.atten.w;
    b.film_ior = m.film.x;
    b.film_nm = m.film.y;
    b.film_over = min(ior_to_f0(m.coat.w, 1.0) * m.spec.rgb, vec3<f32>(1.0));
    b.sss = m.film.z;
    b.sss_color = select(m.sss.rgb, base, m.sss.r < 0.0);
    b.tint = vec3<f32>(1.0);
    b.coat_n = vec3<f32>(0.0, 0.0, 1.0);
    if USES_ANISOTROPY {
        b.stretch = m.film.w * m.film.w;
        brush(&b);
    }
    if (m.info.x & M_HAIR) != 0u {
        b.fiber = true;
        b.sigma = m.hair.rgb;
        b.feta = m.hair.w;
        b.fv = m.hair2.xyz;
        b.fs = m.hair2.w;
        b.fsin = m.sss_r.xyz;
        b.fcos = fiber_cos(m);
    }
    b.planted = params.seed.w;
    b.hero = 3u;
    b.stack = hold_stack(m);
    return b;
}

fn fiber_cos(m: Mat) -> vec3<f32> {
    return sqrt(max(vec3<f32>(1.0) - m.sss_r.xyz * m.sss_r.xyz, vec3<f32>(0.0)));
}

fn surface_albedo(b: Bsdf) -> vec3<f32> {
    if b.fiber {
        return vec3<f32>(1.0);
    }
    let dielectric = b.base * (1.0 - b.metallic) * (1.0 - b.trans);
    let metal = b.base * b.metallic;
    let glass = vec3<f32>((1.0 - b.metallic) * b.trans);
    return clamp(dielectric + metal + glass, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn all_delta(b: Bsdf) -> bool {
    for (var k = 0u; k < LOBES; k++) {
        if b.w[k] > 0.0 && !lobe_is_delta(k, b) {
            return false;
        }
    }
    return true;
}

const LEAST_IOR: f32 = 1.0001;

fn channel_ior(ior: f32, dispersion: f32, channel: u32) -> f32 {
    if dispersion <= 0.0 || channel > 2u || planted_on(PLANT_ONE_IOR) {
        return ior;
    }
    let spread = (ior - 1.0) * dispersion / 20.0;
    return ior + spread * (f32(channel) - 1.0) * 0.5;
}

struct PathOut {
    l: vec3<f32>,
    hit: f32,
    split: vec4<f32>,
    albedo: vec3<f32>,
    normal: vec3<f32>,
    guided: f32,
};

fn group_pair(pseed: u32, sample: u32, group: u32) -> vec2<f32> {
    return to_unit(sobol_pair(pseed, sample, group));
}

fn camera_ray(px: vec2<u32>, jitter: vec2<f32>, lens: vec2<f32>) -> Ray {
    let w = f32(params.size.x);
    let h = f32(params.size.y);
    let at = straightened(vec2<f32>(f32(px.x) + jitter.x, f32(px.y) + jitter.y));
    let ndc = vec2<f32>(at.x / w * 2.0 - 1.0, 1.0 - at.y / h * 2.0);
    let near = params.inv * vec4<f32>(ndc, 1.0, 1.0);
    let mid = params.inv * vec4<f32>(ndc, 0.5, 1.0);
    let a = near.xyz / near.w;
    let b = mid.xyz / mid.w;
    var ray: Ray;
    ray.o = a;
    ray.d = normalize(b - a);
    if params.forward.w > 0.0 {
        let focal = params.eye.xyz + ray.d * focused(ray.d);
        ray.o = params.eye.xyz + on_disk(ray.d, lens);
        ray.d = normalize(focal - ray.o);
    }
    if planted_on(PLANT_CAMERA_OFF) {
        let c = cos(0.034906585);
        let sn = sin(0.034906585);
        let u = params.up.xyz;
        ray.d = ray.d * c + cross(u, ray.d) * sn + u * dot(u, ray.d) * (1.0 - c);
        let rel = ray.o - params.eye.xyz;
        ray.o = params.eye.xyz + rel * c + cross(u, rel) * sn + u * dot(u, rel) * (1.0 - c);
    }
    return ray;
}

fn reading_ray(px: vec2<u32>, jitter: vec2<f32>) -> Ray {
    let cell = (vec2<f32>(px) + jitter) / vec2<f32>(f32(params.size.x), f32(params.size.y));
    let at = params.reading_at.xyz + params.reading_u.xyz * cell.x + params.reading_v.xyz * cell.y;
    let n = params.reading_n.xyz;
    return Ray(spawn(at, n, n), -n);
}

fn reading_white() -> Mat {
    var m: Mat;
    m.base = vec4<f32>(1.0);
    m.surf = vec4<f32>(0.0, 1.0, 0.0, 0.0);
    m.spec = vec4<f32>(1.0, 1.0, 1.0, 0.0);
    m.coat = vec4<f32>(0.0, 0.0, 0.0, 1.5);
    m.sss = vec4<f32>(-1.0, 0.0, 0.0, 0.0);
    return m;
}

fn before_near(ray: Ray) -> f32 {
    if params.up.w < 0.5 || params.forward.w > 0.0 {
        return 0.0;
    }
    return dot(ray.o - params.eye.xyz, ray.d);
}

fn first_viewer() -> Viewer {
    return Viewer(params.eye.xyz, params.right.xyz, params.up.xyz, params.forward.xyz);
}

fn first_arrival(ray: Ray) -> Arrived {
    var a = Arrived(1.0 / params.pick.z, 0.0, viewer_kept(first_viewer()));
    if params.up.w > 0.5 {
        let focal = params.pick.z * stretched(ray.d);
        a.spread = dot(ray.d, params.forward.xyz) / focal;
        a.width = max(dot(ray.o - params.eye.xyz, params.forward.xyz), 0.0) / focal;
    }
    return a;
}

fn spawn(p: vec3<f32>, ng: vec3<f32>, d: vec3<f32>) -> vec3<f32> {
    let side = select(-1.0, 1.0, dot(ng, d) >= 0.0);
    let scale = max(max(abs(p.x), abs(p.y)), max(abs(p.z), 1.0));
    return p + ng * side * 1e-4 * scale;
}

fn trace_path(px: vec2<u32>, pseed: u32, sample: u32, global_sample: u32, next_channel: u32) -> PathOut {
    var out: PathOut;
    let jitter = group_pair(pseed, sample, 0u);
    let lens = group_pair(pseed, sample, 1u);
    let extra = group_pair(pseed, sample, 2u);
    path_slot = min(u32(extra.x * f32(params.size.w)), max(params.size.w, 1u) - 1u) + 1u;
    var ray = camera_ray(px, jitter, lens);
    let reading = params.reading_at.w > 0.5;
    if reading {
        ray = reading_ray(px, jitter);
    }
    mf_cut = 0u;
    mf_may = false;
    var mf_open = false;
    var mf_len = 0u;
    var mf_bits = 0u;
    mf_chained = 0u;
    var arrived = first_arrival(ray);
    hit_starts(vec2<f32>(px) + jitter);
    var looked = false;
    var tinted = false;
    var enclosed = false;
    var viewed = !reading;
    var beta = vec3<f32>(1.0);
    var l = vec3<f32>(0.0);
    var prev = Left(vec3<f32>(0.0), vec3<f32>(0.0), 0.0, true, 0xffffffffu);
    var channel = 3u;
    var before_split = vec3<f32>(0.0);
    var sigma = vec3<f32>(0.0);
    var eta_scale = 1.0;
    var aux_done = false;
    var bounces = params.path.x;
    if planted_on(PLANT_SHORT) {
        bounces = min(bounces, 2u);
    }
    var scattered = 0u;
    var coupled = 0u;
    var depth = 0u;
    var splits = 0u;
    var pending = 0u;
    var held: array<Held, 2>;
    var total = vec3<f32>(0.0);
    var total_split = vec3<f32>(0.0);
    var split_channel = 3u;
    var guided = false;
    var branched = false;
    var capped_n = 0u;
    loop {
        capped_n += 1u;
        if capped_n > CAP_BRANCHES {
            tell_capped(9u);
            break;
        }
        for (; depth <= bounces + 1u + DELTA_EXTRA; depth++) {
            let g0 = 3u + depth * 5u;
            let hit = foremost(intersect(ray.o, ray.d, 1e30, depth, global_sample, arrived), ray, depth, global_sample, arrived);
            var t = select(1e30, hit.t, hit.found);
            var fog: FogHit;
            if USES_MEDIA {
                let back = select(0.0, before_near(ray), depth == 0u && !reading);
                fog = fog_collide(ray.o - ray.d * back, ray.d, t + back, mix32(mix32(mix32(pseed, sample), depth), 0x766f6cu), fogs_met(depth, scattered));
                if fog.found {
                    t = fog.t - back;
                }
            }
            if depth > 0u && !(looked && tinted) {
                let seed = mix32(mix32(mix32(pseed, sample), depth), 0x6c697465u);
                let reach = Reach(seed, depth, global_sample, arrived, select(AS_SURFACE, BLOCKS, looked), enclosed, scattered);
                l += beta * lamps_hit(ray, prev, reach);
            }
            if any(sigma > vec3<f32>(0.0)) {
                beta = beta * exp(-sigma * min(t, 1e6));
            }
            if USES_MEDIA {
                beta *= fog.weight;
                if fog.found {
                    if scattered > bounces {
                        break;
                    }
                    if depth == 0u {
                        out.hit = 1.0;
                    }
                    if !aux_done {
                        out.albedo = clamp(fog.albedo, vec3<f32>(0.0), vec3<f32>(1.0));
                        out.normal = -ray.d;
                        aux_done = true;
                    }
                    l += beta * fog.emission;
                    beta = beta * fog.albedo;
                    var ph: Bsdf;
                    ph.phase = true;
                    ph.g = fog.g;
                    let pframe = basis(ray.d);
                    let ul = group_pair(pseed, sample, g0 + 2u);
                    let uc = group_pair(pseed, sample, g0 + 3u);
                    let look = Look(0xffffffffu, eta_scale, false, false, at_surface(arrived, t), vec3<f32>(0.0));
                    if as_live() {
                        l += beta * lit_as_live(fog, ray.d, look, ul, uc, pseed, sample, depth, global_sample);
                        break;
                    }
                    if USES_CAUSTICS {
                        mf_open = false;
                        mf_cut = 0u;
                    }
                    l += beta * next_event(ph, pframe, to_local(pframe, -ray.d), fog.p, -ray.d, look, ul, uc.x, depth, global_sample);
                    let ud = group_pair(pseed, sample, g0);
                    let z = medium_turn(fog.g, ud.x);
                    let r = sqrt(max(0.0, 1.0 - z * z));
                    prev = Left(fog.p, vec3<f32>(0.0), medium_phase(fog.g, z), false, 0xffffffffu);
                    scattered += 1u;
                    if scattered >= params.path.y && channel > 2u {
                        let q = min(max(beta.x, max(beta.y, beta.z)) * eta_scale * 0.95, 1.0);
                        if !survives(scattered, q, uc.y) {
                            break;
                        }
                        if !planted_on(PLANT_ROULETTE) {
                            beta = beta / q;
                        }
                    }
                    let fog_d = normalize(pframe * vec3<f32>(r * cos(2.0 * PI * ud.y), r * sin(2.0 * PI * ud.y), z));
                    arrived = bounced(arrived, fog.p, ray.d, fog_d, true, footprint(arrived, t), 1.0 - abs(fog.g));
                    looked = true;
                    tinted = false;
                    viewed = false;
                    enclosed = eta_scale > IN_GLASS;
                    ray.o = fog.p;
                    ray.d = fog_d;
                    continue;
                }
            }
            if !hit.found {
                if depth == 0u && params.sky_low.w == 0.0 {
                    let least = min(beta.x, min(beta.y, beta.z));
                    l += (beta - least) * params.ground.rgb;
                    out.hit = 1.0 - least;
                } else if depth == 0u {
                    let seen = background(ray.d, true);
                    l += beta * seen;
                    out.hit = 1.0;
                    out.albedo = clamp(seen, vec3<f32>(0.0), vec3<f32>(1.0));
                    aux_done = true;
                } else if viewed || has_sky() {
                    let sampled = sky_pdf(ray.d) * params.pick.x;
                    if sampled <= 0.0 || !(looked && (tinted || hit.veiled)) {
                        var mis = 1.0;
                        if !prev.delta {
                            mis = power_heuristic(prev.pdf, sampled);
                        }
                        l += beta * sky_seen(ray.d, viewed) * mis;
                    }
                }
                break;
            }
            if depth == 0u {
                out.hit = 1.0;
            }
            let row = insts[hit.inst];
            if enclosed && (row.flags & I_BODY) != 0u {
                looked = false;
                tinted = false;
            }
            let wo_world = -ray.d;
            var g = geometry(hit, ray);
            var m = mats[row.mat];
            let unbent = g.ns;
            hit_surface(row, hit, arrived, wo_world, &m, &g);
            if reading && depth == 0u {
                m = reading_white();
                g.tint = vec4<f32>(0.0);
            }
            let passes = (row.flags & I_LIT_THROUGH) != 0u;
            if any(m.emit.rgb > vec3<f32>(0.0)) {
                l += beta * m.emit.rgb;
                if USES_COAT_GLOW {
                    l -= beta * m.emit.rgb * coat_keeps(m, g, wo_world);
                }
            }
            if (m.info.x & M_UNLIT) != 0u {
                let unlit = select(m.base.rgb, g.tint.rgb, g.tint.w > 0.5);
                l += beta * unlit;
                if !aux_done {
                    out.albedo = clamp(unlit, vec3<f32>(0.0), vec3<f32>(1.0));
                    out.normal = g.ns;
                    aux_done = true;
                }
                break;
            }
            if scattered > bounces {
                break;
            }
            var b = mat_bsdf(m, g.tint);
            if scattered > 0u && params.path.w == 0u && ((row.flags & I_CAUSTIC) == 0u || as_live()) {
                regularize(&b);
            }
            b.fh = 2.0 * group_pair(pseed, sample, g0 + 4u).x - 1.0;
            let entering = dot(g.ng, wo_world) >= 0.0;
            var ns = select(g.ns, g.ng, b.trans > 0.0 && g.creased);
            var ng = g.ng;
            if !entering {
                ns = -ns;
                ng = -ng;
            }
            if dot(ns, wo_world) <= 0.0 {
                ns = ng;
            }
            if (USES_FLAKES || USES_RETRO) && !b.fiber && (entering || b.trans <= 0.0 || (row.flags & I_SHEET) != 0u) {
                lay_flakes(&b, m, hit, g, ns, unbent, ray.d, footprint(arrived, t), group_pair(pseed, sample, g0 + 4u).y);
            }
            if b.trans > 0.0 {
                let splits = (m.sheen.w > 0.0 && !planted_on(PLANT_ONE_IOR)) || m.atten.w > 0.0;
                if splits && channel > 2u {
                    channel = next_channel;
                    var pick = vec3<f32>(0.0);
                    pick[channel] = 1.0;
                    beta = beta * pick;
                    before_split = l;
                    l = vec3<f32>(0.0);
                }
                b.sheet = USES_SHEET && (row.flags & I_SHEET) != 0u;
                let ior = max(channel_ior(b.eta, m.sheen.w, channel), LEAST_IOR);
                b.eta = select(1.0 / ior, ior, entering || b.sheet);
                if entering {
                    b.tint = b.base;
                }
                if b.sheet {
                    b.tint = b.base * exp(-m.atten.rgb);
                }
            }
            b.hero = channel;
            var frame = basis(ns);
            if b.fiber && dot(g.tangent, g.tangent) > 0.0 {
                let tt = normalize(g.tangent - ns * dot(g.tangent, ns));
                frame = mat3x3<f32>(tt, cross(ns, tt), ns);
            } else if brushed(b) {
                frame = brush_frame(row, hit, g, ns, m, !entering);
            }
            var wo = to_local(frame, wo_world);
            if !b.fiber {
                wo.z = max(wo.z, 1e-5);
            }
            if USES_COAT_NORMAL && dot(g.coat_n, g.coat_n) > 0.0 {
                b.coat_n = to_local(frame, g.coat_n);
                b.coat = select(0.0, b.coat, dot(b.coat_n, wo) > 1e-5);
                b.coat_lost = coat_lost(b, wo, vec2<f32>(group_pair(pseed, sample, g0 + 1u).x, group_pair(pseed, sample, g0 + 4u).x));
            }
            bsdf_weights(&b, wo);
            let delta_only = all_delta(b);
            if !aux_done {
                let first_delta = delta_only && depth == 0u && planted_on(PLANT_ALBEDO_DELTA);
                if !delta_only || depth == bounces || first_delta {
                    out.albedo = select(surface_albedo(b), vec3<f32>(1.0), first_delta);
                    out.normal = ns;
                    aux_done = true;
                }
            }
            let p = g.p;
            if !delta_only {
                let ul = group_pair(pseed, sample, g0 + 2u);
                let uc = group_pair(pseed, sample, g0 + 3u);
                let look = Look(row.receivers, eta_scale, passes && looked, viewed && b.trans > 0.0 && !b.fiber, at_surface(arrived, t), select(g.rise, vec3<f32>(0.0), b.fiber));
                if USES_CAUSTICS {
                    let caster = (row.flags & I_CAUSTIC) != 0u;
                    mf_may = !caster;
                    mf_cut = 0u;
                    if !caster {
                        mf_b = b;
                        mf_frame = frame;
                        mf_wo = wo;
                        mf_ng = ng;
                        mf_look = look;
                        mf_depth = depth;
                        mf_sample = global_sample;
                        mf_shared = scattered < bounces;
                    }
                }
                l += beta * next_event(b, frame, wo, p, ng, look, ul, uc.x, depth, global_sample);
                if USES_CAUSTICS {
                    mf_may = false;
                }
            }
            var ud = group_pair(pseed, sample, g0);
            if coupled < 2u && !delta_only {
                ud = to_unit(sobol_scatter(pseed, sample, coupled));
                coupled += 1u;
            }
            let uo = group_pair(pseed, sample, g0 + 1u);
            let uw = group_pair(pseed, sample, g0 + 4u);
            var s = bsdf_sample(b, wo, uo.x, vec4<f32>(ud, uo.y, uw.y));
            if s.pdf <= 0.0 || all(s.weight <= vec3<f32>(0.0)) {
                break;
            }
            if s.lobe == L_GLASS && s.delta && splits < GLASS_SPLITS {
                let parts = glass_split(b, wo);
                if any(parts.reflected > vec3<f32>(0.0)) && any(parts.refracted > vec3<f32>(0.0)) {
                    var rd = frame * turned_back(L_GLASS, b, vec3<f32>(-wo.x, -wo.y, wo.z));
                    let rg = dot(rd, ng);
                    if rg <= 0.0 {
                        rd = normalize(rd - ng * (2.0 * rg));
                    }
                    held[pending] = Held(mf_spawn(p, g.ng, rd, hit.inst, row.flags), rd, bounced(arrived, p, ray.d, rd, false, footprint(arrived, t), 0.0), beta * parts.reflected, sigma, eta_scale, depth + 1u, row.receivers, scattered, coupled, channel);
                    pending += 1u;
                    splits += 1u;
                    s.wi = parts.wi;
                    s.weight = parts.refracted;
                }
            }
            var wi_world = frame * s.wi;
            let dg = dot(wi_world, ng);
            if !b.fiber && (s.wi.z > 0.0) != (dg > 0.0) {
                wi_world = normalize(wi_world - ng * (2.0 * dg));
            }
            if s.lobe == L_GLASS && s.wi.z < 0.0 && !b.sheet {
                sigma = select(vec3<f32>(0.0), m.atten.rgb, entering);
                eta_scale = eta_scale * b.eta * b.eta;
            }
            var next_p = p;
            var next_n = g.ng;
            var next_d = wi_world;
            beta = beta * s.weight;
            prev = Left(p, lamp_normal(b, frame), s.pdf, s.delta, row.receivers);
            if s.lobe == L_SSS {
                let seed = mix32(mix32(pseed, sample), depth);
                let inside = select(b.sss_color, stack_inside, USES_STACKS && b.stack > 0u);
                let walk = sss_walk(hit.inst, p, ng, wi_world, m.sss_r.xyz, inside, seed, depth, global_sample, arrived);
                if all(walk.weight <= vec3<f32>(0.0)) {
                    break;
                }
                next_p = walk.p;
                next_n = walk.n;
                beta = beta * walk.weight;
                let out_frame = basis(walk.n);
                let ul = walk_unit(seed, WALK_STEPS * 2u);
                let uc = walk_unit(seed, WALK_STEPS * 2u + 1u);
                let look = Look(row.receivers, eta_scale, false, false, at_surface(arrived, t), vec3<f32>(0.0));
                l += beta * next_event(white_diffuse(), out_frame, vec3<f32>(0.0, 0.0, 1.0), walk.p, walk.n, look, ul, uc.x, depth, global_sample);
                let c = cosine_sample(walk_unit(seed, WALK_STEPS * 2u + 2u));
                next_d = out_frame * c;
                prev = Left(walk.p, walk.n, c.z * INV_PI, s.delta, row.receivers);
                arrived.viewer = viewer_moved(arrived.viewer, next_p - p);
            }
            let crosses = dot(next_n, ray.d) * dot(next_n, next_d) > 0.0;
            let refracts = s.lobe == L_GLASS && s.wi.z < 0.0;
            let inward = dot(next_n, next_d) < 0.0;
            if USES_CAUSTICS {
                let caster = (row.flags & I_CAUSTIC) != 0u;
                if caster && s.delta && mf_open && (mf_len == 0u || hit.inst == mf_chained) && mf_len < MF_LONGEST {
                    if mf_len == 0u {
                        mf_first = p;
                    }
                    mf_hue = channel;
                    mf_bits |= select(1u, 0u, refracts) << mf_len;
                    mf_len += 1u;
                    mf_chained = hit.inst;
                } else if !caster && !s.delta && s.lobe != L_SSS {
                    mf_open = true;
                    mf_len = 0u;
                    mf_bits = 0u;
                    mf_from = p;
                    mf_from_n = lamp_normal(b, frame);
                } else {
                    mf_open = false;
                }
                mf_cut = select(0u, MF_CUT_HITS, mf_open && mf_len > 0u && mf_handles(mf_chained, mf_len, mf_bits));
            }
            viewed = viewed && refracts;
            if looked && passes && (refracts || (tinted && inward)) {
                tinted = true;
            } else {
                looked = !s.delta;
                tinted = false;
                enclosed = eta_scale > IN_GLASS;
            }
            arrived = bounced(arrived, next_p, ray.d, next_d, crosses, footprint(arrived, t), lobe_width(s.lobe, s.delta, b));
            if !s.delta {
                scattered += 1u;
            }
            if !s.delta && scattered >= params.path.y && channel > 2u {
                let ur = group_pair(pseed, sample, g0 + 3u);
                let q = min(max(beta.x, max(beta.y, beta.z)) * eta_scale * 0.95, 1.0);
                if !survives(scattered, q, ur.y) {
                    break;
                }
                if !planted_on(PLANT_ROULETTE) {
                    beta = beta / q;
                }
            }
            if TRAINING && !branched && channel > 2u && !s.delta {
                train_record(next_p, next_d, l, beta);
            }
            ray.o = mf_spawn(next_p, next_n, next_d, hit.inst, row.flags);
            ray.d = next_d;
        }
        if TRAINING && !branched {
            train_flush(select(vec3<f32>(0.0), l, channel > 2u));
        }
        if channel > 2u {
            total += l;
        } else {
            total += before_split;
            total_split += l;
            split_channel = channel;
        }
        if !branched {
            guided = aux_done;
        }
        if pending == 0u {
            break;
        }
        pending -= 1u;
        let h = held[pending];
        branched = true;
        ray = Ray(h.o, h.d);
        arrived = h.arrived;
        looked = false;
        tinted = false;
        enclosed = false;
        viewed = false;
        beta = h.beta;
        sigma = h.sigma;
        eta_scale = h.eta_scale;
        depth = h.depth;
        scattered = h.scattered;
        coupled = h.coupled;
        channel = h.channel;
        prev = Left(h.o, vec3<f32>(0.0), 1.0, true, h.receivers);
        mf_open = false;
        mf_cut = 0u;
        aux_done = true;
        l = vec3<f32>(0.0);
        before_split = vec3<f32>(0.0);
    }
    if planted_on(PLANT_BRIGHT) {
        total = total * 2.0;
        total_split = total_split * 2.0;
    }
    out.l = finite_or_zero(total);
    out.split = vec4<f32>(finite_or_zero(total_split), f32(split_channel));
    out.guided = select(0.0, 1.0, guided);
    return out;
}

fn finite_or_zero(v: vec3<f32>) -> vec3<f32> {
    return select(v, vec3<f32>(0.0), any(v != v) || any(abs(v) > vec3<f32>(3.0e38)));
}

const IN_GLASS: f32 = 1.001;

struct Look {
    receivers: u32,
    eta_scale: f32,
    reached: bool,
    viewed: bool,
    arrived: Arrived,
    rise: vec3<f32>,
};

fn at_surface(a: Arrived, t: f32) -> Arrived {
    var b = a;
    b.width = footprint(a, t);
    return b;
}

fn lobe_width(lobe: u32, delta: bool, b: Bsdf) -> f32 {
    if delta {
        return 0.0;
    }
    switch lobe {
        case L_SPEC, L_METAL: {
            return select(b.a, stack_left, USES_STACKS && b.stack > 0u);
        }
        case L_COAT: {
            return b.ca;
        }
        case L_GLASS: {
            return b.ga;
        }
        default: {
            return 1.0;
        }
    }
}

fn next_event(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, p: vec3<f32>, ng: vec3<f32>, look: Look, u: vec2<f32>, uc: f32, depth: u32, sample: u32) -> vec3<f32> {
    let pick_sky = params.pick.x;
    var wi_world: vec3<f32>;
    var radiance: vec3<f32>;
    var pdf: f32;
    var dist: f32;
    var delta = false;
    var mask = CASTS_MASK;
    var caustic = vec3<f32>(0.0);
    if uc < pick_sky {
        let s = sky_sample(u);
        if s.pdf <= 0.0 {
            return caustic;
        }
        wi_world = s.d;
        pdf = s.pdf * pick_sky;
        radiance = sky_seen(s.d, look.viewed && to_local(frame, s.d).z < 0.0);
        dist = 1e30;
    } else {
        if params.path.z == 0u {
            return caustic;
        }
        let chosen = pick_lamp(p, lamp_normal(b, frame), uc);
        if chosen.pdf <= 0.0 {
            return caustic;
        }
        let li = lights[chosen.row];
        if !receives(li, look.receivers) {
            return caustic;
        }
        let s = lamp_sample(li, p, u);
        if s.pdf <= 0.0 {
            return caustic;
        }
        if USES_CAUSTICS && mf_may && !as_live() {
            caustic = mf_through_casters(b, frame, wo, p, ng, look, li, s, chosen.pdf, depth, sample, mix32(mix32(bitcast<u32>(u.x), bitcast<u32>(u.y)), depth ^ 0x6d66u));
        }
        wi_world = s.wi;
        pdf = s.pdf * chosen.pdf;
        radiance = s.l;
        dist = s.dist;
        delta = s.delta;
        mask = li.info.y;
    }
    let wi = to_local(frame, wi_world);
    let e = bsdf_eval(b, wo, wi);
    if (e.w <= 0.0 && !delta) || all(e.xyz <= vec3<f32>(0.0)) || (look.reached && wi.z < 0.0) {
        return caustic;
    }
    var o = select(spawn(p, ng, wi_world), p, USES_MEDIA && b.phase);
    var toward = wi_world;
    if wi.z > 0.0 && dot(ng, wi_world) < 0.0 && any(look.rise != vec3<f32>(0.0)) {
        o = spawn(p + look.rise, ng, ng);
        if dist < 1e30 {
            let to = p + wi_world * dist - o;
            dist = length(to);
            toward = to / dist;
        }
    }
    let into = b.trans > 0.0 && !b.sheet && wi.z < 0.0;
    let enclosed = look.eta_scale * select(1.0, b.eta * b.eta, into) > IN_GLASS;
    let clear = lit(o, toward, dist * 0.9999, mask, depth, sample, look.arrived, TINTS, enclosed);
    if all(clear.through <= vec3<f32>(0.0)) {
        return caustic;
    }
    var tr = vec3<f32>(1.0);
    if USES_MEDIA {
        if !as_live() {
            tr = fog_transmittance(o, toward, min(dist, 1e30), mix32(mix32(bitcast<u32>(u.x), bitcast<u32>(u.y)), depth));
        }
    }
    var mis = 1.0;
    if !delta && !clear.tinted {
        mis = power_heuristic(pdf, e.w);
    }
    return caustic + e.xyz * radiance * clear.through * tr * (mis / pdf);
}

@compute @workgroup_size(8, 8)
fn path_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    if !in_tile(id.xy) {
        return;
    }
    let px = batch.zw + id.xy;
    if stopped(px) {
        return;
    }
    let pixel = tile_index(id.xy);
    let seeded = select(px, id.xy, planted_on(PLANT_TILE_SEED));
    let pseed = pixel_seed(params.seed.xy, params.seed.z, seeded.x, seeded.y);
    for (var half = 0u; half < halves(); half++) {
        trace_half(px, pixel + half * params.tile.x * params.tile.y, half, half_seed(pseed, half));
    }
}

fn trace_half(px: vec2<u32>, pixel: u32, half: u32, pseed: u32) {
    var sum = accum[pixel];
    var albedo = aux[pixel * 2u];
    var normal = aux[pixel * 2u + 1u];
    let held = rr_base() + pixel * 2u;
    for (var k = 0u; k < RR_SLOTS; k++) {
        rr[k] = select(aux[held + k / 4u][k % 4u], f32(lowbias32(mix32(pseed, 0x7272u + k)) >> 8u) * (1.0 / 16777216.0), batch.x == 0u);
    }
    let held_split = split_base() + pixel * 2u;
    let splits_held = arrayLength(&aux) > split_base();
    var split = vec4<f32>(0.0);
    var counts = vec4<f32>(0.0);
    if splits_held {
        split = aux[held_split];
        counts = aux[held_split + 1u];
    }
    var partial = vec4<f32>(0.0);
    let ways = halves();
    for (var k = (half + ways - batch.x % ways) % ways; k < batch.y; k += ways) {
        let global_sample = batch.x + k;
        let next_channel = half_channel(u32(counts.x + counts.y + counts.z), half);
        let r = trace_path(px, pseed, half_index(global_sample), global_sample, next_channel);
        if planted_on(PLANT_PARTIALS) {
            partial += vec4<f32>(r.l, 1.0);
        } else {
            sum += vec4<f32>(r.l, 1.0);
        }
        albedo += vec4<f32>(r.albedo, r.hit);
        normal += vec4<f32>(r.normal, r.guided);
        if r.split.w < 2.5 {
            split += vec4<f32>(r.split.xyz, 0.0);
            counts[u32(r.split.w)] += 1.0;
        }
        catch_shadow(px, pseed, half_index(global_sample), global_sample, pixel, r);
    }
    accum[pixel] = sum + partial;
    aux[pixel * 2u] = albedo;
    aux[pixel * 2u + 1u] = normal;
    aux[held] = vec4<f32>(rr[0], rr[1], rr[2], rr[3]);
    aux[held + 1u] = vec4<f32>(rr[4], rr[5], rr[6], rr[7]);
    if splits_held {
        aux[held_split] = split;
        aux[held_split + 1u] = counts;
    }
}
