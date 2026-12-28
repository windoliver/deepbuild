struct HitMap {
    u: vec4<f32>,
    v: vec4<f32>,
    info: vec4<u32>,
};

struct HitRow {
    maps: array<HitMap, 5>,
    values: vec4<f32>,
    op: vec4<u32>,
    sheen: vec4<f32>,
};

struct HitCamera {
    clip: mat4x4<f32>,
    inverse_clip: mat4x4<f32>,
    size: vec2<f32>,
    near: f32,
    viewer: Viewer,
};

struct HitPoint {
    row: u32,
    corners: vec3<u32>,
    w: vec3<f32>,
    p: vec3<f32>,
    e1: vec3<f32>,
    e2: vec3<f32>,
    foot: f32,
    model: mat4x3<f32>,
};

struct HitTexel {
    c: vec4<f32>,
    long: f32,
};

struct HitTexels {
    rough: f32,
    metallic: f32,
    normal: vec3<f32>,
    bent: bool,
    spread: f32,
    occlusion: f32,
    emission: vec3<f32>,
};

const HIT_UV1: u32 = 1u;
const HIT_NEAREST: u32 = 2u;
const HIT_TWO_CHANNELS: u32 = 4u;
const HIT_OVER: u32 = 8u;
const HIT_MASK: u32 = 1u;
const HIT_BLEND: u32 = 2u;
const HIT_WRAP_MIRROR: u32 = 2u;

const PLANT_FINEST_LEVEL: u32 = 0x4000u;
const PLANT_NO_DERIVATIVE: u32 = 0x8000u;
const PLANT_CAMERA_VIEW: u32 = 0x10000u;
const PLANT_NO_FILTER: u32 = 0x20000u;
const PLANT_NEIGHBOR_FOOT: u32 = 0x80000u;

var<private> hit_pixel: vec2<f32>;

fn hit_planted(bit: u32) -> bool {
    return (HIT_PLANTED & bit) != 0u;
}

fn hit_floats(corner: u32, at: u32) -> vec3<f32> {
    let k = corner * FLOATS + at;
    return vec3<f32>(verts[k], verts[k + 1u], verts[k + 2u]);
}

fn hit_uv(corner: u32, at: u32) -> vec2<f32> {
    let k = corner * FLOATS + at;
    return vec2<f32>(verts[k], verts[k + 1u]);
}

fn hit_point(row: u32, corners: vec3<u32>, bary: vec2<f32>, model: mat4x3<f32>, foot: f32) -> HitPoint {
    let a = hit_floats(corners.x, 0u);
    let b = hit_floats(corners.y, 0u);
    let c = hit_floats(corners.z, 0u);
    let w = vec3<f32>(1.0 - bary.x - bary.y, bary.x, bary.y);
    return HitPoint(
        row,
        corners,
        w,
        model * vec4<f32>(a * w.x + b * w.y + c * w.z, 1.0),
        model * vec4<f32>(b - a, 0.0),
        model * vec4<f32>(c - a, 0.0),
        foot,
        model,
    );
}

fn hit_mode(at: HitPoint) -> u32 {
    return hit_rows[at.row].op.w >> 8u;
}

fn hit_read(texture: u32, clamps: vec2<bool>, uv: vec2<f32>, level: f32) -> vec4<f32> {
    if clamps.x && clamps.y {
        return textureSampleLevel(hit_textures[texture], op_smp, uv, level);
    }
    if clamps.x {
        return textureSampleLevel(hit_textures[texture], hit_clamp_repeat, uv, level);
    }
    if clamps.y {
        return textureSampleLevel(hit_textures[texture], hit_repeat_clamp, uv, level);
    }
    return textureSampleLevel(hit_textures[texture], hit_repeat, uv, level);
}

fn hit_uv_of(at: HitPoint, k: u32) -> vec2<f32> {
    let m = hit_rows[at.row].maps[k];
    let coords = select(7u, 9u, (m.info.z & HIT_UV1) != 0u);
    let t = hit_uv(at.corners.x, coords) * at.w.x + hit_uv(at.corners.y, coords) * at.w.y + hit_uv(at.corners.z, coords) * at.w.z;
    return vec2<f32>(dot(m.u.xyz, vec3<f32>(t, 1.0)), dot(m.v.xyz, vec3<f32>(t, 1.0)));
}

fn hit_long(at: HitPoint, k: u32) -> f32 {
    let m = hit_rows[at.row].maps[k];
    let coords = select(7u, 9u, (m.info.z & HIT_UV1) != 0u);
    let a = hit_uv(at.corners.x, coords);
    let d1 = hit_uv(at.corners.y, coords) - a;
    let d2 = hit_uv(at.corners.z, coords) - a;
    let size = vec2<f32>(m.u.w, m.v.w);
    let t1 = vec2<f32>(dot(m.u.xy, d1), dot(m.v.xy, d1)) * size;
    let t2 = vec2<f32>(dot(m.u.xy, d2), dot(m.v.xy, d2)) * size;
    let face = cross(at.e1, at.e2);
    let g = vec3<f32>(dot(at.e2, at.e2), dot(at.e1, at.e2), dot(at.e1, at.e1)) / max(dot(face, face), 1e-37);
    let along = g.x * t1 - g.y * t2;
    let across = g.z * t2 - g.y * t1;
    let own = t1 * along + t2 * across;
    let both = t1.y * along.x + t2.y * across.x;
    let less = 0.5 * (own.x - own.y);
    return at.foot * sqrt(0.5 * (own.x + own.y) + sqrt(less * less + both * both));
}

fn hit_texel(at: HitPoint, k: u32) -> HitTexel {
    let m = hit_rows[at.row].maps[k];
    let long = hit_long(at, k);
    let level = select(log2(max(long, 1.0)), 0.0, hit_planted(PLANT_FINEST_LEVEL));
    var uv = hit_uv_of(at, k);
    if HIT_ALL_REPEAT {
        return HitTexel(textureSampleLevel(hit_textures[m.info.x], hit_repeat, uv, level), long);
    }
    let wrap = vec2<u32>(m.info.y & 3u, m.info.y >> 2u);
    let folded = vec2<f32>(1.0) - abs(vec2<f32>(1.0) - (uv - 2.0 * floor(uv * 0.5)));
    uv = select(uv, folded, wrap == vec2<u32>(HIT_WRAP_MIRROR));
    if (m.info.z & HIT_NEAREST) != 0u && level <= 0.0 {
        let size = vec2<f32>(m.u.w, m.v.w);
        uv = (floor(uv * size) + 0.5) / size;
    }
    return HitTexel(hit_read(m.info.x, wrap != vec2<u32>(0u), uv, level), long);
}

fn hit_painted(at: HitPoint, base: vec4<f32>) -> vec4<f32> {
    if (HIT_MAPS & 1u) == 0u {
        return base;
    }
    let c = hit_texel(at, 0u).c;
    if (hit_rows[at.row].maps[0].info.z & HIT_OVER) != 0u {
        return vec4<f32>(mix(base.rgb, c.rgb, c.a), base.a);
    }
    return base * c;
}

fn hit_texels(at: HitPoint) -> HitTexels {
    var t = HitTexels(1.0, 1.0, vec3<f32>(0.0, 0.0, 1.0), false, 1.0, 1.0, vec3<f32>(1.0));
    let values = hit_rows[at.row].values;
    if (HIT_MAPS & 2u) != 0u {
        let c = hit_texel(at, 1u).c;
        t.rough = c.g;
        t.metallic = c.b;
    }
    if (HIT_MAPS & 4u) != 0u {
        let read = hit_texel(at, 2u);
        let c = read.c.xyz * 2.0 - 1.0;
        t.normal = vec3<f32>(c.xy * values.x, c.z);
        t.bent = (hit_rows[at.row].op.w & 4u) != 0u;
        if (hit_rows[at.row].maps[2].info.z & HIT_TWO_CHANNELS) != 0u {
            t.normal.z = sqrt(max(1.0 - dot(c.xy, c.xy), 0.0));
        } else {
            t.spread = mix(1.0, clamp(length(c), 1e-3, 1.0), clamp(read.long - 1.0, 0.0, 1.0));
        }
    }
    if (HIT_MAPS & 8u) != 0u {
        t.occlusion = 1.0 + values.y * (hit_texel(at, 3u).c.r - 1.0);
    }
    if (HIT_MAPS & 16u) != 0u {
        t.emission = hit_texel(at, 4u).c.rgb;
    }
    return t;
}

fn hit_handed(at: HitPoint) -> f32 {
    return select(1.0, -1.0, dot(at.model[0], cross(at.model[1], at.model[2])) < 0.0);
}

fn hit_tangent(at: HitPoint, w: vec3<f32>) -> vec4<f32> {
    let t = hit_floats(at.corners.x, 11u) * w.x + hit_floats(at.corners.y, 11u) * w.y + hit_floats(at.corners.z, 11u) * w.z;
    let side = verts[at.corners.x * FLOATS + 14u] * w.x + verts[at.corners.y * FLOATS + 14u] * w.y + verts[at.corners.z * FLOATS + 14u] * w.z;
    return vec4<f32>(at.model * vec4<f32>(t, 0.0), side * hit_handed(at));
}

fn hit_bent(at: HitPoint, n: vec3<f32>, m: vec3<f32>) -> vec3<f32> {
    let tangent = hit_tangent(at, at.w);
    let flat = tangent.xyz - n * dot(n, tangent.xyz);
    if dot(flat, flat) < 1e-20 {
        return n;
    }
    let t = normalize(flat);
    let b = cross(n, t) * select(1.0, -1.0, tangent.w < 0.0);
    return normalize(t * m.x + b * m.y + n * m.z);
}

fn hit_geom(at: HitPoint, shift: vec3<f32>, lane: vec2<f32>, seen: Viewer) -> MatGeom {
    let face = cross(at.e1, at.e2);
    let k = 1.0 / max(dot(face, face), 1e-30);
    let b1 = dot(cross(shift, at.e2), face) * k;
    let b2 = dot(cross(at.e1, shift), face) * k;
    let w = at.w + vec3<f32>(-b1 - b2, b1, b2);
    var object_n = hit_floats(at.corners.x, 3u) * w.x + hit_floats(at.corners.y, 3u) * w.y + hit_floats(at.corners.z, 3u) * w.z;
    if dot(object_n, object_n) < 1e-12 {
        let a = hit_floats(at.corners.x, 0u);
        object_n = cross(hit_floats(at.corners.y, 0u) - a, hit_floats(at.corners.z, 0u) - a);
    }
    object_n = normalize(object_n);
    let c0 = at.model[0];
    let c1 = at.model[1];
    let c2 = at.model[2];
    let n = normalize(object_n.x * cross(c1, c2) + object_n.y * cross(c2, c0) + object_n.z * cross(c0, c1)) * hit_handed(at);
    let p = at.p + shift;
    let o = p - at.model[3];
    let local = vec3<f32>(
        dot(o, c0) / max(length(c0), 1e-9),
        dot(o, c1) / max(length(c1), 1e-9),
        dot(o, c2) / max(length(c2), 1e-9),
    );
    let uv = hit_uv(at.corners.x, 7u) * w.x + hit_uv(at.corners.y, 7u) * w.y + hit_uv(at.corners.z, 7u) * w.z;
    let view = vec3<f32>(dot(n, seen.right), dot(n, seen.up), -dot(n, seen.forward));
    return MatGeom(vec4<f32>(hit_pixel + lane, 0.0, 1.0), object_n, n, view, uv, p, hit_tangent(at, w), 0.0, 0.5, local, object_n);
}

fn hit_onto(a: Viewer, b: Viewer) -> mat4x4<f32> {
    let x = b.right * a.right.x + b.up * a.up.x + b.forward * a.forward.x;
    let y = b.right * a.right.y + b.up * a.up.y + b.forward * a.forward.y;
    let z = b.right * a.right.z + b.up * a.up.z + b.forward * a.forward.z;
    let o = b.eye - (x * a.eye.x + y * a.eye.y + z * a.eye.z);
    return mat4x4<f32>(vec4<f32>(x, 0.0), vec4<f32>(y, 0.0), vec4<f32>(z, 0.0), vec4<f32>(o, 1.0));
}

fn hit_outputs(at: HitPoint, arrived: Arrived, covering: bool) -> MatOut {
    let row = hit_rows[at.row];
    let slot = row.op.x - 1u;
    let camera = hit_camera();
    let first = camera.viewer;
    var seen = viewer_of(arrived.viewer, first);
    if hit_planted(PLANT_CAMERA_VIEW) {
        seen = first;
    }
    op_frame = OpFrame(
        camera.clip,
        camera.inverse_clip,
        vec4<f32>(seen.eye, camera.near),
        vec4<f32>(camera.size, 1.0 / camera.size),
        vec4<f32>(bitcast<f32>(row.op.y), 0.0, 0.0, 0.0),
        vec4<u32>(row.op.z, 0u, 0u, 0u),
    );
    if any(seen.eye != first.eye) {
        op_frame.clip = camera.clip * hit_onto(seen, first);
        op_frame.inverse_clip = hit_onto(first, seen) * camera.inverse_clip;
    }
    let g = hit_geom(at, vec3<f32>(0.0), vec2<f32>(0.0), seen);
    var gx = g;
    var gy = g;
    if hit_differences(slot) && !hit_planted(PLANT_NO_DERIVATIVE) {
        let n = normalize(cross(at.e1, at.e2));
        var x = seen.right - n * dot(n, seen.right);
        if dot(x, x) < 1e-6 {
            x = seen.forward - n * dot(n, seen.forward);
        }
        x = normalize(x);
        var y = cross(n, x);
        y = select(y, -y, dot(y, seen.up) > 0.0);
        gx = hit_geom(at, x * at.foot, vec2<f32>(1.0, 0.0), seen);
        gy = hit_geom(at, y * at.foot, vec2<f32>(0.0, 1.0), seen);
    }
    if covering {
        return hit_cover(slot, g, gx, gy);
    }
    return hit_shade(slot, g, gx, gy);
}

fn hit_cutoff(at: HitPoint) -> f32 {
    let c = hit_rows[at.row].values.z;
    if (HIT_MAPS & 1u) == 0u {
        return c;
    }
    let long = hit_long(at, 0u);
    let spread = sqrt(clamp(long - 1.0, 0.0, 1.0));
    if spread <= 0.0 {
        return c;
    }
    let m = hit_rows[at.row].maps[0];
    let level = u32(clamp(round(log2(long)), 0.0, f32(m.info.w - 1u)));
    let texels = max(floor(vec2<f32>(m.u.w, m.v.w) / f32(1u << level)), vec2<f32>(1.0));
    let place = bitcast<vec2<u32>>(vec2<i32>(floor(hit_uv_of(at, 0u) * texels)));
    var h = (place.x * 0x8da6b343u) ^ (place.y * 0xd8163841u) ^ (level * 0xcb1ab31fu);
    h = (h ^ (h >> 16u)) * 0x7feb352du;
    h = (h ^ (h >> 15u)) * 0x846ca68bu;
    h = h ^ (h >> 16u);
    return c + (2.0 * (f32(h >> 8u) + 0.5) / 16777216.0 - 1.0) * min(c, 1.0 - c) * spread;
}

fn hit_coverage(at: HitPoint, seen: Arrived, alpha: f32) -> f32 {
    let row = hit_rows[at.row];
    var a = alpha;
    if HIT_OPERATORS && row.op.x != 0u {
        let o = hit_outputs(at, seen, true);
        if o.wrote.w != 0u {
            return 0.0;
        }
        if (o.wrote.x & 2u) != 0u {
            a = clamp(o.base.w, 0.0, 1.0) * row.values.w;
        }
    }
    let mode = hit_mode(at);
    if mode == 0u {
        return 1.0;
    }
    if (HIT_MAPS & 1u) != 0u && (row.maps[0].info.z & HIT_OVER) == 0u {
        a = a * hit_texel(at, 0u).c.a;
    }
    if mode == HIT_MASK {
        return select(0.0, 1.0, a >= hit_cutoff(at));
    }
    return a;
}

fn hit_light_filter(at: HitPoint, seen: Arrived) -> vec4<f32> {
    if !HIT_OPERATORS || hit_rows[at.row].op.x == 0u {
        return vec4<f32>(1.0);
    }
    let o = hit_outputs(at, seen, true);
    if o.wrote.w != 0u {
        return vec4<f32>(0.0);
    }
    if (o.wrote.x & 2097152u) == 0u || hit_planted(PLANT_NO_FILTER) {
        return vec4<f32>(1.0);
    }
    return vec4<f32>(clamp(o.light_filter.rgb, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
