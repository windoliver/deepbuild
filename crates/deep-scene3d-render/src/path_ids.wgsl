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

const TIE_STEP: f32 = 2.384e-7;

struct IdHit {
    hit: Hit,
    clear: bool,
    item: u32,
    pushed: vec2<f32>,
};

fn hit_of(c: RayIntersection) -> Hit {
    var h: Hit;
    h.found = true;
    h.t = c.t;
    h.inst = c.instance_custom_data;
    h.prim = c.primitive_index;
    h.bary = c.barycentrics;
    h.front = c.front_face;
    h.w2o = c.world_to_object;
    h.o2w = c.object_to_world;
    return h;
}

fn tie_pushed(c: RayIntersection) -> vec2<f32> {
    let rank = rank_of(c.instance_custom_data);
    if rank == 0u {
        return vec2<f32>(1.0, 0.0);
    }
    var r: Ray;
    let g = geometry(hit_of(c), r);
    let axis = normalize(cross(params.up.xyz, params.right.xyz));
    let cos_t = max(abs(dot(g.ns, axis)), 1.0 / 64.0);
    let slope = sqrt(1.0 - cos_t * cos_t) / cos_t / max(params.pick.z, 1e-6) / 64.0;
    let even = vec2<f32>(TIE_STEP, slope * length(vec3<f32>(params.view[0].z, params.view[1].z, params.view[2].z)));
    return vec2<f32>(1.0, 0.0) - f32(rank) * select(even, vec2<f32>(TIE_STEP + slope, 0.0), params.up.w > 0.5);
}

fn raster_depth(p: vec3<f32>, pushed: vec2<f32>) -> f32 {
    let c = params.view * vec4<f32>(as_seen(p), 1.0);
    return c.z / c.w * pushed.x + pushed.y;
}

fn id_hit(o: vec3<f32>, d: vec3<f32>, skip: u32) -> IdHit {
    var rq: ray_query;
    rayQueryInitialize(&rq, scene_as, RayDesc(FORCE_NO_OPAQUE, SEEN_MASK, 0.0, 1e30, o, d));
    let arrived = first_arrival(Ray(o, d));
    var out: IdHit;
    var inside: IdHit;
    var best = -1.0;
    var nearest = 3.0e38;
    var capped_n = 0u;
    while rayQueryProceed(&rq) {
        capped_n += 1u;
        if capped_n > CAP_CANDIDATES {
            tell_capped(6u);
            break;
        }
        let c = rayQueryGetCandidateIntersection(&rq);
        let row = insts[c.instance_custom_data];
        if !in_time(c.instance_custom_data) || (row.flags & skip) != 0u || alpha_passes(c, 0u, 0u, arrived) {
            continue;
        }
        let undrawn = (row.flags & (I_TWO_SIDED | I_CLEAR)) == 0u && exits(row, c, d);
        if c.t < nearest {
            nearest = c.t;
            inside.hit.found = undrawn;
        }
        let pushed = tie_pushed(c);
        let depth = raster_depth(o + d * c.t, pushed);
        let seen = IdHit(hit_of(c), (row.flags & I_CLEAR) != 0u, row.item, pushed);
        if undrawn {
            if c.t == nearest {
                inside = seen;
            }
        } else if depth > best {
            best = depth;
            out = seen;
        }
    }
    if inside.hit.found {
        return inside;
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
    return h.hit.o2w * vec4<f32>(v3(vertex_at(insts[h.hit.inst], h.hit.prim, k), 0u), 1.0);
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

fn plane_depth(h: IdHit, ray: Ray) -> f32 {
    let a = corner_of(h, 0u);
    let n = cross(corner_of(h, 1u) - a, corner_of(h, 2u) - a);
    let dn = dot(n, ray.d);
    if dn == 0.0 {
        return -1.0;
    }
    return raster_depth(ray.o + ray.d * (dot(n, a - ray.o) / dn), h.pushed);
}

fn raster_item(px: vec2<u32>, at: vec2<f32>) -> u32 {
    var nudges = array<vec2<f32>, 5>(
        vec2<f32>(0.0, 0.0),
        vec2<f32>(NUDGE, 0.0),
        vec2<f32>(-NUDGE, 0.0),
        vec2<f32>(0.0, NUDGE),
        vec2<f32>(0.0, -NUDGE),
    );
    let p = straightened(vec2<f32>(px) + at);
    let ray = camera_ray(px, at, vec2<f32>(0.5));
    var direct: IdHit;
    var best = -1.0;
    var item = 0u;
    var covered = false;
    var empty = false;
    for (var j = 0u; j < 5u; j++) {
        let r = camera_ray(px, at + nudges[j], vec2<f32>(0.5));
        let h = id_hit(r.o, r.d, I_CLEAR | I_LEFT_OUT);
        if j == 0u {
            direct = h;
        }
        if !h.hit.found {
            empty = true;
            continue;
        }
        let covers = raster_covers(h, p);
        if covers == 0 || (covers < 0 && j != 0u) {
            continue;
        }
        let depth = plane_depth(h, ray);
        if depth > best {
            best = depth;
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
    if !in_tile(id.xy) {
        return;
    }
    let px = batch.zw + id.xy;
    let n = max(params.size.z, 1u);
    path_slot = params.size.w + 1u;
    hit_starts(vec2<f32>(px) + 0.5);
    var item = 0u;
    for (var k = 0u; k < n; k++) {
        item = raster_item(px, msaa_at(n, k));
        if item != 0u {
            break;
        }
    }
    let mid = camera_ray(px, vec2<f32>(0.5), vec2<f32>(0.5));
    let seen = id_hit(mid.o, mid.d, I_LEFT_OUT);
    if seen.hit.found && seen.clear {
        item = seen.item;
    }
    ids_out[tile_index(id.xy)] = catcher_item(mid, seen.hit, item);
}
