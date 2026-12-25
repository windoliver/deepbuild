enable wgpu_ray_query;

struct RayLight {
    pos: vec4<f32>,
    dir: vec4<f32>,
    right: vec4<f32>,
    up: vec4<f32>,
    info: vec4<u32>,
};

struct Rays {
    inv: mat4x4<f32>,
    eye: vec4<f32>,
    size: vec4<f32>,
    counts: vec4<u32>,
    planted: vec4<u32>,
    cut: array<vec4<f32>, 4>,
    cut_info: vec4<u32>,
    tree: vec4<u32>,
    lights: array<RayLight, 4>,
};

struct Node {
    lo: vec4<f32>,
    hi: vec4<f32>,
    kids: vec4<u32>,
};

struct Hit {
    flags: u32,
    op: u32,
    first_index: u32,
    first_vertex: u32,
    transmit: vec4<f32>,
    inv0: vec4<f32>,
    inv1: vec4<f32>,
    inv2: vec4<f32>,
    info: vec4<u32>,
};

const COLORED: u32 = 1u;
const CUT: u32 = 2u;
const DISCARDS: u32 = 4u;
const TWO_SIDED: u32 = 16u;

const SUN: u32 = 0u;
const RECT: u32 = 3u;
const DISK: u32 = 4u;

const AO_MASK: u32 = 0x80u;
const FLOATS: u32 = 15u;
const LEAF: u32 = 0xffffffffu;
const TREE_STREAM: u32 = 5u;
const STACK: u32 = 16u;
const MOST_SPLITS: u32 = 128u;
const LEAST_FACING: f32 = 0.1;
const LARGEST_BELOW_ONE: f32 = 0.99999994;

@group(0) @binding(0) var depth_t: texture_depth_2d;
@group(0) @binding(1) var normal_t: texture_2d<f32>;
@group(0) @binding(2) var<uniform> rays: Rays;
@group(0) @binding(3) var scene_as: acceleration_structure;
@group(0) @binding(4) var<storage, read> hits: array<Hit>;
@group(0) @binding(5) var<storage, read> verts: array<f32>;
@group(0) @binding(6) var<storage, read> tris: array<u32>;
@group(0) @binding(7) var<storage, read> records: array<vec4<f32>>;
@group(0) @binding(8) var<storage, read> nodes: array<Node>;

struct Out {
    @location(0) ao: vec4<f32>,
    @location(1) shadows: vec4<f32>,
};

struct Tinted {
    @location(0) ao: vec4<f32>,
    @location(1) shadows: vec4<f32>,
    @location(2) tints: vec4<u32>,
};

struct Seen {
    ao: f32,
    shadows: vec4<f32>,
    tints: vec4<u32>,
};

const APPLIED_TWICE: u32 = 1u;
const HELD_AS_OPAQUE: u32 = 2u;
const FIRST_COLOR_ONLY: u32 = 3u;

@vertex
fn rays_vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((vi << 1u) & 2u), f32(vi & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

fn world_at(p: vec2<i32>, d: f32) -> vec3<f32> {
    let ndc = vec2<f32>(
        (f32(p.x) + 0.5) / rays.size.x * 2.0 - 1.0,
        1.0 - (f32(p.y) + 0.5) / rays.size.y * 2.0,
    );
    let w = rays.inv * vec4<f32>(ndc, d, 1.0);
    return w.xyz / w.w;
}

fn hilbert(p: vec2<u32>) -> u32 {
    let n = 64u;
    var x = p.x % n;
    var y = p.y % n;
    var d = 0u;
    var s = n / 2u;
    loop {
        if s == 0u {
            break;
        }
        let rx = select(0u, 1u, (x & s) > 0u);
        let ry = select(0u, 1u, (y & s) > 0u);
        d += s * s * ((3u * rx) ^ ry);
        if ry == 0u {
            if rx == 1u {
                x = n - 1u - x;
                y = n - 1u - y;
            }
            let t = x;
            x = y;
            y = t;
        }
        s = s / 2u;
    }
    return d;
}

const RAY_STEP: vec2<u32> = vec2<u32>(1310061691u, 3483341428u);
const PICK_STEP: u32 = 2700274806u;
const PICK_SHIFT: u32 = 1013904242u;
const PIXEL_SHIFT: vec2<u32> = vec2<u32>(1779033704u, 3144134278u);
const STREAM_SHIFT: vec2<u32> = vec2<u32>(2654435769u, 1013904223u);
const FRAME_SHIFT: vec2<u32> = vec2<u32>(2246822519u, 3266489917u);

fn pattern(h: u32, k: u32, stream: u32) -> vec2<f32> {
    let u = k * RAY_STEP + h * PIXEL_SHIFT + stream * STREAM_SHIFT + rays.tree.z * FRAME_SHIFT + vec2<u32>(0x80000000u);
    return vec2<f32>(u >> vec2<u32>(8u)) / 16777216.0;
}

fn basis(n: vec3<f32>) -> mat3x3<f32> {
    let a = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(n.y) > 0.9);
    let t = normalize(cross(a, n));
    let b = cross(n, t);
    return mat3x3<f32>(t, b, n);
}

fn disk(u: vec2<f32>) -> vec2<f32> {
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

fn cut_hides(p: vec3<f32>) -> bool {
    let count = rays.cut_info.x;
    if count == 0u {
        return false;
    }
    var any = false;
    var all = true;
    for (var k = 0u; k < count; k++) {
        let past = dot(rays.cut[k].xyz, p) > rays.cut[k].w;
        any = any || past;
        all = all && past;
    }
    return select(any, all, rays.cut_info.y == 1u);
}

fn vertex_at(row: Hit, prim: u32, corner: u32) -> u32 {
    return row.first_vertex + tris[row.first_index + prim * 3u + corner];
}

fn uv_at(v: u32) -> vec2<f32> {
    return vec2<f32>(verts[v * FLOATS + 7u], verts[v * FLOATS + 8u]);
}

fn normal_at(v: u32) -> vec3<f32> {
    return vec3<f32>(verts[v * FLOATS + 3u], verts[v * FLOATS + 4u], verts[v * FLOATS + 5u]);
}

struct Surface {
    uv: vec2<f32>,
    object_n: vec3<f32>,
};

fn surface_at(row: Hit, prim: u32, bary: vec2<f32>) -> Surface {
    let a = vertex_at(row, prim, 0u);
    let b = vertex_at(row, prim, 1u);
    let c = vertex_at(row, prim, 2u);
    let w = vec3<f32>(1.0 - bary.x - bary.y, bary.x, bary.y);
    let uv = uv_at(a) * w.x + uv_at(b) * w.y + uv_at(c) * w.z;
    let n = normal_at(a) * w.x + normal_at(b) * w.y + normal_at(c) * w.z;
    return Surface(uv, normalize(n));
}

struct Carried {
    blocked: bool,
    transmit: vec3<f32>,
};

fn trace(origin: vec3<f32>, dir: vec3<f32>, t_max: f32, mask: u32) -> Carried {
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(0u, mask, 0.0, t_max, origin, dir));
    var carried = vec3<f32>(1.0);
    var opaque = false;
    let whole = rays.cut_info.z != 0u && mask != AO_MASK;
    while rayQueryProceed(&rq) {
        let c = rayQueryGetCandidateIntersection(&rq);
        let row = hits[c.instance_custom_data];
        let at = origin + dir * c.t;
        if (row.flags & CUT) != 0u && !whole && cut_hides(at) {
            continue;
        }
        if (row.flags & DISCARDS) != 0u && rays.planted.x == 0u {
            if discarded(row, surface_at(row, c.primitive_index, c.barycentrics), at, -dir) {
                continue;
            }
        }
        if (row.flags & COLORED) != 0u && rays.planted.y != HELD_AS_OPAQUE {
            if c.front_face && (row.flags & TWO_SIDED) == 0u {
                continue;
            }
            if rays.planted.y == FIRST_COLOR_ONLY && any(carried != vec3<f32>(1.0)) {
                continue;
            }
            carried = carried * row.transmit.rgb;
            if rays.planted.y == APPLIED_TWICE {
                carried = carried * row.transmit.rgb;
            }
            continue;
        }
        opaque = true;
        rayQueryConfirmIntersection(&rq);
        rayQueryTerminate(&rq);
    }
    return Carried(opaque, carried);
}

fn luma(c: vec3<f32>) -> f32 {
    return dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
}

fn packed_tint(tint: vec3<f32>) -> u32 {
    let k = vec3<u32>(round((1.0 - sqrt(clamp(tint, vec3<f32>(0.0), vec3<f32>(1.0)))) * 1023.0));
    return k.r | (k.g << 10u) | (k.b << 20u);
}

fn light_seen(li: RayLight, origin: vec3<f32>, n: vec3<f32>, h: u32, slot: u32) -> vec4<f32> {
    let count = rays.counts.y;
    let shape = li.info.x;
    var seen = 0.0;
    var total = 0.0;
    var tinted = vec3<f32>(0.0);
    for (var i = 0u; i < count; i++) {
        let k = rays.counts.x * count + i;
        let u = select(select(pattern(h, k, slot + 1u), pattern(0u, k, 0u), shape == SUN), vec2<f32>(0.5), rays.planted.z != 0u);
        var toward: vec3<f32>;
        var far = 1e9;
        var w = 1.0;
        if shape == SUN {
            let d = disk(u) * li.dir.w * select(1.0, 0.0, rays.planted.z != 0u);
            toward = normalize(basis(li.dir.xyz) * vec3<f32>(d, 1.0));
        } else {
            var q: vec3<f32>;
            if shape == RECT {
                q = li.pos.xyz + li.right.xyz * (2.0 * u.x - 1.0) + li.up.xyz * (2.0 * u.y - 1.0);
            } else if shape == DISK {
                let d = disk(u) * select(1.0, 0.0, rays.planted.z != 0u);
                q = li.pos.xyz + li.right.xyz * d.x + li.up.xyz * d.y;
            } else {
                let d = disk(u) * li.pos.w * select(1.0, 0.0, rays.planted.z != 0u);
                q = li.pos.xyz + basis(normalize(li.pos.xyz - origin)) * vec3<f32>(d, 0.0);
            }
            let to = q - origin;
            let dist = length(to);
            toward = to / max(dist, 1e-6);
            far = dist;
            if shape == RECT || shape == DISK {
                w = max(dot(li.dir.xyz, -toward), 0.0);
            }
            w = w / max(dist * dist, 1e-8);
        }
        w = w * max(dot(n, toward), 0.0);
        if w <= 0.0 {
            continue;
        }
        total += w;
        let r = trace(origin, toward, far, li.info.y);
        if !r.blocked {
            seen += w;
            tinted += w * r.transmit;
        }
    }
    if seen <= 0.0 {
        return vec4<f32>(1.0, 1.0, 1.0, select(1.0, 0.0, total > 0.0));
    }
    return vec4<f32>(tinted / seen, seen / total);
}

fn ambient_seen(origin: vec3<f32>, n: vec3<f32>, h: u32) -> f32 {
    let count = rays.counts.z;
    let tbn = basis(n);
    var open = 0.0;
    for (var i = 0u; i < count; i++) {
        let u = pattern(h, rays.counts.x * count + i, 0u);
        let cos_t = sqrt(1.0 - u.y);
        let sin_t = sqrt(u.y);
        let phi = 6.2831853 * u.x;
        let dir = tbn * vec3<f32>(sin_t * cos(phi), sin_t * sin(phi), cos_t);
        let r = trace(origin, dir, select(rays.size.z, 1e9, rays.planted.w != 0u), AO_MASK);
        if !r.blocked {
            open += luma(r.transmit);
        }
    }
    return clamp(1.0 - rays.size.w * (1.0 - open / f32(max(count, 1u))), 0.0, 1.0);
}

fn row_of(row: u32, k: u32) -> vec4<f32> {
    return records[row * 7u + k];
}

fn light_weight(row: u32, p: vec3<f32>, n: vec3<f32>) -> f32 {
    let pos = row_of(row, 0u);
    let dir = row_of(row, 1u);
    let d = pos.xyz - p;
    let d2 = dot(d, d);
    let power = luma(row_of(row, 2u).rgb) * facing(n, d, d2);
    if pos.w > 2.5 {
        if dot(p - pos.xyz, dir.xyz) <= 0.0 {
            return 0.0;
        }
        return power / max(d2, length(row_of(row, 4u).xyz) * length(row_of(row, 5u).xyz));
    }
    if d2 >= dir.w * dir.w {
        return 0.0;
    }
    let q = d2 / (dir.w * dir.w);
    let fade = 1.0 - q * q;
    var w = power * fade * fade / max(d2, row_of(row, 2u).w * row_of(row, 2u).w);
    if pos.w > 1.5 {
        let cone = row_of(row, 3u);
        let c = dot(-d * inverseSqrt(max(d2, 1e-12)), dir.xyz);
        if c < cone.x {
            return 0.0;
        }
        let t = clamp((c - cone.x) / max(cone.y - cone.x, 1e-4), 0.0, 1.0);
        w = w * max(t * t, 1e-4);
    }
    return w;
}

fn reaches(nd: Node, p: vec3<f32>) -> bool {
    let out = p - clamp(p, nd.lo.xyz, nd.hi.xyz);
    return dot(out, out) < nd.lo.w * nd.lo.w;
}

fn acts_as_one(nd: Node, p: vec3<f32>) -> bool {
    let away = length(0.5 * (nd.lo.xyz + nd.hi.xyz) - p);
    let half = 0.5 * length(nd.hi.xyz - nd.lo.xyz);
    return away > 2.0 * half && away + half < 0.5 * nd.lo.w;
}

fn facing(n: vec3<f32>, d: vec3<f32>, d2: f32) -> f32 {
    return max(dot(n, d) * inverseSqrt(max(d2, 1e-12)), LEAST_FACING);
}

fn cluster_weight(nd: Node, p: vec3<f32>, n: vec3<f32>) -> f32 {
    if !reaches(nd, p) {
        return 0.0;
    }
    let mid = 0.5 * (nd.lo.xyz + nd.hi.xyz) - p;
    let half = 0.5 * (nd.hi.xyz - nd.lo.xyz);
    let d2 = dot(mid, mid);
    return nd.hi.w * facing(n, mid, d2) / max(d2, max(dot(half, half), 1e-4));
}

fn node_weight(nd: Node, p: vec3<f32>, n: vec3<f32>) -> f32 {
    if nd.kids.x == LEAF {
        return light_weight(nd.kids.z, p, n);
    }
    return cluster_weight(nd, p, n);
}

fn picked(p: vec3<f32>, n: vec3<f32>, first: f32) -> vec2<f32> {
    let rows = rays.tree.y;
    if (rays.tree.w & 1u) != 0u {
        return vec2<f32>(f32(min(u32(first * f32(rows)), rows - 1u)), 1.0 / f32(rows));
    }
    var stack: array<u32, STACK>;
    var top = 1u;
    var splits = MOST_SPLITS;
    var node = LEAF;
    var weight = 0.0;
    var total = 0.0;
    var u = first;
    while top > 0u {
        top -= 1u;
        let at = stack[top];
        let nd = nodes[at];
        if nd.kids.x != LEAF && splits > 0u && top + 2u <= STACK && reaches(nd, p) && !acts_as_one(nd, p) {
            splits -= 1u;
            stack[top] = nd.kids.y;
            stack[top + 1u] = nd.kids.x;
            top += 2u;
            continue;
        }
        let w = node_weight(nd, p, n);
        if !(w > 0.0) {
            continue;
        }
        total += w;
        let share = w / total;
        if u < share {
            node = at;
            weight = w;
            u = u / share;
        } else {
            u = (u - share) / (1.0 - share);
        }
        u = min(u, LARGEST_BELOW_ONE);
    }
    if node == LEAF {
        return vec2<f32>(-1.0, 0.0);
    }
    return descended(node, weight / total, p, n, u);
}

fn descended(root: u32, share: f32, p: vec3<f32>, n: vec3<f32>, first: f32) -> vec2<f32> {
    var nd = nodes[root];
    var pdf = share;
    var u = first;
    while nd.kids.x != LEAF {
        let left = nodes[nd.kids.x];
        let right = nodes[nd.kids.y];
        let wl = node_weight(left, p, n);
        let wr = node_weight(right, p, n);
        if !(wl + wr > 0.0) {
            return vec2<f32>(-1.0, 0.0);
        }
        let pl = wl / (wl + wr);
        if u < pl {
            nd = left;
            pdf *= pl;
            u = u / pl;
        } else {
            nd = right;
            pdf *= 1.0 - pl;
            u = (u - pl) / (1.0 - pl);
        }
        u = min(u, LARGEST_BELOW_ONE);
    }
    return vec2<f32>(f32(nd.kids.z), pdf);
}

fn tree_seen(row: u32, origin: vec3<f32>, n: vec3<f32>, h: u32) -> vec4<f32> {
    let mask = u32(row_of(row, 6u).y);
    if mask == 0u {
        return vec4<f32>(1.0);
    }
    let pos = row_of(row, 0u);
    let right = row_of(row, 4u);
    var li = RayLight(vec4<f32>(pos.xyz, row_of(row, 2u).w), vec4<f32>(0.0), vec4<f32>(0.0), vec4<f32>(0.0), vec4<u32>(1u, mask, 0u, 0u));
    if pos.w > 2.5 {
        let shape = select(RECT, DISK, abs(right.w - 1.0) < 0.5);
        li = RayLight(vec4<f32>(pos.xyz, 0.0), row_of(row, 1u), right, row_of(row, 5u), vec4<u32>(shape, mask, 0u, 0u));
    }
    return light_seen(li, origin, n, h, TREE_STREAM - 1u);
}

fn seen_at(px: vec2<i32>) -> Seen {
    let d = textureLoad(depth_t, px, 0);
    if d <= 0.0 {
        return Seen(1.0, vec4<f32>(1.0, 1.0, -1.0, -1.0), vec4<u32>(0u));
    }
    let p = world_at(px, d);
    let to_eye = select(normalize(rays.eye.xyz), normalize(rays.eye.xyz - p), rays.eye.w > 0.5);
    var n = normalize(textureLoad(normal_t, px, 0).xyz);
    n = select(n, -n, dot(n, to_eye) < 0.0);
    let lift = 1e-4 + 2e-4 * length(rays.eye.xyz - p) * rays.eye.w;
    let origin = p + n * lift;
    let h = hilbert(vec2<u32>(px));
    var ao = 1.0;
    if rays.counts.z > 0u {
        ao = ambient_seen(origin, n, h);
    }
    var shadows = vec4<f32>(1.0);
    var tints = vec4<u32>(0u);
    for (var s = 0u; s < rays.counts.w; s++) {
        let seen = light_seen(rays.lights[s], origin, n, h, s);
        shadows[s] = seen.w;
        tints[s] = packed_tint(seen.rgb);
    }
    if rays.tree.y > 0u {
        let pick = rays.counts.x * PICK_STEP + h * PICK_SHIFT + rays.tree.z * FRAME_SHIFT.x + 0x80000000u;
        let chosen = picked(p, n, f32(pick >> 8u) / 16777216.0);
        shadows.z = -1.0;
        shadows.w = 0.0;
        if chosen.x >= 0.0 {
            let seen = tree_seen(u32(chosen.x), origin, n, h);
            shadows.z = chosen.x + 0.5 * clamp(seen.w, 0.0, 1.0);
            shadows.w = 1.0 / chosen.y;
            tints.w = packed_tint(seen.rgb);
        }
    }
    return Seen(ao, shadows, tints);
}

@fragment
fn rays_fs(@builtin(position) pos: vec4<f32>) -> Out {
    let seen = seen_at(vec2<i32>(pos.xy));
    return Out(vec4<f32>(seen.ao, 1.0, 0.0, 1.0), seen.shadows);
}

@fragment
fn rays_tinted_fs(@builtin(position) pos: vec4<f32>) -> Tinted {
    let seen = seen_at(vec2<i32>(pos.xy));
    return Tinted(vec4<f32>(seen.ao, 1.0, 0.0, 1.0), seen.shadows, seen.tints);
}
