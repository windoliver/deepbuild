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

fn rr_base() -> u32 {
    return params.size.x * params.size.y * 2u;
}

fn split_base() -> u32 {
    return params.size.x * params.size.y * 4u;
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

const FLOATS: u32 = 15u;
const SKY_W: u32 = 64u;
const SKY_H: u32 = 32u;
const SKY_CELLS: u32 = 2048u;
const SKY_COND: u32 = 2048u;
const SKY_MARG: u32 = 4096u;
const SKY_TOTAL: u32 = 4128u;

const SEEN_MASK: u32 = 0x80u;
const CASTS_MASK: u32 = 0x01u;

const I_PASS: u32 = 4u;
const FORCE_NO_OPAQUE: u32 = 2u;
const I_CLEAR: u32 = 8u;
const TIE_SHIFT: u32 = 8u;

const M_UNLIT: u32 = 1u;
const M_HAIR: u32 = 2u;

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
const PLANT_BRIGHT: u32 = 8192u;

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
    let u = u32(w);
    let c = vec3<f32>(f32((u >> 16u) & 255u), f32((u >> 8u) & 255u), f32(u & 255u)) / 255.0;
    return select(pow((c + 0.055) / 1.055, vec3<f32>(2.4)), c / 12.92, c <= vec3<f32>(0.04045));
}

fn alpha_passes(c: RayIntersection, depth: u32, sample: u32) -> bool {
    let row = insts[c.instance_custom_data];
    if (row.flags & I_PASS) == 0u {
        return false;
    }
    let a = mats[row.mat].base.a;
    if a >= 1.0 {
        return false;
    }
    let h = mix32(mix32(row.seed, c.primitive_index), bitcast<u32>(c.t) ^ (sample * 0x2545f491u + depth));
    return f32(h >> 8u) * (1.0 / 16777216.0) >= a;
}

fn intersect(o: vec3<f32>, d: vec3<f32>, t_max: f32, depth: u32, sample: u32) -> Hit {
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(0u, SEEN_MASK, 0.0, t_max, o, d));
    while rayQueryProceed(&rq) {
        let c = rayQueryGetCandidateIntersection(&rq);
        if !in_time(c.instance_custom_data) || alpha_passes(c, depth, sample) {
            continue;
        }
        rayQueryConfirmIntersection(&rq);
    }
    let c = rayQueryGetCommittedIntersection(&rq);
    var h: Hit;
    h.found = c.kind != 0u;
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

fn occluded(o: vec3<f32>, d: vec3<f32>, t_max: f32, mask: u32, depth: u32, sample: u32) -> bool {
    if t_max <= 0.0 {
        return false;
    }
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(4u, mask, 0.0, t_max, o, d));
    while rayQueryProceed(&rq) {
        let c = rayQueryGetCandidateIntersection(&rq);
        if !in_time(c.instance_custom_data) || alpha_passes(c, depth, sample) {
            continue;
        }
        rayQueryConfirmIntersection(&rq);
        rayQueryTerminate(&rq);
    }
    return rayQueryGetCommittedIntersection(&rq).kind != 0u;
}

struct Geo {
    p: vec3<f32>,
    ng: vec3<f32>,
    ns: vec3<f32>,
    uv: vec2<f32>,
    tangent: vec3<f32>,
    tint: vec4<f32>,
    creased: bool,
};

const CREASE_COS: f32 = 0.8660254;

fn crease_off(n: vec3<f32>, face: vec3<f32>) -> bool {
    return dot(n, n) > 1e-12 && abs(dot(normalize(n), face)) < CREASE_COS;
}

fn transform_normal(w2o: mat4x3<f32>, n: vec3<f32>) -> vec3<f32> {
    return normalize(vec3<f32>(dot(w2o[0], n), dot(w2o[1], n), dot(w2o[2], n)));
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
    g.uv = vec2<f32>(verts[a * FLOATS + 7u], verts[a * FLOATS + 8u]) * w.x
        + vec2<f32>(verts[b * FLOATS + 7u], verts[b * FLOATS + 8u]) * w.y
        + vec2<f32>(verts[c * FLOATS + 7u], verts[c * FLOATS + 8u]) * w.z;
    let t_o = v3(a, 11u) * w.x + v3(b, 11u) * w.y + v3(c, 11u) * w.z;
    g.tangent = select(vec3<f32>(0.0), normalize(h.o2w * vec4<f32>(t_o, 0.0)), dot(t_o, t_o) > 1e-12);
    let ta = verts[a * FLOATS + 6u];
    if ta >= 0.0 {
        g.tint = vec4<f32>(srgb_word(ta) * w.x + srgb_word(verts[b * FLOATS + 6u]) * w.y + srgb_word(verts[c * FLOATS + 6u]) * w.z, 1.0);
    }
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
        let a = textureSampleLevel(env_cube, env_sampler, env_dir(d), 0, 0.0).rgb;
        if params.env.w <= 0.0 {
            return a * params.env.z;
        }
        return mix(a, textureSampleLevel(env_cube, env_sampler, env_dir(d), 1, 0.0).rgb, params.env.w) * params.env.z;
    }
    if params.sky_top.w > 0.0 {
        return mix(params.sky_low.rgb, params.sky_top.rgb, d.y * 0.5 + 0.5);
    }
    return vec3<f32>(0.0);
}

fn sky_cell_dir(u: f32, v: f32) -> vec3<f32> {
    let phi = 2.0 * PI * u;
    let theta = PI * v;
    let st = sin(theta);
    return vec3<f32>(st * cos(phi), cos(theta), st * sin(phi));
}

@compute @workgroup_size(64)
fn sky_cells_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x;
    if k >= SKY_CELLS {
        return;
    }
    let x = k % SKY_W;
    let y = k / SKY_W;
    var sum = 0.0;
    for (var j = 0u; j < 4u; j++) {
        for (var i = 0u; i < 4u; i++) {
            let u = (f32(x) + (f32(i) + 0.5) / 4.0) / f32(SKY_W);
            let v = (f32(y) + (f32(j) + 0.5) / 4.0) / f32(SKY_H);
            sum += luminance(sky_radiance(sky_cell_dir(u, v))) * sin(PI * v);
        }
    }
    sky_table[k] = sum / 16.0;
}

fn row_sin(y: u32) -> f32 {
    var s = 0.0;
    for (var j = 0u; j < 4u; j++) {
        s += sin(PI * (f32(y) + (f32(j) + 0.5) / 4.0) / f32(SKY_H));
    }
    return s / 4.0;
}

@compute @workgroup_size(1)
fn sky_cdf_cs() {
    var seen = 0.0;
    var spread = 0.0;
    for (var y = 0u; y < SKY_H; y++) {
        let s = row_sin(y);
        for (var x = 0u; x < SKY_W; x++) {
            seen += sky_table[y * SKY_W + x];
            spread += s;
        }
    }
    let mean = seen / max(spread, 1e-12) * 1.001;
    var total = 0.0;
    for (var y = 0u; y < SKY_H; y++) {
        let s = row_sin(y);
        var row = 0.0;
        for (var x = 0u; x < SKY_W; x++) {
            let k = y * SKY_W + x;
            sky_table[k] = max(sky_table[k] - mean * s, 0.0);
            row += sky_table[k];
            sky_table[SKY_COND + y * SKY_W + x] = row;
        }
        total += row;
        sky_table[SKY_MARG + y] = total;
    }
    sky_table[SKY_TOTAL] = total;
}

fn search(first: u32, count: u32, wanted: f32) -> u32 {
    var lo = 0u;
    var hi = count - 1u;
    loop {
        if lo >= hi {
            break;
        }
        let mid = (lo + hi) / 2u;
        if sky_table[first + mid] <= wanted {
            lo = mid + 1u;
        } else {
            hi = mid;
        }
    }
    return lo;
}

struct SkySample {
    d: vec3<f32>,
    pdf: f32,
};

fn sky_sample(u: vec2<f32>) -> SkySample {
    let total = sky_table[SKY_TOTAL];
    var out: SkySample;
    if total <= 0.0 {
        return out;
    }
    let y = search(SKY_MARG, SKY_H, u.y * total);
    let row_lo = select(0.0, sky_table[SKY_MARG + y - 1u], y > 0u);
    let row = sky_table[SKY_MARG + y] - row_lo;
    let x = search(SKY_COND + y * SKY_W, SKY_W, u.x * row);
    let cell_lo = select(0.0, sky_table[SKY_COND + y * SKY_W + x - 1u], x > 0u);
    let cell = sky_table[y * SKY_W + x];
    let fx = clamp((u.x * row - cell_lo) / max(cell, 1e-12), 0.0, 1.0);
    let fy = clamp((u.y * total - row_lo) / max(row, 1e-12), 0.0, 1.0);
    let uu = (f32(x) + fx) / f32(SKY_W);
    let vv = (f32(y) + fy) / f32(SKY_H);
    out.d = sky_cell_dir(uu, vv);
    out.pdf = sky_pdf_cell(x, y, vv);
    return out;
}

fn sky_pdf_cell(x: u32, y: u32, v: f32) -> f32 {
    if sky_table[SKY_TOTAL] <= 0.0 {
        return 0.0;
    }
    let st = max(sin(PI * v), 1e-6);
    let p = sky_table[y * SKY_W + x] / sky_table[SKY_TOTAL];
    return p * f32(SKY_CELLS) / (2.0 * PI * PI * st);
}

fn sky_pdf(d: vec3<f32>) -> f32 {
    let v = acos(clamp(d.y, -1.0, 1.0)) / PI;
    var u = atan2(d.z, d.x) / (2.0 * PI);
    if u < 0.0 {
        u += 1.0;
    }
    let x = min(u32(u * f32(SKY_W)), SKY_W - 1u);
    let y = min(u32(v * f32(SKY_H)), SKY_H - 1u);
    return sky_pdf_cell(x, y, v);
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
    let sin2 = r * r / d2;
    let cos_max = sqrt(max(1.0 - sin2, 0.0));
    let z = 1.0 - u.x * (1.0 - cos_max);
    let rr = sqrt(max(1.0 - z * z, 0.0));
    let phi = 2.0 * PI * u.y;
    let f = basis(wc);
    s.wi = normalize(f * vec3<f32>(rr * cos(phi), rr * sin(phi), z));
    let b = dot(to, s.wi);
    let c = d2 - r * r;
    s.dist = b - sqrt(max(b * b - c, 0.0));
    let omega = 2.0 * PI * (1.0 - cos_max);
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
    let cos_max = sqrt(max(1.0 - r * r / d2, 0.0));
    let omega = 2.0 * PI * (1.0 - cos_max);
    out.l = li.color.rgb * falloff(li, d2) * cone(li, wc) / (PI * r * r);
    out.pdf = 1.0 / omega;
    out.t = t;
    return out;
}

fn pick_light(u: f32) -> u32 {
    let n = params.path.z;
    var lo = 0u;
    var hi = n - 1u;
    loop {
        if lo >= hi {
            break;
        }
        let mid = (lo + hi) / 2u;
        if lights[mid].pick.y <= u {
            lo = mid + 1u;
        } else {
            hi = mid;
        }
    }
    return lo;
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
    b.f0 = min(vec3<f32>(0.08 * level) * m.spec.rgb, vec3<f32>(1.0));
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
    b.sss = m.film.z;
    b.sss_color = select(m.sss.rgb, base, m.sss.r < 0.0);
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
    let ndc = vec2<f32>((f32(px.x) + jitter.x) / w * 2.0 - 1.0, 1.0 - (f32(px.y) + jitter.y) / h * 2.0);
    let near = params.inv * vec4<f32>(ndc, 1.0, 1.0);
    let mid = params.inv * vec4<f32>(ndc, 0.5, 1.0);
    let a = near.xyz / near.w;
    let b = mid.xyz / mid.w;
    var ray: Ray;
    ray.o = a;
    ray.d = normalize(b - a);
    if params.forward.w > 0.0 {
        let focus = params.right.w / max(dot(ray.d, params.forward.xyz), 1e-6);
        let focal = params.eye.xyz + ray.d * focus;
        let disk = concentric(lens) * params.forward.w;
        ray.o = params.eye.xyz + params.right.xyz * disk.x + params.up.xyz * disk.y;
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

fn msaa_at(n: u32, k: u32) -> vec2<f32> {
    if n != 4u {
        return vec2<f32>(0.5);
    }
    var at = array<vec2<f32>, 4>(
        vec2<f32>(0.375, 0.125),
        vec2<f32>(0.875, 0.375),
        vec2<f32>(0.125, 0.625),
        vec2<f32>(0.625, 0.875),
    );
    return at[k];
}

struct IdHit {
    found: bool,
    clear: bool,
    item: u32,
    inst: u32,
    prim: u32,
    push: f32,
    o2w: mat4x3<f32>,
};

fn tie_push(c: RayIntersection) -> f32 {
    let rank = insts[c.instance_custom_data].flags >> TIE_SHIFT;
    if rank == 0u {
        return 1.0;
    }
    var h: Hit;
    h.found = true;
    h.t = c.t;
    h.inst = c.instance_custom_data;
    h.prim = c.primitive_index;
    h.bary = c.barycentrics;
    h.front = c.front_face;
    h.w2o = c.world_to_object;
    h.o2w = c.object_to_world;
    var r: Ray;
    let g = geometry(h, r);
    let axis = normalize(cross(params.up.xyz, params.right.xyz));
    let cos_t = max(abs(dot(g.ns, axis)), 1.0 / 64.0);
    let slope = sqrt(1.0 - cos_t * cos_t) / cos_t / max(params.pick.z, 1.0);
    let k = f32(rank) * (2.384e-7 + slope / 64.0);
    return 1.0 / max(1.0 - k, 1e-6);
}

fn id_hit(o: vec3<f32>, d: vec3<f32>, skip: u32) -> IdHit {
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(FORCE_NO_OPAQUE, SEEN_MASK, 0.0, 1e30, o, d));
    var out: IdHit;
    var best = 3.0e38;
    while rayQueryProceed(&rq) {
        let c = rayQueryGetCandidateIntersection(&rq);
        let row = insts[c.instance_custom_data];
        if !in_time(c.instance_custom_data) || (row.flags & skip) != 0u || alpha_passes(c, 0u, 0u) {
            continue;
        }
        let push = tie_push(c);
        let t = c.t * push;
        if t < best {
            best = t;
            out.found = true;
            out.clear = (row.flags & I_CLEAR) != 0u;
            out.item = row.item;
            out.inst = c.instance_custom_data;
            out.prim = c.primitive_index;
            out.push = push;
            out.o2w = c.object_to_world;
        }
    }
    return out;
}

const SUBPIXEL: f32 = 256.0;
const NUDGE: f32 = 0.0078125;

fn as_seen(p: vec3<f32>) -> vec3<f32> {
    if !planted_on(PLANT_CAMERA_OFF) {
        return p;
    }
    let c = cos(0.034906585);
    let sn = -sin(0.034906585);
    let u = params.up.xyz;
    let rel = p - params.eye.xyz;
    return params.eye.xyz + rel * c + cross(u, rel) * sn + u * dot(u, rel) * (1.0 - c);
}

fn snapped(p: vec3<f32>) -> vec3<f32> {
    let c = params.view * vec4<f32>(as_seen(p), 1.0);
    let ndc = c.xy / c.w;
    let at = vec2<f32>((ndc.x * 0.5 + 0.5) * f32(params.size.x), (0.5 - ndc.y * 0.5) * f32(params.size.y));
    return vec3<f32>(round(at * SUBPIXEL) / SUBPIXEL, c.w);
}

fn top_left(a: vec2<f32>, b: vec2<f32>) -> bool {
    return (a.y == b.y && b.x > a.x) || b.y < a.y;
}

fn inside_edge(a: vec2<f32>, b: vec2<f32>) -> bool {
    let e = b.x * a.y - b.y * a.x;
    return e < 0.0 || (e == 0.0 && top_left(a, b));
}

fn corner_of(h: IdHit, k: u32) -> vec3<f32> {
    return h.o2w * vec4<f32>(v3(vertex_at(insts[h.inst], h.prim, k), 0u), 1.0);
}

fn raster_covers(h: IdHit, p: vec2<f32>) -> i32 {
    let sa = snapped(corner_of(h, 0u));
    let sb = snapped(corner_of(h, 1u));
    let sc = snapped(corner_of(h, 2u));
    if sa.z <= 0.0 || sb.z <= 0.0 || sc.z <= 0.0 {
        return -1;
    }
    let a = sa.xy - p;
    var b = sb.xy - p;
    var c = sc.xy - p;
    let area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if area == 0.0 {
        return 0;
    }
    if area < 0.0 {
        let t = b;
        b = c;
        c = t;
    }
    return select(0, 1, inside_edge(a, b) && inside_edge(b, c) && inside_edge(c, a));
}

fn plane_t(h: IdHit, ray: Ray) -> f32 {
    let a = corner_of(h, 0u);
    let n = cross(corner_of(h, 1u) - a, corner_of(h, 2u) - a);
    let dn = dot(n, ray.d);
    if dn == 0.0 {
        return 3.0e38;
    }
    return dot(n, a - ray.o) / dn;
}

fn raster_item(px: vec2<u32>, at: vec2<f32>) -> u32 {
    var nudges = array<vec2<f32>, 5>(
        vec2<f32>(0.0, 0.0),
        vec2<f32>(NUDGE, 0.0),
        vec2<f32>(-NUDGE, 0.0),
        vec2<f32>(0.0, NUDGE),
        vec2<f32>(0.0, -NUDGE),
    );
    let p = vec2<f32>(px) + at;
    let ray = camera_ray(px, at, vec2<f32>(0.5));
    var direct: IdHit;
    var best = 3.0e38;
    var item = 0u;
    var covered = false;
    var empty = false;
    for (var j = 0u; j < 5u; j++) {
        let r = camera_ray(px, at + nudges[j], vec2<f32>(0.5));
        let h = id_hit(r.o, r.d, I_CLEAR);
        if j == 0u {
            direct = h;
        }
        if !h.found {
            empty = true;
            continue;
        }
        let covers = raster_covers(h, p);
        if covers == 0 || (covers < 0 && j != 0u) {
            continue;
        }
        let t = plane_t(h, ray) * h.push;
        if t < best {
            best = t;
            item = h.item;
            covered = true;
        }
    }
    if covered || empty {
        return item;
    }
    return direct.item;
}

@compute @workgroup_size(8, 8)
fn ids_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    if id.x >= params.size.x || id.y >= params.size.y {
        return;
    }
    let n = max(params.size.z, 1u);
    path_slot = params.size.w + 1u;
    var item = 0u;
    for (var k = 0u; k < n; k++) {
        item = raster_item(id.xy, msaa_at(n, k));
        if item != 0u {
            break;
        }
    }
    let mid = camera_ray(id.xy, vec2<f32>(0.5), vec2<f32>(0.5));
    let seen = id_hit(mid.o, mid.d, 0u);
    if seen.found && seen.clear {
        item = seen.item;
    }
    ids_out[id.y * params.size.x + id.x] = item;
}

const WALK_STEPS: u32 = 256u;

struct Walk {
    p: vec3<f32>,
    n: vec3<f32>,
    weight: vec3<f32>,
};

fn walk_unit(seed: u32, k: u32) -> vec2<f32> {
    let h = mix32(seed, k);
    return to_unit(vec2<u32>(lowbias32(h), lowbias32(h ^ 0x9e3779b9u)));
}

fn single_scatter(a: vec3<f32>) -> vec3<f32> {
    let c = clamp(a, vec3<f32>(0.0), vec3<f32>(0.999));
    let r = vec3<f32>(4.09712) + 4.20863 * c - sqrt(vec3<f32>(9.59217) + 41.6808 * c + 17.7126 * c * c);
    return clamp(vec3<f32>(1.0) - r * r, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn sss_walk(inst: u32, p: vec3<f32>, n: vec3<f32>, d0: vec3<f32>, radius: vec3<f32>, color: vec3<f32>, seed: u32, depth: u32, sample: u32) -> Walk {
    let open = Walk(p, n, color);
    let sigma_t = vec3<f32>(1.0) / max(radius, vec3<f32>(1e-5));
    let albedo = single_scatter(color);
    var pos = p;
    var dir = d0;
    var w = vec3<f32>(1.0);
    for (var k = 0u; k < WALK_STEPS; k++) {
        let ua = walk_unit(seed, k * 2u);
        let ub = walk_unit(seed, k * 2u + 1u);
        let pick = w / (w.x + w.y + w.z);
        let c = select(select(2u, 1u, ua.x < pick.x + pick.y), 0u, ua.x < pick.x);
        let t = -log(max(1.0 - ua.y, 1e-12)) / sigma_t[c];
        let origin = select(pos, spawn(p, n, d0), k == 0u);
        let h = intersect(origin, dir, select(t, 1e30, k == 0u), depth + 1u, sample);
        if k == 0u && (!h.found || h.inst != inst) {
            return open;
        }
        if !h.found || t < h.t {
            let tr = exp(-sigma_t * t);
            let pdf = dot(sigma_t * tr, pick);
            w = w * albedo * sigma_t * tr / max(pdf, 1e-30);
            if all(w < vec3<f32>(1e-4)) {
                break;
            }
            pos = pos + dir * t;
            let z = 1.0 - 2.0 * ub.x;
            let r = sqrt(max(0.0, 1.0 - z * z));
            dir = vec3<f32>(r * cos(2.0 * PI * ub.y), r * sin(2.0 * PI * ub.y), z);
            continue;
        }
        let tr = exp(-sigma_t * h.t);
        let pdf = dot(tr, pick);
        w = w * tr / max(pdf, 1e-30);
        var ray: Ray;
        ray.o = origin;
        ray.d = dir;
        let g = geometry(h, ray);
        return Walk(g.p, select(-g.ng, g.ng, dot(g.ng, dir) >= 0.0), w);
    }
    return Walk(p, n, vec3<f32>(0.0));
}

fn white_diffuse() -> Bsdf {
    var b: Bsdf;
    b.base = vec3<f32>(1.0);
    b.layer = 1.0;
    b.w[L_DIFFUSE] = 1.0;
    return b;
}

fn spawn(p: vec3<f32>, ng: vec3<f32>, d: vec3<f32>) -> vec3<f32> {
    let side = select(-1.0, 1.0, dot(ng, d) >= 0.0);
    let scale = max(max(abs(p.x), abs(p.y)), max(abs(p.z), 1.0));
    return p + ng * side * 1e-4 * scale;
}

fn trace_path(px: vec2<u32>, pseed: u32, sample: u32, split_count: u32) -> PathOut {
    var out: PathOut;
    let jitter = group_pair(pseed, sample, 0u);
    let lens = group_pair(pseed, sample, 1u);
    let extra = group_pair(pseed, sample, 2u);
    path_slot = min(u32(extra.x * f32(params.size.w)), max(params.size.w, 1u) - 1u) + 1u;
    var ray = camera_ray(px, jitter, lens);
    var beta = vec3<f32>(1.0);
    var l = vec3<f32>(0.0);
    var prev_pdf = 0.0;
    var prev_delta = true;
    var prev_receivers = 0xffffffffu;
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
    loop {
        for (; depth <= bounces + 1u + DELTA_EXTRA; depth++) {
            let g0 = 3u + depth * 5u;
            let hit = intersect(ray.o, ray.d, 1e30, depth, sample);
            var t = select(1e30, hit.t, hit.found);
            var fog: FogHit;
            if fog_count() > 0u {
                fog = fog_collide(ray.o, ray.d, t, mix32(mix32(mix32(pseed, sample), depth), 0x766f6cu));
                if fog.found {
                    t = fog.t;
                }
            }
            if depth > 0u {
                for (var i = 0u; i < params.path.z; i++) {
                    let li = lights[i];
                    if !(planted_on(PLANT_RECEIVERS_NEE) || receives(li, prev_receivers)) {
                        continue;
                    }
                    let lh = light_hit(li, ray.o, ray.d);
                    if lh.pdf <= 0.0 || (fog.found && lh.t > fog.t) || occluded(ray.o, ray.d, lh.t * 0.9999, li.info.y, depth, sample) {
                        continue;
                    }
                    var mis = 1.0;
                    if !prev_delta {
                        mis = power_heuristic(prev_pdf, lh.pdf * li.pick.x);
                    }
                    l += beta * lh.l * mis;
                }
            }
            if any(sigma > vec3<f32>(0.0)) {
                beta = beta * exp(-sigma * min(t, 1e6));
            }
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
                let pframe = basis(ray.d);
                let ul = group_pair(pseed, sample, g0 + 2u);
                let uc = group_pair(pseed, sample, g0 + 3u);
                l += beta * next_event(ph, pframe, to_local(pframe, -ray.d), fog.p, -ray.d, 0xffffffffu, ul, uc.x, depth, sample);
                let ud = group_pair(pseed, sample, g0);
                let z = 1.0 - 2.0 * ud.x;
                let r = sqrt(max(0.0, 1.0 - z * z));
                prev_pdf = INV_4PI;
                prev_delta = false;
                scattered += 1u;
                prev_receivers = 0xffffffffu;
                if scattered >= params.path.y && channel > 2u {
                    let q = min(max(beta.x, max(beta.y, beta.z)) * eta_scale * 0.95, 1.0);
                    if !survives(scattered, q, uc.y) {
                        break;
                    }
                    if !planted_on(PLANT_ROULETTE) {
                        beta = beta / q;
                    }
                }
                ray.o = fog.p;
                ray.d = vec3<f32>(r * cos(2.0 * PI * ud.y), r * sin(2.0 * PI * ud.y), z);
                continue;
            }
            if !hit.found {
                if depth == 0u && has_sky() {
                    let seen = sky_radiance(ray.d);
                    l += seen;
                    out.hit = 1.0;
                    out.albedo = clamp(seen, vec3<f32>(0.0), vec3<f32>(1.0));
                    aux_done = true;
                } else if has_sky() {
                    var mis = 1.0;
                    if !prev_delta {
                        mis = power_heuristic(prev_pdf, sky_pdf(ray.d) * params.pick.x);
                    }
                    l += beta * sky_radiance(ray.d) * mis;
                }
                break;
            }
            if depth == 0u {
                out.hit = 1.0;
            }
            let row = insts[hit.inst];
            let m = mats[row.mat];
            let g = geometry(hit, ray);
            let wo_world = -ray.d;
            if any(m.emit.rgb > vec3<f32>(0.0)) {
                l += beta * m.emit.rgb;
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
            if scattered > 0u {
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
            if b.trans > 0.0 {
                let splits = (m.sheen.w > 0.0 && !planted_on(PLANT_ONE_IOR)) || m.atten.w > 0.0;
                if splits && channel > 2u {
                    channel = split_count % 3u;
                    var pick = vec3<f32>(0.0);
                    pick[channel] = 1.0;
                    beta = beta * pick;
                    before_split = l;
                    l = vec3<f32>(0.0);
                }
                let ior = channel_ior(b.eta, m.sheen.w, channel);
                b.eta = select(1.0 / ior, ior, entering);
            }
            b.hero = channel;
            var frame = basis(ns);
            if b.fiber && dot(g.tangent, g.tangent) > 0.0 {
                let tt = normalize(g.tangent - ns * dot(g.tangent, ns));
                frame = mat3x3<f32>(tt, cross(ns, tt), ns);
            }
            var wo = to_local(frame, wo_world);
            if !b.fiber {
                wo.z = max(wo.z, 1e-5);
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
                l += beta * next_event(b, frame, wo, p, ng, row.receivers, ul, uc.x, depth, sample);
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
                    var rd = frame * vec3<f32>(-wo.x, -wo.y, wo.z);
                    let rg = dot(rd, ng);
                    if rg <= 0.0 {
                        rd = normalize(rd - ng * (2.0 * rg));
                    }
                    held[pending] = Held(spawn(p, g.ng, rd), rd, beta * parts.reflected, sigma, eta_scale, depth + 1u, row.receivers, scattered, coupled, channel);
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
            if s.lobe == L_GLASS && s.wi.z < 0.0 {
                sigma = select(vec3<f32>(0.0), m.atten.rgb, entering);
                eta_scale = eta_scale * b.eta * b.eta;
            }
            var next_p = p;
            var next_n = g.ng;
            var next_d = wi_world;
            beta = beta * s.weight;
            prev_pdf = s.pdf;
            prev_delta = s.delta;
            if s.lobe == L_SSS {
                let seed = mix32(mix32(pseed, sample), depth);
                let walk = sss_walk(hit.inst, p, ng, wi_world, m.sss_r.xyz, b.sss_color, seed, depth, sample);
                if all(walk.weight <= vec3<f32>(0.0)) {
                    break;
                }
                next_p = walk.p;
                next_n = walk.n;
                beta = beta * walk.weight;
                let out_frame = basis(walk.n);
                let ul = walk_unit(seed, WALK_STEPS * 2u);
                let uc = walk_unit(seed, WALK_STEPS * 2u + 1u);
                l += beta * next_event(white_diffuse(), out_frame, vec3<f32>(0.0, 0.0, 1.0), walk.p, walk.n, row.receivers, ul, uc.x, depth, sample);
                let c = cosine_sample(walk_unit(seed, WALK_STEPS * 2u + 2u));
                next_d = out_frame * c;
                prev_pdf = c.z * INV_PI;
            }
            if !s.delta {
                scattered += 1u;
            }
            prev_receivers = row.receivers;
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
            ray.o = spawn(next_p, next_n, next_d);
            ray.d = next_d;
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
        beta = h.beta;
        sigma = h.sigma;
        eta_scale = h.eta_scale;
        depth = h.depth;
        prev_receivers = h.receivers;
        scattered = h.scattered;
        coupled = h.coupled;
        channel = h.channel;
        prev_pdf = 1.0;
        prev_delta = true;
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

fn next_event(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, p: vec3<f32>, ng: vec3<f32>, receivers: u32, u: vec2<f32>, uc: f32, depth: u32, sample: u32) -> vec3<f32> {
    let pick_sky = params.pick.x;
    var wi_world: vec3<f32>;
    var radiance: vec3<f32>;
    var pdf: f32;
    var dist: f32;
    var delta = false;
    var mask = CASTS_MASK;
    if uc < pick_sky {
        let s = sky_sample(u);
        if s.pdf <= 0.0 {
            return vec3<f32>(0.0);
        }
        wi_world = s.d;
        pdf = s.pdf * pick_sky;
        radiance = sky_radiance(s.d);
        dist = 1e30;
    } else {
        if params.path.z == 0u {
            return vec3<f32>(0.0);
        }
        let li = lights[pick_light(uc)];
        if !receives(li, receivers) {
            return vec3<f32>(0.0);
        }
        let s = light_sample(li, p, u);
        if s.pdf <= 0.0 {
            return vec3<f32>(0.0);
        }
        wi_world = s.wi;
        pdf = s.pdf * li.pick.x;
        radiance = s.l;
        dist = s.dist;
        delta = s.delta;
        mask = li.info.y;
    }
    let wi = to_local(frame, wi_world);
    let e = bsdf_eval(b, wo, wi);
    if (e.w <= 0.0 && !delta) || all(e.xyz <= vec3<f32>(0.0)) {
        return vec3<f32>(0.0);
    }
    let o = spawn(p, ng, wi_world);
    if occluded(o, wi_world, dist * 0.9999, mask, depth, sample) {
        return vec3<f32>(0.0);
    }
    var tr = 1.0;
    if fog_count() > 0u {
        tr = fog_transmittance(o, wi_world, min(dist, 1e30), mix32(mix32(bitcast<u32>(u.x), bitcast<u32>(u.y)), depth));
    }
    var mis = 1.0;
    if !delta {
        mis = power_heuristic(pdf, e.w);
    }
    return e.xyz * radiance * (mis * tr / pdf);
}

@compute @workgroup_size(8, 8)
fn path_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let w = params.size.x;
    let h = params.size.y;
    if id.x >= w || id.y >= h {
        return;
    }
    let pixel = id.y * w + id.x;
    let pseed = pixel_seed(params.seed.xy, params.seed.z, id.x, id.y);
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
    for (var k = 0u; k < batch.y; k++) {
        let r = trace_path(id.xy, pseed, batch.x + k, u32(counts.x + counts.y + counts.z));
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
