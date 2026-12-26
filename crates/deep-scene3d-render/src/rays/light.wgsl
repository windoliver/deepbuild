struct Traced {
    counts: vec4<u32>,
    params: vec4<f32>,
    planted: vec4<u32>,
    screen: vec4<u32>,
};

struct LightOut {
    @location(0) reflect: vec4<f32>,
    @location(1) indirect: vec4<f32>,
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

fn foremost(near: Closest, origin: vec3<f32>, dir: vec3<f32>, arrived: Arrived) -> Closest {
    let facing = abs(dot(normalize(hit_mesh(near.row, near.prim, near.bary).normal), dir));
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

fn radiance(origin: vec3<f32>, dir: vec3<f32>, second: bool, arrived: Arrived) -> vec3<f32> {
    let c = closest(origin, dir, arrived);
    if !c.hit {
        return c.carried * missed(dir);
    }
    let lit = hit_light(c, -dir, second, arrived);
    at_hit = false;
    op_lobes_on = false;
    op_slabs_on = false;
    return c.carried * lit;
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

fn reflected_light(origin: vec3<f32>, n: vec3<f32>, v: vec3<f32>, rough: f32, arrived: Arrived, foot: f32) -> vec4<f32> {
    let count = traced.counts.x;
    let tbn = basis(n);
    let ve = transpose(tbn) * v;
    let a = clamp(rough, 0.045, 1.0) * clamp(rough, 0.045, 1.0);
    var sum = vec3<f32>(0.0);
    var taken = 0u;
    for (var i = 0u; i < count; i++) {
        let u = ray_pattern(hit_h, (rays.counts.x + traced.counts.w) * count + i, 9u);
        let m = tbn * visible_normal(ve, a, u);
        let l = reflect(-v, m);
        if dot(n, l) <= 0.0 {
            continue;
        }
        sum += radiance(origin, l, true, bounced(arrived, origin, -v, l, false, foot, rough * rough));
        taken += 1u;
    }
    if taken == 0u {
        return vec4<f32>(0.0);
    }
    return vec4<f32>(sum / f32(taken), 1.0);
}

fn cosine_dir(u: vec2<f32>) -> vec3<f32> {
    let sin_t = sqrt(u.y);
    let phi = 6.2831853 * u.x;
    return vec3<f32>(sin_t * cos(phi), sin_t * sin(phi), sqrt(1.0 - u.y));
}

fn gathered_light(origin: vec3<f32>, n: vec3<f32>, v: vec3<f32>, arrived: Arrived, foot: f32) -> vec4<f32> {
    let count = traced.counts.y;
    let tbn = basis(n);
    let second = (traced.counts.z & SECOND_BOUNCE) != 0u;
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i < count; i++) {
        let u = ray_pattern(hit_h, (rays.counts.x + traced.counts.w) * count + i, 13u);
        let dir = tbn * cosine_dir(u);
        sum += radiance(origin, dir, second, bounced(arrived, origin, -v, dir, false, foot, 1.0));
    }
    return vec4<f32>(sum / f32(max(count, 1u)), 1.0);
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

@fragment
fn ray_light_fs(@builtin(position) pos: vec4<f32>) -> LightOut {
    let px = vec2<i32>(pos.xy);
    let at = place_at(px);
    var out = LightOut(vec4<f32>(0.0), vec4<f32>(0.0));
    if !at.seen {
        return out;
    }
    hit_h = hilbert(vec2<u32>(px));
    hit_starts(pos.xy);
    let arrived = at_pixel(at.to_eye);
    let foot = footprint(arrived, length(rays.eye.xyz - at.p));
    if (traced.counts.z & TRACES_REFLECTIONS) != 0u && at.rough <= traced.params.x {
        out.reflect = reflected_light(at.origin, at.n, at.to_eye, at.rough, arrived, foot);
    }
    if (traced.counts.z & TRACES_GI) != 0u {
        var light = vec4<f32>(0.0);
        if traced.screen.x != 0u {
            light = probed_light(px, at);
        }
        if light.w < 0.5 {
            light = gathered_light(at.origin, at.n, at.to_eye, arrived, foot);
        }
        out.indirect = vec4<f32>(light.rgb, 1.0 + at.d);
    }
    return out;
}

struct Probing {
    grid: vec4<u32>,
};

@group(2) @binding(22) var<uniform> probing: Probing;

fn sphere_dir(k: u32, n: u32) -> vec3<f32> {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / f32(n);
    let r = sqrt(max(1.0 - z * z, 0.0));
    let phi = 2.3999632 * f32(k);
    return vec3<f32>(r * cos(phi), r * sin(phi), z);
}

@fragment
fn probe_trace_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let px = vec2<u32>(pos.xy);
    let kept = textureLoad(probe_cells, px, 0);
    let h = probe_grids.heads[probing.grid.x];
    let texel = px.y * 2048u + px.x;
    let cell = texel / 5u;
    let part = texel % 5u;
    let count = h.cells.x * h.cells.y * h.cells.z;
    if part >= 3u || cell < h.cells.w || cell >= h.cells.w + count {
        return kept;
    }
    let i = cell - h.cells.w;
    let at = vec3<u32>(i % h.cells.x, (i / h.cells.x) % h.cells.y, i / (h.cells.x * h.cells.y));
    let centre = h.lo.xyz + (vec3<f32>(at) + 0.5) * (h.hi.xyz - h.lo.xyz) / vec3<f32>(h.cells.xyz);
    let rays_n = max(probing.grid.y, 1u);
    let second = probing.grid.z > 1u;
    var sh = vec4<f32>(0.0);
    for (var k = 0u; k < rays_n; k++) {
        let d = sphere_dir(k, rays_n);
        let l = radiance(centre, d, second, from_probe(centre, d))[part];
        sh += l * vec4<f32>(0.282095, 0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x);
    }
    return sh * (4.0 * 3.14159265 / f32(rays_n));
}
