struct Traced {
    counts: vec4<u32>,
    params: vec4<f32>,
    planted: vec4<u32>,
    screen: vec4<u32>,
};

struct LightOut {
    reflect: vec4<f32>,
    indirect: vec4<f32>,
};

struct Closest {
    hit: bool,
    row: u32,
    prim: u32,
    bary: vec2<f32>,
    front: bool,
    carried: vec3<f32>,
    t: f32,
};

const TRACES_REFLECTIONS: u32 = 1u;
const TRACES_GI: u32 = 2u;
const SECOND_BOUNCE: u32 = 4u;
const LEVEL_SHARE: f32 = 1e-6;

@group(2) @binding(20) var<uniform> traced: Traced;
@group(2) @binding(21) var<storage, read> materials: array<Element>;

var<private> hit_h: u32 = 0u;

fn planted_on(bit: u32) -> bool {
    return false;
}

fn first_viewer() -> Viewer {
    return Viewer(frame.eye.xyz, frame.right.xyz, frame.up.xyz, -cross(frame.right.xyz, frame.up.xyz));
}

fn at_pixel(to_eye: vec3<f32>) -> Arrived {
    var a = Arrived(traced.params.y, 0.0, viewer_kept(first_viewer()));
    if rays.eye.w > 0.5 {
        a.width = 0.0;
        a.spread = traced.params.y * dot(to_eye, cross(frame.right.xyz, frame.up.xyz));
    }
    return a;
}

fn from_probe(centre: vec3<f32>, d: vec3<f32>) -> Arrived {
    let tbn = basis(d);
    return Arrived(0.0, 1.0, viewer_kept(Viewer(centre, tbn[0], tbn[1], d)));
}

fn hit_mesh(index: u32, prim: u32, bary: vec2<f32>) -> MeshOut {
    let row = hits[index];
    let w = vec3<f32>(1.0 - bary.x - bary.y, bary.x, bary.y);
    var p = vec3<f32>(0.0);
    var n = vec3<f32>(0.0);
    var uv = vec4<f32>(0.0);
    var tangent = vec4<f32>(0.0);
    for (var c = 0u; c < 3u; c++) {
        let v = vertex_at(row, prim, c) * FLOATS;
        p += w[c] * vec3<f32>(verts[v], verts[v + 1u], verts[v + 2u]);
        n += w[c] * vec3<f32>(verts[v + 3u], verts[v + 4u], verts[v + 5u]);
        uv += w[c] * vec4<f32>(verts[v + 7u], verts[v + 8u], verts[v + 9u], verts[v + 10u]);
        tangent += w[c] * vec4<f32>(verts[v + 11u], verts[v + 12u], verts[v + 13u], verts[v + 14u]);
    }
    let tint = verts[vertex_at(row, prim, 0u) * FLOATS + 6u];
    return mesh_out(p, vec4<f32>(n, tint), materials[index], uv, tangent);
}

fn passed_by(c: RayIntersection, origin: vec3<f32>, dir: vec3<f32>, arrived: Arrived) -> bool {
    let row = hits[c.instance_custom_data];
    let at = origin + dir * c.t;
    return ((row.flags & RAY_CUT) != 0u && ray_cut_hides(at)) || hit_hidden(row, c, at, dir, arrived);
}

fn rank_of(index: u32) -> u32 {
    let tie = materials[index].tie;
    return tie & select(0xfffffu, 0x3fffu, tie >= IN_BLEND);
}

fn faced(index: u32, prim: u32, dir: vec3<f32>) -> f32 {
    let row = hits[index];
    let e = materials[index];
    let place = transpose(mat3x3<f32>(e.r0.xyz, e.r1.xyz, e.r2.xyz));
    var p = array<vec3<f32>, 3>();
    for (var c = 0u; c < 3u; c++) {
        let v = vertex_at(row, prim, c) * FLOATS;
        p[c] = vec3<f32>(verts[v], verts[v + 1u], verts[v + 2u]);
    }
    let n = cross(place * (p[1] - p[0]), place * (p[2] - p[0]));
    return abs(dot(n, dir)) / max(length(n), 1e-30);
}

fn foremost(near: Closest, origin: vec3<f32>, dir: vec3<f32>, arrived: Arrived) -> Closest {
    let facing = faced(near.row, near.prim, dir);
    let level = LEVEL_SHARE * (near.t + length(origin)) / max(facing, 1.0 / 64.0);
    var first = near;
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(0u, AO_MASK, max(near.t - level, 0.0), near.t + level, origin, dir));
    while rayQueryProceed(&rq) {
        let c = rayQueryGetCandidateIntersection(&rq);
        let index = c.instance_custom_data;
        if rank_of(index) < rank_of(first.row) && (hits[index].flags & RAY_COLORED) == 0u && !passed_by(c, origin, dir, arrived) {
            first = Closest(true, index, c.primitive_index, c.barycentrics, c.front_face, near.carried, c.t);
        }
    }
    return first;
}

fn closest(origin: vec3<f32>, dir: vec3<f32>, arrived: Arrived) -> Closest {
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(0u, AO_MASK, 0.0, 1e9, origin, dir));
    var tinted = false;
    while rayQueryProceed(&rq) {
        let c = rayQueryGetCandidateIntersection(&rq);
        if passed_by(c, origin, dir, arrived) {
            continue;
        }
        if (hits[c.instance_custom_data].flags & RAY_COLORED) != 0u {
            tinted = true;
            continue;
        }
        rayQueryConfirmIntersection(&rq);
    }
    let h = rayQueryGetCommittedIntersection(&rq);
    let hit = h.kind != RAY_QUERY_INTERSECTION_NONE;
    var carried = vec3<f32>(1.0);
    if tinted {
        carried = trace(origin, dir, select(1e9, h.t, hit), 0x80u).transmit;
    }
    let near = Closest(hit, h.instance_custom_data, h.primitive_index, h.barycentrics, h.front_face, carried, h.t);
    if !hit || rank_of(near.row) == 0u {
        return near;
    }
    return foremost(near, origin, dir, arrived);
}

fn painted_light(in: MeshOut, n: vec3<f32>) -> vec3<f32> {
    let albedo = select(paint(in.mask.w), in.tangent.rgb, tinted_by_vertex(in));
    let facing = max(dot(n, frame.light.xyz), 0.0);
    var ambient = vec3<f32>(select(0.45, 0.25, frame.light.w > 0.0));
    var direct = select(0.55 * facing, 0.75 * frame.light.w * facing, frame.light.w > 0.0);
    if frame.sky_top.w > 0.0 {
        ambient = mix(frame.sky_low.rgb, frame.sky_top.rgb, n.y * 0.5 + 0.5);
        direct = select(0.0, frame.light.w * facing, frame.light.w > 0.0);
    }
    if lights.count.w > 0u && (in.flags & NO_RECEIVE) == 0u {
        direct = direct * lit_share(in.world, n, false, vec2<f32>(0.0));
    }
    return albedo * (ambient + vec3<f32>(direct)) + in.emission.rgb;
}

fn hit_light(c: Closest, toward: vec3<f32>, second: bool, arrived: Arrived) -> vec3<f32> {
    var in = hit_mesh(c.row, c.prim, c.bary);
    var n = normalize(in.normal);
    n = select(n, -n, dot(n, toward) < 0.0);
    in.normal = n;
    at_hit = true;
    hit_eye = toward;
    hit_at = in.world;
    hit_n = n;
    hit_grid = second;
    hit_width = footprint(arrived, c.t);
    op_lobes_on = false;
    op_slabs_on = false;
    if (in.flags & MATERIAL) == 0u {
        return painted_light(in, n);
    }
    let k = lobe_index(in);
    if traced.planted.x != 0u && k != 0u {
        op_lobes = lobe_table[k - 1u].v;
        op_lobes[4].w = 0.0;
        op_lobes_on = true;
    }
    let m = hit_drawn(&in, n, c, arrived);
    n = m.n;
    let s = with_lobes(in, n, m.s);
    if (in.flags & UNLIT) != 0u {
        return s.base + m.emission;
    }
    let d = direct(in, n, s, m.spread, false);
    var ambient: vec3<f32>;
    var occ = m.occlusion;
    if HAS_AMBIENT {
        ambient = answer_ambient(in, n, s, occ) + grid_light(in, n, s);
        occ = 1.0;
    } else {
        ambient = ambient_light(in, n, s);
    }
    return less_coat(d.color + ambient * occ + m.emission, in, n, s, m.emission);
}

fn missed(dir: vec3<f32>) -> vec3<f32> {
    if env.k.x > 0.0 {
        return env_radiance(dir, 0.0) * env.k.z;
    }
    return sky_at(dir);
}

fn lit_along(leg: Leg, second: bool) -> vec3<f32> {
    let lit = hit_light(leg.seen, -leg.dir, second, leg.arrived);
    at_hit = false;
    op_lobes_on = false;
    op_slabs_on = false;
    return leg.seen.carried * lit;
}

fn radiance(origin: vec3<f32>, dir: vec3<f32>, second: bool, arrived: Arrived) -> vec3<f32> {
    let c = closest(origin, dir, arrived);
    if !c.hit {
        return c.carried * missed(dir);
    }
    return lit_along(Leg(c, dir, arrived), second);
}

fn visible_normal(ve: vec3<f32>, a: f32, u: vec2<f32>) -> vec3<f32> {
    let vh = normalize(vec3<f32>(a * ve.x, a * ve.y, ve.z));
    let len2 = vh.x * vh.x + vh.y * vh.y;
    let t1 = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(-vh.y, vh.x, 0.0) / sqrt(max(len2, 1e-20)), len2 > 0.0);
    let t2 = cross(vh, t1);
    let r = sqrt(u.x);
    let phi = 6.2831853 * u.y;
    let p1 = r * cos(phi);
    let s = 0.5 * (1.0 + vh.z);
    let p2 = (1.0 - s) * sqrt(max(1.0 - p1 * p1, 0.0)) + s * r * sin(phi);
    let nh = p1 * t1 + p2 * t2 + sqrt(max(0.0, 1.0 - p1 * p1 - p2 * p2)) * vh;
    return normalize(vec3<f32>(a * nh.x, a * nh.y, max(nh.z, 1e-6)));
}

const MIRROR_STREAM: u32 = 9u;
const MIRROR_AGAIN: u32 = 15u;
const MIRROR_TRIES: u32 = 8u;

fn mirrored_along(n: vec3<f32>, v: vec3<f32>, rough: f32, k: u32) -> vec3<f32> {
    let tbn = basis(n);
    let a = clamp(rough, 0.045, 1.0) * clamp(rough, 0.045, 1.0);
    let ve = transpose(tbn) * v;
    var l = reflect(-v, tbn * visible_normal(ve, a, ray_pattern(hit_h, k, MIRROR_STREAM)));
    for (var t = 0u; t < MIRROR_TRIES && dot(n, l) <= 0.0; t++) {
        l = reflect(-v, tbn * visible_normal(ve, a, ray_pattern(hit_h, k, MIRROR_AGAIN + t)));
    }
    return select(l, reflect(l, n), dot(n, l) < 0.0);
}

struct Leg {
    seen: Closest,
    dir: vec3<f32>,
    arrived: Arrived,
};

const LEG_STEP: u32 = 7919u;

fn seen_side(normal: vec3<f32>, dir: vec3<f32>) -> vec3<f32> {
    let n = normalize(normal);
    return select(n, -n, dot(n, dir) > 0.0);
}

fn cosine_dir(u: vec2<f32>) -> vec3<f32> {
    let sin_t = sqrt(u.y);
    let phi = 6.2831853 * u.x;
    return vec3<f32>(sin_t * cos(phi), sin_t * sin(phi), sqrt(1.0 - u.y));
}

fn light_along(origin: vec3<f32>, dir: vec3<f32>, index: u32, first: Arrived, bounces: u32, through_grid: bool) -> vec3<f32> {
    var legs: array<Leg, 2>;
    var from_at = origin;
    var along = dir;
    var came = first;
    var n = 0u;
    var h = hit_h;
    var k = index;
    var light = vec3<f32>(0.0);
    var met = MET_SURFACE;
    loop {
        let leg = Leg(closest(from_at, along, came), along, came);
        if !leg.seen.hit {
            light = leg.seen.carried * missed(along);
            met = MET_SKY;
            break;
        }
        if n == max(bounces, 1u) {
            break;
        }
        legs[n] = leg;
        n += 1u;
        if bounces == 0u {
            met = MET_NOTHING;
            break;
        }
        let at = hit_mesh(leg.seen.row, leg.seen.prim, leg.seen.bary);
        let on = seen_side(at.normal, along);
        if through_grid {
            let grid = probe_grid_irradiance(at.world, on);
            if any(grid > vec3<f32>(0.0)) {
                light = grid / 3.14159265;
                break;
            }
        }
        h *= LEG_STEP;
        k *= LEG_STEP;
        let next = basis(on) * cosine_dir(ray_pattern(h, k, 13u + n));
        came = bounced(came, at.world, along, next, false, footprint(came, leg.seen.t), 1.0);
        from_at = at.world + on * (1e-4 + 2e-4 * length(rays.eye.xyz - at.world) * rays.eye.w);
        along = next;
    }
    while n > 0u {
        n -= 1u;
        hit_gi = vec4<f32>(light, met);
        light = lit_along(legs[n], bounces == 0u);
        met = MET_SURFACE;
    }
    hit_gi = vec4<f32>(0.0);
    return light;
}

struct Place {
    seen: bool,
    d: f32,
    p: vec3<f32>,
    n: vec3<f32>,
    rough: f32,
    to_eye: vec3<f32>,
    origin: vec3<f32>,
};

fn place_at(px: vec2<i32>) -> Place {
    let d = textureLoad(depth_t, px, 0);
    let texel = textureLoad(normal_t, px, 0);
    let p = stood(px, d, texel.xyz);
    let to_eye = select(normalize(rays.eye.xyz), normalize(rays.eye.xyz - p), rays.eye.w > 0.5);
    var n = normalize(texel.xyz);
    n = select(n, -n, dot(n, to_eye) < 0.0);
    return Place(d > 0.0, d, p, n, texel.w, to_eye, leaving(p, n));
}

fn bounces() -> u32 {
    let gathers = (traced.counts.z & TRACES_GI) != 0u;
    return select(0u, select(1u, 2u, (traced.counts.z & SECOND_BOUNCE) != 0u), gathers);
}

fn ray_light_at(px: vec2<i32>) -> LightOut {
    let at = place_at(px);
    var out = LightOut(vec4<f32>(0.0), vec4<f32>(0.0));
    if !at.seen {
        return out;
    }
    hit_h = hilbert(vec2<u32>(px));
    hit_starts(vec2<f32>(px) + 0.5);
    let arrived = at_pixel(at.to_eye);
    let foot = footprint(arrived, length(rays.eye.xyz - at.p));
    let mirrored = select(0u, traced.counts.x, (traced.counts.z & TRACES_REFLECTIONS) != 0u && at.rough <= traced.params.x);
    let most = bounces();
    if most > 0u && traced.screen.x != 0u {
        out.indirect = probed_light(px, at);
    }
    let gathered = select(0u, traced.counts.y, most > 0u && out.indirect.w < 0.5);
    for (var i = 0u; i < mirrored + gathered; i++) {
        let mirrors = i < mirrored;
        let count = select(traced.counts.y, traced.counts.x, mirrors);
        let k = (rays.counts.x + traced.counts.w) * count + select(i - mirrored, i, mirrors);
        var dir = basis(at.n) * cosine_dir(ray_pattern(hit_h, k, 13u));
        if mirrors {
            dir = mirrored_along(at.n, at.to_eye, at.rough, k);
        }
        let first = bounced(arrived, at.origin, -at.to_eye, dir, false, foot, select(1.0, at.rough * at.rough, mirrors));
        let light = vec4<f32>(light_along(at.origin, dir, k, first, most, mirrors || most == 2u), 1.0);
        if mirrors {
            out.reflect += light;
        } else {
            out.indirect += light;
        }
    }
    if out.reflect.w > 0.0 {
        out.reflect /= out.reflect.w;
    }
    if most > 0u {
        out.indirect = vec4<f32>(out.indirect.rgb / max(out.indirect.w, 1.0), 1.0 + at.d);
    }
    return out;
}

@group(2) @binding(25) var reflect_out: texture_storage_2d<rgba16float, write>;
@group(2) @binding(26) var indirect_out: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn ray_light_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let px = vec2<i32>(id.xy);
    if any(id.xy >= textureDimensions(depth_t)) {
        return;
    }
    let out = ray_light_at(px);
    textureStore(reflect_out, px, out.reflect);
    textureStore(indirect_out, px, out.indirect);
}

struct Probing {
    grid: vec4<u32>,
};

@group(2) @binding(22) var<uniform> probing: Probing;
@group(2) @binding(27) var probe_out: texture_storage_2d<rgba32float, write>;
@group(2) @binding(28) var probe_parts: texture_2d<f32>;

const PROBE_THREADS: u32 = 65536u;
const PART_RAYS: u32 = 8u;

struct Shared {
    rays: u32,
    parts: u32,
    cells: u32,
    at: u32,
};

fn shared_out(px: vec2<u32>) -> Shared {
    let c = probe_grids.heads[probing.grid.x].cells;
    let cells = c.x * c.y * c.z;
    let rays_n = max(probing.grid.y, 1u);
    let parts = clamp(PROBE_THREADS / max(cells, 1u), 1u, max(rays_n / PART_RAYS, 1u));
    return Shared(rays_n, parts, cells, px.y * 2048u + px.x);
}

fn at_texel(k: u32) -> vec2<u32> {
    return vec2<u32>(k % 2048u, k / 2048u);
}

fn sphere_dir(k: u32, n: u32) -> vec3<f32> {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / f32(n);
    let r = sqrt(max(1.0 - z * z, 0.0));
    let phi = 2.3999632 * f32(k);
    return vec3<f32>(r * cos(phi), r * sin(phi), z);
}

@compute @workgroup_size(8, 8)
fn probe_trace_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let s = shared_out(id.xy);
    if id.x >= 2048u || s.at >= s.cells * s.parts {
        return;
    }
    let h = probe_grids.heads[probing.grid.x];
    let i = s.at % s.cells;
    let at = vec3<u32>(i % h.cells.x, (i / h.cells.x) % h.cells.y, i / (h.cells.x * h.cells.y));
    let centre = h.lo.xyz + (vec3<f32>(at) + 0.5) * (h.hi.xyz - h.lo.xyz) / vec3<f32>(h.cells.xyz);
    let second = probing.grid.z > 1u;
    var sh = array<vec4<f32>, 3>();
    for (var k = s.at / s.cells; k < s.rays; k += s.parts) {
        let d = sphere_dir(k, s.rays);
        let l = radiance(centre, d, second, from_probe(centre, d));
        let toward = vec4<f32>(0.282095, 0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x);
        for (var c = 0u; c < 3u; c++) {
            sh[c] += l[c] * toward;
        }
    }
    for (var c = 0u; c < 3u; c++) {
        textureStore(probe_out, at_texel(s.at * 3u + c), sh[c]);
    }
}

@compute @workgroup_size(8, 8)
fn probe_sum_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let s = shared_out(id.xy);
    if id.x >= 2048u || s.at >= s.cells {
        return;
    }
    let cell = probe_grids.heads[probing.grid.x].cells.w + s.at;
    for (var c = 0u; c < 3u; c++) {
        var sum = vec4<f32>(0.0);
        for (var part = 0u; part < s.parts; part++) {
            sum += textureLoad(probe_parts, at_texel((part * s.cells + s.at) * 3u + c), 0);
        }
        textureStore(probe_out, at_texel(cell * 5u + c), sum * (4.0 * 3.14159265 / f32(s.rays)));
    }
}
