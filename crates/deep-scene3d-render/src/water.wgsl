// #166: Material: water. Two steps after the geometry and the mirror's view:
//
// 1. `mesh_vs` / `ids_fs`: each water part's rest mesh, moved in the vertex stage by up to four
//    trochoidal waves in closed form of rest position and t, drawn into the geometry pass's
//    multisampled object-ID and depth targets as any solid is, its depth the surface's at the
//    pixel's centre; the IDs and depth are then resolved again.
// 2. `full_vs` / `shade_fs`: at each pixel whose resolved ID is a water part, the rest point under
//    the surface there, the normal bent by the waves, the ripples' seeded noise, the rain's rings
//    and the wake; the bed behind it from the opaque scene's color and depth, a sample at a time
//    where a pixel holds two things, tinted by exp(−d ÷ depth) toward the absorption color; and the
//    mirror's picture, its lookup moved along the bent normal by up to `distort` px, less what it
//    shows under an item that rises from the water, mixed in by Fresnel times the mirror's strength.
//
// Every term is a function of t and the seed; nothing is read from an earlier frame.

struct Params {
    clip: mat4x4<f32>,
    // The inverse of `clip`, from the depth target's NDC back to the world.
    unclip: mat4x4<f32>,
    // The drawn part's model, rows.
    model: array<vec4<f32>, 3>,
    // xyz: the eye; w: t in s.
    eye: vec4<f32>,
    // Each wave: its heading (x, z), k and ω; then its amplitude and steepness.
    dirs: array<vec4<f32>, 4>,
    amps: array<vec4<f32>, 4>,
    // x: how many waves; y: the ripples' scale in m; z: their strength; w: the slots a ring lives
    // back.
    counts: vec4<f32>,
    // xy: the ripples' drift in m/s (x, z); z: rain drops per m² per s; w: the rain's cell in m.
    drift: vec4<f32>,
    // rgb: the absorption color, linear; w: its depth in m.
    absorption: vec4<f32>,
    // x: distort in px; y: foam's threshold; z: 2 × the camera's centre x ÷ the width (the
    // mirror's flip); w: the mirror's strength (0 with none).
    look: vec4<f32>,
    // xyz: toward the sun; w: its radiance off a white surface facing it (E ÷ π).
    sun: vec4<f32>,
    // rgb: the sky's ambient radiance; w: the rain's slot in s.
    ambient: vec4<f32>,
    // x: the wake's points; y: their spacing in s; z: its span in s; w: the planted foam.
    wake: vec4<f32>,
    // x: the drawn part's pick ID; y: depth grows nearer (1) or not; z: the seed; w: how many
    // part IDs `parts` holds.
    pick: vec4<u32>,
    parts: array<vec4<u32>, 2>,
    // #268: the shore's field. [0]: its origin (x, z), 1 ÷ cell and the outline distance's reach;
    // [1]: foam's width, strength and breakup, and shade; [2]: calm's near and far, the
    // footprint's reach, and 1 when the water has a shore.
    shore: array<vec4<f32>, 3>,
    // Its cells along x and z, and the planted calm that ignores it.
    shore_dims: vec4<u32>,
    // #968: the flow's grid. [0]: its origin (x, z), 1 ÷ cell and the cycle in s; [1]: x: foam's
    // speed in m/s, negative with none.
    flow: array<vec4<f32>, 2>,
    // Its cells along x and z, 1 when the water flows, and the planted single phase.
    flow_dims: vec4<u32>,
    // #2760: x: how many rings `touches` holds; y: their speed in m/s; z: their span in s; w:
    // their strength.
    touch: vec4<f32>,
    // The grid `touch_cells` lays over them: its origin (x, z) and its cells per m along each.
    touch_grid: vec4<f32>,
    // #3034: x: 1 in a frame under water, its eye below the surface at rest; y: the water's index
    // of refraction; z: 1 for the planted tint by the depth below the surface; w: the height the
    // mirror's picture is cut at.
    under: vec4<f32>,
    // rgb: what a ray shows above the water with nothing there and no sky's pass, w 1 when so.
    above: vec4<f32>,
    ground: array<vec4<f32>, 2>,
    ground_dims: vec4<u32>,
    sky: array<vec4<f32>, 2>,
    // #3033: a sea's table, longest first, four waves a lane, read only by water with a sea
    // (sea.wgsl). x: its shortest wave's wavenumber. Then, a lane each: the waves' wavenumbers
    // along their headings (x, then z), their phases at t, their wavenumbers, their amplitudes,
    // their slopes along their headings (x, then z) and their steepness's share of those slopes.
    sea: vec4<f32>,
    sea_kx: array<vec4<f32>, 16>,
    sea_kz: array<vec4<f32>, 16>,
    sea_at: array<vec4<f32>, 16>,
    sea_k: array<vec4<f32>, 16>,
    sea_a: array<vec4<f32>, 16>,
    sea_sx: array<vec4<f32>, 16>,
    sea_sz: array<vec4<f32>, 16>,
    sea_steep: array<vec4<f32>, 16>,
};

@group(0) @binding(0) var<uniform> params: Params;
// `bed_fs` writes both. Alpha: a bit for each sample that shows something else than the resolved
// depth's surface. The depth as the target held it before the water, then the furthest of those.
@group(0) @binding(1) var bed_color: texture_2d<f32>;
@group(0) @binding(2) var bed_depth: texture_2d<f32>;
@group(0) @binding(3) var picture: texture_2d<f32>;
@group(0) @binding(4) var filtered: sampler;
@group(0) @binding(5) var<storage, read> path: array<vec2<f32>>;
// #166's planted foam: a running value kept from frame to frame.
@group(0) @binding(6) var<storage, read_write> kept: array<f32>;
@group(0) @binding(7) var ids: texture_2d<u32>;
@group(0) @binding(8) var depth: texture_depth_2d;
// #268: the shore's field, a cell a texel: the outline's distance in the low 16 bits over its
// reach, the footprint's signed distance in the high 16, offset by half.
@group(0) @binding(9) var field: texture_2d<u32>;
// #968: the flow's grid, a cell a texel: its velocity in m/s along x and z.
@group(0) @binding(10) var flow_grid: texture_2d<f32>;
// #2760: each ring a touch keeps alive: xy: its centre on the water at rest (x, z); z: its age
// in s.
@group(0) @binding(11) var<storage, read> touches: array<vec4<f32>>;
// For each cell of the grid over the rings, row by row along z, a bit for each ring whose crest
// can reach it, 32 a word.
@group(0) @binding(12) var<storage, read> touch_cells: array<u32>;
@group(0) @binding(13) var ground: texture_2d<f32>;
@group(0) @binding(14) var nearest: sampler;
const TOUCH_GRID: i32 = 16;
// Each sample's ID and depth, for the pixels on a water edge (water.rs reads them as plain
// textures at one sample).
@group(1) @binding(0) var ids_ms: texture_multisampled_2d<u32>;
@group(1) @binding(1) var depth_ms: texture_depth_multisampled_2d;
@group(1) @binding(2) var faces_ms: texture_multisampled_2d<f32>;
@group(1) @binding(3) var color_ms: texture_multisampled_2d<f32>;
const SAMPLES: i32 = 4;
const FIRST_SAMPLE: bool = false;
const RESOLVED_BED: bool = false;

struct Waved {
    offset: vec3<f32>,
    // The surface's tangents along rest x and rest z.
    tx: vec3<f32>,
    tz: vec3<f32>,
    // The horizontal map's compression at a crest: 0 flat, 1 at a cusp.
    steep: f32,
};

// #268: the shore's field at a point on the water at rest, bilinear over the cells' centres:
// the distance to the nearest outline where an item meets the water, and the signed distance to
// the footprint of what stands above it (negative under it).
struct Shore {
    d: f32,
    c: f32,
};

fn shore_cell(i: vec2<i32>) -> vec2<f32> {
    let n = vec2<i32>(params.shore_dims.xy) - 1;
    let v = textureLoad(field, clamp(i, vec2<i32>(0), n), 0).r;
    return vec2<f32>(
        f32(v & 0xffffu) / 65535.0 * params.shore[0].w,
        (f32(v >> 16u) / 65535.0 - 0.5) * 2.0 * params.shore[2].z,
    );
}

fn shore_at(x: vec2<f32>) -> Shore {
    let g = (x - params.shore[0].xy) * params.shore[0].z - 0.5;
    let i = vec2<i32>(floor(g));
    let f = g - floor(g);
    let v = mix(
        mix(shore_cell(i), shore_cell(i + vec2<i32>(1, 0)), f.x),
        mix(shore_cell(i + vec2<i32>(0, 1)), shore_cell(i + vec2<i32>(1, 1)), f.x),
        f.y,
    );
    return Shore(v.x, v.y);
}

// #968: the flow's velocity in m/s at a point on the water at rest, bilinear over the cells'
// centres.
fn flow_cell(i: vec2<i32>) -> vec2<f32> {
    let n = vec2<i32>(params.flow_dims.xy) - 1;
    return textureLoad(flow_grid, clamp(i, vec2<i32>(0), n), 0).rg;
}

fn flow_at(x: vec2<f32>) -> vec2<f32> {
    let g = (x - params.flow[0].xy) * params.flow[0].z - 0.5;
    let i = vec2<i32>(floor(g));
    let f = g - floor(g);
    return mix(
        mix(flow_cell(i), flow_cell(i + vec2<i32>(1, 0)), f.x),
        mix(flow_cell(i + vec2<i32>(0, 1)), flow_cell(i + vec2<i32>(1, 1)), f.x),
        f.y,
    );
}

// The flow's two phases at t, half a cycle apart: how far each has carried the noise (velocity ×
// ((t + phase) mod cycle)) and the first's triangle weight, 0 where it wraps; the second's is the
// rest. Still water carries nothing.
struct Phases {
    o0: vec2<f32>,
    o1: vec2<f32>,
    w0: f32,
    // The flow's velocity there, m/s, read once for everything that rides it.
    v: vec2<f32>,
};

fn phases(x: vec2<f32>, t: f32) -> Phases {
    if params.flow_dims.z == 0u {
        return Phases(vec2<f32>(0.0), vec2<f32>(0.0), 1.0, vec2<f32>(0.0));
    }
    let v = flow_at(x);
    let c = params.flow[0].w;
    let a = t - c * floor(t / c);
    let h = t + 0.5 * c;
    let b = h - c * floor(h / c);
    if params.flow_dims.w == 1u {
        // The planted single phase: one offset that jumps back at every wrap.
        return Phases(v * a, v * a, 1.0, v);
    }
    return Phases(v * a, v * b, 1.0 - abs(2.0 * a / c - 1.0), v);
}

// Each wave's amplitude's share at a distance d from the shore: mix(near, 1, smoothstep(0, far,
// d)), 1 with no shore.
fn calm(d: f32) -> f32 {
    if params.shore[2].w < 0.5 || params.shore_dims.z == 1u {
        return 1.0;
    }
    return mix(params.shore[2].x, 1.0, smoothstep(0.0, params.shore[2].y, d));
}

fn calm_at(x: vec2<f32>) -> f32 {
    if params.shore[2].w < 0.5 {
        return 1.0;
    }
    return calm(shore_at(x).d);
}

// The waves at rest point x and t, each amplitude scaled by `scale` (the shore's calm).
fn waves_scaled(x: vec2<f32>, t: f32, scale: f32) -> Waved {
    var w: Waved;
    w.offset = vec3<f32>(0.0);
    w.tx = vec3<f32>(1.0, 0.0, 0.0);
    w.tz = vec3<f32>(0.0, 0.0, 1.0);
    w.steep = 0.0;
    let n = u32(params.counts.x);
    for (var i = 0u; i < n; i++) {
        let d = params.dirs[i].xy;
        let k = params.dirs[i].z;
        let omega = params.dirs[i].w;
        let a = params.amps[i].x * scale;
        let s = params.amps[i].y;
        let th = k * dot(d, x) - omega * t;
        let c = cos(th);
        let sn = sin(th);
        // Lifted by A cos θ, moved by −s A sin θ along its heading.
        w.offset += vec3<f32>(-s * a * d.x * sn, a * c, -s * a * d.y * sn);
        let ka = k * a;
        w.tx += vec3<f32>(-s * ka * d.x * d.x * c, -ka * d.x * sn, -s * ka * d.x * d.y * c);
        w.tz += vec3<f32>(-s * ka * d.x * d.y * c, -ka * d.y * sn, -s * ka * d.y * d.y * c);
        w.steep += s * ka * max(c, 0.0);
    }
    return w;
}

struct MeshOut {
    @builtin(position) pos: vec4<f32>,
    // The clip z and w at a sample the triangle covers (the pixel's centre when it covers that).
    @location(0) @interpolate(perspective, centroid) zw: vec2<f32>,
    @location(1) world: vec3<f32>,
};

@vertex
fn mesh_vs(@location(0) p: vec3<f32>) -> MeshOut {
    let world0 = vec3<f32>(
        dot(params.model[0], vec4<f32>(p, 1.0)),
        dot(params.model[1], vec4<f32>(p, 1.0)),
        dot(params.model[2], vec4<f32>(p, 1.0)),
    );
    let w = waves_scaled(world0.xz, params.eye.w, calm_at(world0.xz));
    var o: MeshOut;
    o.pos = params.clip * vec4<f32>(world0 + w.offset, 1.0);
    o.zw = o.pos.zw;
    o.world = world0 + w.offset;
    return o;
}

struct Ids {
    @location(0) id: vec2<u32>,
    // The surface's depth at the pixel's centre, for every sample it covers.
    @builtin(frag_depth) depth: f32,
};

// A triangle that covers a sample but not the centre, seen edge-on, would carry its plane far
// from the surface to reach the centre: past 0.5% of the depth, its depth is the one at a
// sample it covers.
fn surface_depth(z: f32, zw: vec2<f32>) -> f32 {
    let inside = zw.x / zw.y;
    let off = abs(z - inside) > 0.005 * max(abs(inside), 1e-6);
    return select(z, inside, off);
}

@fragment
fn ids_fs(in: MeshOut) -> Ids {
    let id = params.pick.x;
    return Ids(vec2<u32>(id & 0xffffu, id >> 16u), surface_depth(in.pos.z, in.zw));
}

struct Faced {
    @location(0) id: vec2<u32>,
    @location(1) face: vec2<f32>,
    @builtin(frag_depth) depth: f32,
};

@fragment
fn faced_fs(in: MeshOut) -> Faced {
    let id = params.pick.x;
    let n = cross(dpdy(in.world), dpdx(in.world));
    let up = select(vec3<f32>(0.0, 1.0, 0.0), normalize(select(n, -n, n.y < 0.0)), dot(n, n) > 0.0);
    return Faced(vec2<u32>(id & 0xffffu, id >> 16u), up.xz, surface_depth(in.pos.z, in.zw));
}

@vertex
fn full_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

// The rain's hash (water.rs's `hash`, bit for bit).
fn hash(a: u32) -> u32 {
    var h = a * 0x9e3779b9u;
    h = (h ^ (h >> 16u)) * 0x7feb352du;
    h = (h ^ (h >> 15u)) * 0x846ca68bu;
    return h ^ (h >> 16u);
}

fn hash3(x: i32, y: i32, z: u32) -> u32 {
    return hash(bitcast<u32>(x) ^ hash(bitcast<u32>(y) ^ hash(z ^ params.pick.z)));
}

fn unit(h: u32) -> f32 {
    return f32(h >> 8u) / 16777216.0;
}

// Value noise's gradient at p, by the seed: what the ripples bend the normal by.
fn noise_grad(p: vec2<f32>) -> vec2<f32> {
    let i = floor(p);
    let f = p - i;
    let u = f * f * (3.0 - 2.0 * f);
    let du = 6.0 * f * (1.0 - f);
    let c = vec2<i32>(i);
    let a = unit(hash3(c.x, c.y, 0x52u));
    let b = unit(hash3(c.x + 1, c.y, 0x52u));
    let cc = unit(hash3(c.x, c.y + 1, 0x52u));
    let d = unit(hash3(c.x + 1, c.y + 1, 0x52u));
    return vec2<f32>(
        du.x * (b - a + (a - b - cc + d) * u.y),
        du.y * (cc - a + (a - b - cc + d) * u.x),
    );
}

// Rain: each cell of side `cell` m and each slot of 1 ÷ (rate × cell²) s holds one drop at a place
// and time hashed from the seed, its ring of radius RING_SPEED × age while its age is under
// RING_LIFE (water.rs's `rings`, which lists the same drops). A ring never grows past half a cell,
// so the 2 × 2 cells nearest x hold every ring that reaches it.
const RING_SPEED: f32 = 0.3;
const RING_LIFE: f32 = 0.35;
const RING_WIDTH: f32 = 0.015;

fn rain(x: vec2<f32>, t: f32) -> vec2<f32> {
    if params.drift.z <= 0.0 {
        return vec2<f32>(0.0);
    }
    let cell = params.drift.w;
    let slot = params.ambient.w;
    let c = vec2<i32>(floor(x / cell - 0.5));
    let now = i32(floor(t / slot));
    let back = i32(params.counts.w);
    var g = vec2<f32>(0.0);
    for (var k = 0; k < 4; k++) {
        let ci = c + vec2<i32>(k & 1, k >> 1);
        for (var s = now - back; s <= now; s++) {
            let h = hash3(ci.x, ci.y, bitcast<u32>(s));
            let born = (f32(s) + unit(hash(h ^ 0x5bd1e995u))) * slot;
            let age = t - born;
            if age < 0.0 || age >= RING_LIFE {
                continue;
            }
            let at = (vec2<f32>(ci) + vec2<f32>(unit(h), unit(hash(h)))) * cell;
            let v = x - at;
            let r = length(v);
            let e = (r - RING_SPEED * age) / RING_WIDTH;
            if abs(e) < 3.0 && r > 1e-5 {
                // A ring's crest: the slope of a Gaussian bump across its radius, fading with age.
                g += -2.0 * e * exp(-e * e) * (1.0 - age / RING_LIFE) * 0.2 * v / r;
            }
        }
    }
    return g;
}

// #2760: the rings touches started, each the rain's ring at its occurrence's point: a crest at
// radius speed × age, fading to nothing at span. A point reads the rings of its cell of the grid
// over them, in their order, and outside the grid none reaches it.
fn touched(x: vec2<f32>) -> vec2<f32> {
    let n = u32(params.touch.x);
    let c = vec2<i32>(floor((x - params.touch_grid.xy) * params.touch_grid.zw));
    var g = vec2<f32>(0.0);
    if n == 0u || any(c < vec2<i32>(0)) || any(c >= vec2<i32>(TOUCH_GRID)) {
        return g;
    }
    let words = (n + 31u) / 32u;
    let cell = u32(c.y * TOUCH_GRID + c.x) * words;
    for (var w = 0u; w < words; w++) {
        var bits = touch_cells[cell + w];
        while bits != 0u {
            let ring = touches[w * 32u + countTrailingZeros(bits)];
            bits &= bits - 1u;
            let v = x - ring.xy;
            let r = length(v);
            let e = (r - params.touch.y * ring.z) / RING_WIDTH;
            if abs(e) < 3.0 && r > 1e-5 {
                g += -2.0 * e * exp(-e * e) * (1.0 - ring.z / params.touch.z) * params.touch.w * v / r;
            }
        }
    }
    return g;
}

// Value noise in 0..1 by the seed and a salt.
fn noise(p: vec2<f32>, salt: u32) -> f32 {
    let i = floor(p);
    let f = p - i;
    let u = f * f * (3.0 - 2.0 * f);
    let c = vec2<i32>(i);
    let a = unit(hash3(c.x, c.y, salt));
    let b = unit(hash3(c.x + 1, c.y, salt));
    let cc = unit(hash3(c.x, c.y + 1, salt));
    let d = unit(hash3(c.x + 1, c.y + 1, salt));
    return mix(mix(a, b, u.x), mix(cc, d, u.x), u.y);
}

// Foam's texture at a rest point, 0..1: patches about half a metre across, broken by flecks down
// to a few cm, its contrast stretched since a sum of noises gathers near 0.5. A pixel `pixel` m
// across on the water sees an octave too fine for it as its mean, so far foam doesn't sparkle.
fn foam_texture(x: vec2<f32>, pixel: f32) -> f32 {
    var n = 0.0;
    let freq = array<f32, 3>(2.1, 5.3, 13.0);
    let weight = array<f32, 3>(0.55, 0.3, 0.15);
    for (var k = 0u; k < 3u; k++) {
        // Kept while its period spans 2 px, gone by 1 px.
        let keep = clamp(2.0 - 2.0 * pixel * freq[k], 0.0, 1.0);
        n += weight[k] * mix(0.5, noise(x * freq[k], 0x61u + k), keep);
    }
    return clamp((n - 0.5) * 2.5 + 0.5, 0.0, 1.0);
}

// #968: foam's texture carried by the flow's two phases, blended by their weights.
fn flowing_texture(x: vec2<f32>, pixel: f32, ph: Phases) -> f32 {
    if params.flow_dims.z == 0u {
        return foam_texture(x, pixel);
    }
    return foam_texture(x - ph.o0, pixel) * ph.w0 + foam_texture(x - ph.o1, pixel) * (1.0 - ph.w0);
}

// #968: fast water's foam texture, stretched along the flow v into streaks a few metres long and a
// few decimetres across, carried by the flow's two phases.
fn streaks(x: vec2<f32>, pixel: f32, ph: Phases, v: vec2<f32>) -> f32 {
    let along = v / max(length(v), 1e-6);
    let across = vec2<f32>(-along.y, along.x);
    let a = x - ph.o0;
    let b = x - ph.o1;
    let ta = foam_texture(vec2<f32>(dot(a, along) * 0.3, dot(a, across) * 2.0), pixel * 2.0);
    let tb = foam_texture(vec2<f32>(dot(b, along) * 0.3, dot(b, across) * 2.0), pixel * 2.0);
    return ta * ph.w0 + tb * (1.0 - ph.w0);
}

// How opaque foam is over a pixel, given how strongly something makes it (0..1): the texture
// past a threshold that falls as the cause grows, so weak foam is a few flecks and strong foam
// closes into patches with holes.
fn foam_cover(cause: f32, texture: f32) -> f32 {
    let edge = 1.0 - 0.85 * cause;
    return smoothstep(edge, edge + 0.08, texture) * (0.45 + 0.45 * cause) * (0.7 + 0.3 * texture);
}

const BEAM: f32 = 0.35;
// tan 19.47°: a moving item's wake spreads in a V of that half-angle (Kelvin's).
const KELVIN: f32 = 0.354;

struct Wake {
    // How strongly the wake makes foam here (0..1), and its ripples' height.
    foam: f32,
    ripple: f32,
    // The unit vector from the path toward x (x, z).
    away: vec2<f32>,
    // Where x lies along the path, m back from the item, and across it, m out.
    back: f32,
    out: f32,
};

// The wake: foam along the item's path and on the arms of the V behind it, and ripples inside
// the V.
fn wake(x: vec2<f32>) -> Wake {
    let n = u32(params.wake.x);
    if n < 2u {
        return Wake(0.0, 0.0, vec2<f32>(0.0), 0.0, 0.0);
    }
    var best = 1e9;
    var age = 0.0;
    // How far back along the path from where the item is now.
    var back = 0.0;
    var run = 0.0;
    var away = vec2<f32>(0.0);
    for (var k = 0u; k + 1u < n; k++) {
        let a = path[k];
        let b = path[k + 1u];
        let ab = b - a;
        let l = length(ab);
        let h = clamp(dot(x - a, ab) / max(l * l, 1e-12), 0.0, 1.0);
        let v = x - a - ab * h;
        let d = length(v);
        if d < best {
            best = d;
            age = (f32(k) + h) * params.wake.y;
            back = run + h * l;
            away = select(vec2<f32>(0.0), v / d, d > 1e-6);
        }
        run += l;
    }
    let fade = max(1.0 - age / params.wake.z, 0.0);
    // The churned water right behind the item, narrowing out with age.
    let wash_width = BEAM + 0.05 * back;
    let wash = exp(-(best * best) / (wash_width * wash_width));
    // The V's arms, BEAM out at the item and KELVIN further out each metre back.
    let half = BEAM + KELVIN * back;
    let arm_width = 0.15 + 0.04 * back;
    let e = (best - half) / arm_width;
    let arm = exp(-e * e) * 0.85;
    let foam = max(wash, arm) * fade;
    // Ripples inside the V, fading past its arms.
    let ripple = sin(best * 14.0 - age * 7.0) * exp(-max(best - half, 0.0) / 0.3) * fade * 0.06;
    return Wake(foam, ripple, away, back, best);
}

fn is_part(id: u32) -> bool {
    for (var k = 0u; k < params.pick.w; k++) {
        if params.parts[k / 4u][k % 4u] == id {
            return true;
        }
    }
    return false;
}

fn world_at(px: vec2<f32>, z: f32, size: vec2<f32>) -> vec3<f32> {
    let ndc = vec4<f32>(px.x / size.x * 2.0 - 1.0, 1.0 - px.y / size.y * 2.0, z, 1.0);
    let h = params.unclip * ndc;
    return h.xyz / h.w;
}

fn schlick(c: f32) -> f32 {
    let m = 1.0 - c;
    return 0.02 + 0.98 * m * m * m * m * m;
}

struct Shaded {
    @location(0) color: vec4<f32>,
    // The mirror's lookup alone, before any mix (view3d's `reflection` target).
    @location(1) reflection: vec4<f32>,
    // #268: the foam's share mixed in, the steep waves', the wake's and the shore's together
    // (view3d's `foam` target).
    @location(2) foam: f32,
};

// What a pixel of water shades to, with #968's shaded normal (view3d's `normal` target, which
// `normal_fs` writes in a pass of its own: beside the other targets it passes a sample's 32 bytes).
struct Pixel {
    color: vec4<f32>,
    reflection: vec4<f32>,
    foam: f32,
    normal: vec3<f32>,
    hit: vec4<f32>,
};

struct Lit {
    color: vec3<f32>,
    mirrored: vec3<f32>,
    foam: f32,
    normal: vec3<f32>,
    hit: vec4<f32>,
};

fn sloped() -> bool {
    return (params.ground_dims.w & 1u) != 0u;
}

fn ground_y(c: i32, r: i32) -> f32 {
    let n = vec2<i32>(params.ground_dims.xy) - 1;
    return textureLoad(ground, clamp(vec2<i32>(c, r), vec2<i32>(0), n), 0).r;
}

fn ground_point(c: i32, r: i32) -> vec3<f32> {
    let g = params.ground[0];
    return vec3<f32>(g.x + f32(c) * g.z, ground_y(c, r), g.y + f32(r) * g.w);
}

fn ground_at(x: vec2<f32>) -> f32 {
    let g = params.ground[0];
    let n = vec2<f32>(params.ground_dims.xy) - 2.0;
    let u = (x - g.xy) / g.zw;
    let cell = clamp(floor(u), vec2<f32>(0.0), n);
    let f = clamp(u - cell, vec2<f32>(0.0), vec2<f32>(1.0));
    let c = vec2<i32>(cell);
    let h00 = ground_y(c.x, c.y);
    let h10 = ground_y(c.x + 1, c.y);
    let h01 = ground_y(c.x, c.y + 1);
    let h11 = ground_y(c.x + 1, c.y + 1);
    if f.x + f.y <= 1.0 {
        return h00 + f.x * (h10 - h00) + f.y * (h01 - h00);
    }
    return h11 + (1.0 - f.x) * (h01 - h11) + (1.0 - f.y) * (h10 - h11);
}

fn meet(o: vec3<f32>, d: vec3<f32>, a: vec3<f32>, b: vec3<f32>, c: vec3<f32>) -> f32 {
    let e1 = b - a;
    let e2 = c - a;
    let q = cross(d, e2);
    let det = dot(e1, q);
    if abs(det) < 1e-12 {
        return -1.0;
    }
    let s = o - a;
    let u = dot(s, q) / det;
    let r = cross(s, e1);
    let v = dot(d, r) / det;
    if u < -1e-5 || v < -1e-5 || u + v > 1.0 + 1e-5 {
        return -1.0;
    }
    return dot(e2, r) / det;
}

fn walk(o: vec3<f32>, d: vec3<f32>) -> vec4<f32> {
    let g = params.ground[0];
    let last = vec2<i32>(params.ground_dims.xy) - 2;
    let u = (o.xz - g.xy) / g.zw;
    let du = d.xz / g.zw;
    var cell = vec2<i32>(floor(u));
    if any(cell < vec2<i32>(0)) || any(cell > last) {
        return vec4<f32>(0.0);
    }
    let stride = vec2<i32>(select(vec2<f32>(-1.0), vec2<f32>(1.0), du >= vec2<f32>(0.0)));
    let edge = vec2<f32>(cell) + select(vec2<f32>(0.0), vec2<f32>(1.0), du >= vec2<f32>(0.0));
    let safe = select(du, vec2<f32>(1e-30), abs(du) < vec2<f32>(1e-30));
    var next = select((edge - u) / safe, vec2<f32>(1e30), abs(du) < vec2<f32>(1e-30));
    let delta = select(1.0 / abs(safe), vec2<f32>(1e30), abs(du) < vec2<f32>(1e-30));
    var enter = 0.0;
    for (var k = 0u; k < params.ground_dims.z; k++) {
        if d.y > 0.0 && o.y + enter * d.y > params.ground[1].y {
            break;
        }
        let p00 = ground_point(cell.x, cell.y);
        let p01 = ground_point(cell.x, cell.y + 1);
        let p10 = ground_point(cell.x + 1, cell.y);
        let p11 = ground_point(cell.x + 1, cell.y + 1);
        var t = 1e30;
        let t0 = meet(o, d, p00, p01, p10);
        if t0 > 1e-4 {
            t = t0;
        }
        let t1 = meet(o, d, p01, p11, p10);
        if t1 > 1e-4 {
            t = min(t, t1);
        }
        if t < 1e30 {
            return vec4<f32>(o + t * d, 1.0);
        }
        if next.x < next.y {
            enter = next.x;
            next.x += delta.x;
            cell.x += stride.x;
        } else {
            enter = next.y;
            next.y += delta.y;
            cell.y += stride.y;
        }
        if any(cell < vec2<i32>(0)) || any(cell > last) {
            break;
        }
    }
    return vec4<f32>(0.0);
}

fn face_at(px: vec2<i32>, s: i32) -> vec3<f32> {
    var n = vec3<f32>(0.0);
    for (var k = 0; k < SAMPLES; k++) {
        if s < 0 || k == s {
            let f = textureLoad(faces_ms, px, k).xy;
            n += vec3<f32>(f.x, sqrt(max(1.0 - dot(f, f), 0.0)), f.y);
        }
    }
    return normalize(n);
}

fn screen_of(x: vec3<f32>, size: vec2<f32>) -> vec3<f32> {
    let h = params.clip * vec4<f32>(x, 1.0);
    let ndc = h.xyz / h.w;
    return vec3<f32>((ndc.x + 1.0) * 0.5 * size.x, (1.0 - ndc.y) * 0.5 * size.y, select(-1.0, ndc.z, h.w > 0.0));
}

// The rest point under a point x on the surface: the horizontal map inverted by one fixed-point
// step, off by about s k A times the move (a few cm), which only shifts where it's read.
fn rest_of(x: vec2<f32>, t: f32, scale: f32) -> vec2<f32> {
    return x - waves_scaled(x, t, scale).offset.xz;
}

// Whether the points the pixel's centre ray meets at depths a and b lie further apart than one
// smooth surface spans across a pixel, a span that grows as the view grazes it: one crest standing
// in front of the water behind it, or the water's edge (a depth with no point is apart from all).
fn apart(xy: vec2<f32>, a: f32, b: f32, size: vec2<f32>) -> bool {
    let pa = world_at(xy, a, size);
    let da = distance(pa, params.eye.xyz);
    let db = distance(world_at(xy, b, size), params.eye.xyz);
    let grazing = max(abs(normalize(params.eye.xyz - pa).y), 1e-3);
    let across = distance(world_at(xy + vec2<f32>(0.0, 1.0), a, size), pa) / max(da, 1e-6);
    return !(abs(da - db) <= min(da, db) * (0.1 + across / grazing));
}

@fragment
fn shade_fs(@builtin(position) at: vec4<f32>) -> Shaded {
    let p = pixel(at, true);
    return Shaded(p.color, p.reflection, p.foam);
}

// #968: the shaded normal alone, world space.
@fragment
fn normal_fs(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> {
    return vec4<f32>(pixel(at, false).normal, 0.0);
}

@fragment
fn hit_fs(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> {
    return pixel(at, false).hit;
}

// The pixel's water; `keep` is whether the planted foam keeps its running value from this look.
fn pixel(at: vec4<f32>, keep: bool) -> Pixel {
    let px = vec2<i32>(at.xy);
    let size = vec2<f32>(textureDimensions(ids));
    let resolved = is_part(textureLoad(ids, px, 0).r);
    // The resolved depth (its first covered sample's) and the last sample's: where they agree, the
    // pixel sees one surface and the resolve's ID speaks for every sample.
    let centre = textureLoad(depth, px, 0);
    var z: array<f32, 4>;
    let other = textureLoad(depth_ms, px, SAMPLES - 1);
    var wet = array<bool, 4>(resolved, resolved, resolved, resolved);
    var count = select(0, SAMPLES, resolved);
    var step = false;
    if others_at(px) != 0u || (centre != other && apart(at.xy, centre, other, size)) {
        // Whether the water covers each sample, its depth, and the nearest and furthest of those.
        count = 0;
        var lo = 1e30;
        var hi = -1e30;
        for (var s = 0; s < SAMPLES; s++) {
            wet[s] = wet_at(px, s);
            z[s] = textureLoad(depth_ms, px, s);
            if wet[s] {
                lo = min(lo, z[s]);
                hi = max(hi, z[s]);
                count += 1;
            }
        }
        step = count > 1 && hi > lo && apart(at.xy, lo, hi, size);
    }
    if count == 0 {
        discard;
    }
    // Inside one stretch of water, one look at the resolved depth; on an edge of the water, or
    // where one crest stands in front of the water behind it, each sample on its own, the bed
    // where the water doesn't cover it.
    let edge = count < SAMPLES || step;
    let looks = select(1, SAMPLES, edge);
    var sum = vec3<f32>(0.0);
    var foamed = 0.0;
    var normals = vec3<f32>(0.0);
    var mirrored = vec3<f32>(0.0);
    var hit = vec4<f32>(0.0);
    var looked = false;
    for (var s = 0; s < looks; s++) {
        if !wet[s] {
            sum += bed_layers(px, s)[0].light;
            continue;
        }
        let lit = shade(at.xy, select(centre, z[s], edge), size, keep, select(-1, s, edge));
        sum += lit.color;
        foamed += lit.foam;
        normals += lit.normal;
        // The `reflection` target keeps the lookup of the sample the resolve chose.
        if !looked {
            mirrored = lit.mirrored;
            hit = lit.hit;
            looked = true;
        }
    }
    let color = sum / f32(looks);
    // The `reflection` target holds a lookup only where the resolved ID is the water's.
    let reflection = select(vec4<f32>(0.0), vec4<f32>(mirrored, 1.0), resolved);
    return Pixel(vec4<f32>(color, 1.0), reflection, foamed / f32(looks), normalize(normals), select(vec4<f32>(0.0), hit, resolved));
}

fn others_at(px: vec2<i32>) -> u32 {
    if RESOLVED_BED {
        return 0u;
    }
    return u32(textureLoad(bed_color, px, 0).a);
}

struct Layer {
    light: vec3<f32>,
    part: f32,
    z: f32,
};

fn wet_at(px: vec2<i32>, s: i32) -> bool {
    let id = textureLoad(ids_ms, px, s).xy;
    return is_part(id.x | (id.y << 16u));
}

fn sample_lights(px: vec2<i32>) -> array<vec3<f32>, 4> {
    var lights: array<vec3<f32>, 4>;
    var sum = vec3<f32>(0.0);
    for (var s = 0; s < SAMPLES; s++) {
        lights[s] = textureLoad(color_ms, px, s).rgb;
        sum += lights[s];
    }
    let mean = select(sum / f32(SAMPLES), lights[0], FIRST_SAMPLE);
    let now = textureLoad(bed_color, px, 0).rgb;
    let kept = min(now / max(mean, vec3<f32>(1e-6)), vec3<f32>(1.0));
    let added = max(now - mean, vec3<f32>(0.0));
    for (var s = 0; s < SAMPLES; s++) {
        lights[s] = lights[s] * kept + added;
    }
    return lights;
}

fn bed_layers(px: vec2<i32>, which: i32) -> array<Layer, 2> {
    let light = textureLoad(bed_color, px, 0).rgb;
    let z = textureLoad(bed_depth, px, 0).rg;
    let others = others_at(px);
    if others == 0u {
        return array<Layer, 2>(Layer(light, 1.0, z.x), Layer(light, 0.0, z.y));
    }
    var lights = sample_lights(px);
    if which >= 0 {
        return array<Layer, 2>(Layer(lights[which], 1.0, select(z.x, z.y, ((others >> u32(which)) & 1u) != 0u)), Layer(light, 0.0, z.y));
    }
    var sums = array<vec3<f32>, 2>(vec3<f32>(0.0), vec3<f32>(0.0));
    var counts = vec2<f32>(0.0);
    for (var s = 0; s < SAMPLES; s++) {
        if !wet_at(px, s) {
            continue;
        }
        let k = (others >> u32(s)) & 1u;
        sums[k] += lights[s];
        counts[k] += 1.0;
    }
    let covered = max(counts.x + counts.y, 1.0);
    return array<Layer, 2>(
        Layer(sums[0] / max(counts.x, 1.0), counts.x / covered, z.x),
        Layer(sums[1] / max(counts.y, 1.0), counts.y / covered, z.y),
    );
}

fn above_through(layer: Layer, p: vec3<f32>) -> vec3<f32> {
    if !open_beyond(layer.z) || params.above.w <= 0.5 {
        return layer.light;
    }
    let seen = select(exp(-distance(p, params.eye.xyz) / params.absorption.w), 1.0, params.under.z > 0.5);
    return mix(params.absorption.rgb * params.ambient.rgb, params.above.rgb, seen);
}

fn open_beyond(z: f32) -> bool {
    return select(z >= 1.0, z <= 0.0, params.pick.y == 1u);
}

struct Foot {
    outward: vec2<f32>,
    upright: f32,
    lift: f32,
    straight: vec2<f32>,
};

fn height_out(p: vec3<f32>) -> f32 {
    return (p.y - params.under.w) * (1.0 - 2.0 * params.under.x);
}

fn foot_at(p: vec3<f32>, below: vec3<f32>) -> Foot {
    let out = vec2<f32>(normalize(params.unclip[0].xyz).y, -normalize(params.unclip[1].xyz).y) * (1.0 - 2.0 * params.under.x);
    let upright = length(out);
    let outward = out / max(upright, 1e-9);
    let lift = max(height_out(p) * upright / distance(p, below), 0.0);
    return Foot(outward, upright, lift, -2.0 * lift * outward);
}

fn rise_of(at: vec2<f32>, z: f32, size: vec2<f32>, foot: Foot) -> f32 {
    let item = world_at(at, z, size);
    return height_out(item) * foot.upright / distance(item, world_at(at + vec2<f32>(0.0, 1.0), z, size));
}

fn within_foot(xy: vec2<f32>, shift: vec2<f32>, foot: Foot, size: vec2<f32>) -> vec2<f32> {
    let far = length(shift);
    let reach = far + foot.lift;
    let at = clamp(xy + reach * foot.outward, vec2<f32>(0.5), size - 0.5);
    let id = textureLoad(ids, vec2<i32>(at), 0).r;
    if id == 0u || is_part(id) {
        return shift;
    }
    let rise = rise_of(at, textureLoad(depth, vec2<i32>(at), 0), size, foot);
    let below = reach - rise;
    if rise <= 0.0 || below >= far || below < -foot.lift - 1.0 {
        return shift;
    }
    return select(shift * (below / far), foot.straight, below <= 0.0);
}

fn rises_from_the_water(under: vec2<f32>, foot: Foot, size: vec2<f32>, reach: f32) -> bool {
    let at = under + foot.lift * foot.outward;
    let seen = textureGather(0, ids, nearest, at / size);
    if all(seen == vec4<u32>(seen.x)) && (seen.x == 0u || is_part(seen.x)) {
        return false;
    }
    let z = textureGather(depth, nearest, at / size);
    var corners = array<vec2<f32>, 4>(vec2<f32>(-0.5, 0.5), vec2<f32>(0.5, 0.5), vec2<f32>(0.5, -0.5), vec2<f32>(-0.5, -0.5));
    for (var k = 0; k < 4; k++) {
        if seen[k] == 0u || is_part(seen[k]) {
            continue;
        }
        let rise = rise_of(at + corners[k], z[k], size, foot);
        if rise > foot.lift && rise <= foot.lift + reach {
            return true;
        }
    }
    return false;
}

struct Mirrored {
    light: vec3<f32>,
    share: f32,
};

fn mirrored_at(xy: vec2<f32>, shift: vec2<f32>, foot: Foot, size: vec2<f32>) -> Mirrored {
    let at = xy + shift;
    let uv = vec2<f32>(params.look.z - at.x / size.x, at.y / size.y);
    let texels = vec2<f32>(textureDimensions(picture));
    let corner = floor(uv * texels - 0.5);
    var covered = 0u;
    for (var k = 0; k < 4; k++) {
        let centre = (corner + vec2<f32>(f32(k & 1), f32(k >> 1)) + 0.5) / texels;
        let under = vec2<f32>(params.look.z - centre.x, centre.y) * size;
        covered |= select(0u, 1u << u32(k), rises_from_the_water(under, foot, size, length(shift) + 4.0));
    }
    let light = textureSampleLevel(picture, filtered, uv, 0.0).rgb;
    if covered == 0u {
        return Mirrored(light, 1.0);
    }
    let f = uv * texels - 0.5 - corner;
    var sum = vec3<f32>(0.0);
    var share = 0.0;
    for (var k = 0; k < 4; k++) {
        if ((covered >> u32(k)) & 1u) == 0u {
            let step = vec2<f32>(f32(k & 1), f32(k >> 1));
            let near = mix(1.0 - f, f, step);
            let texel = clamp(vec2<i32>(corner + step), vec2<i32>(0), vec2<i32>(texels) - 1);
            sum += textureLoad(picture, texel, 0).rgb * near.x * near.y;
            share += near.x * near.y;
        }
    }
    return Mirrored(select(light, sum / max(share, 1e-6), share > 0.0), share);
}

fn share_behind(z: f32, bent: vec2<i32>, p: vec3<f32>, rest: vec2<f32>, w: Waved, t: f32, scale: f32, facing: f32, size: vec2<f32>) -> f32 {
    var d = 1e30;
    if sloped() {
        d = max(p.y - ground_at(p.xz), 0.0) / max(facing, 0.05);
    } else if !open_beyond(z) {
        let q = world_at(vec2<f32>(bent) + 0.5, z, size);
        let level = p.y - w.offset.y;
        if q.y <= level + waves_scaled(rest_of(q.xz, t, scale), t, scale).offset.y {
            d = length(q - p);
        }
    }
    return exp(-d / params.absorption.w);
}

// The water at the point on the pixel's centre ray at depth z: the bed tinted through it, the
// mirror's picture, and foam.
fn shade(xy: vec2<f32>, z: f32, size: vec2<f32>, keep: bool, which: i32) -> Lit {
    let t = params.eye.w;
    let px = vec2<i32>(xy);
    let p = world_at(xy, z, size);
    let v = normalize(params.eye.xyz - p);
    // #3034: in a frame under water the eye sees the surface from below.
    let under = params.under.x > 0.5;
    let facing = select(v.y, -v.y, under);
    // #268: the shore's field here, read once: the calm it scales the waves by, its foam band
    // and its shade.
    var shore = Shore(1e30, 1e30);
    if params.shore[2].w > 0.5 {
        shore = shore_at(p.xz);
    }
    let scale = calm(shore.d);
    let rest = rest_of(p.xz, t, scale);
    let w = waves_scaled(rest, t, scale);
    var n = normalize(cross(w.tz, w.tx));
    // Ripples, rain and the wake bend the normal by their slopes.
    var slope = vec2<f32>(0.0);
    // #968: on flowing water the ripples ride the flow's two phases instead of the wind.
    let ph = phases(rest, t);
    if params.counts.z > 0.0 {
        if params.flow_dims.z == 1u {
            let g0 = noise_grad((rest - ph.o0) / params.counts.y);
            let g1 = noise_grad((rest - ph.o1) / params.counts.y);
            slope += (g0 * ph.w0 + g1 * (1.0 - ph.w0)) * params.counts.z * 0.5;
        } else {
            slope += noise_grad((rest - params.drift.xy * t) / params.counts.y) * params.counts.z * 0.5;
        }
    }
    // How much water one pixel spans across the view here, and along it as the view grazes the
    // surface.
    let span = distance(world_at(xy + vec2<f32>(0.0, 1.0), z, size), p);
    let foot = span / max(facing, 0.02);
    // Where a pixel spans more than five rings' widths a ring only sparkles: rain fades out
    // between five and ten.
    let rainy = clamp((10.0 * RING_WIDTH - foot) / (5.0 * RING_WIDTH), 0.0, 1.0);
    if rainy > 0.0 {
        slope += (rain(rest, t) + touched(rest)) * rainy;
    }
    let wk = wake(rest);
    slope += wk.ripple * wk.away;
    if sloped() {
        n = face_at(px, which);
    }
    n = normalize(n - vec3<f32>(slope.x, 0.0, slope.y));

    // The mirror's lookup, moved along the bent normal by up to `distort` px; the bed's, bent as
    // far the other way, where the water covers that pixel too.
    var shift = vec2<f32>(n.x, n.z) * params.look.x;
    let l = length(shift);
    if l > params.look.x {
        shift = shift * (params.look.x / l);
    }
    // The bed behind: its color, and its distance from here along the view. A bed point above the
    // surface (an item standing behind a crest) is air the ray reached after leaving the water,
    // so the crest hides it as deep water would; open sky behind needs no bent lookup.
    var bent = px;
    var zb = textureLoad(bed_depth, px, 0).r;
    var far = select(zb >= 1.0, zb <= 0.0, params.pick.y == 1u);
    if !far {
        let to = clamp(px - vec2<i32>(round(shift)), vec2<i32>(0), vec2<i32>(size) - 1);
        if is_part(textureLoad(ids, to, 0).r) {
            bent = to;
            zb = textureLoad(bed_depth, bent, 0).r;
            far = select(zb >= 1.0, zb <= 0.0, params.pick.y == 1u);
        }
    }
    let below = textureLoad(bed_color, bent, 0).rgb;
    var d = 1e30;
    if sloped() {
        d = max(p.y - ground_at(p.xz), 0.0) / max(facing, 0.05);
    } else if !far {
        let q = world_at(vec2<f32>(bent) + 0.5, zb, size);
        let level = p.y - w.offset.y;
        if q.y <= level + waves_scaled(rest_of(q.xz, t, scale), t, scale).offset.y {
            d = length(q - p);
        }
    }
    let share = exp(-d / params.absorption.w);
    let transmitted = below * share + params.absorption.rgb * params.ambient.rgb * (1.0 - share);

    var reflected = Mirrored(vec3<f32>(0.0), 1.0);
    if params.look.w > 0.0 && (under || !sloped()) {
        let base = foot_at(p, world_at(xy + vec2<f32>(0.0, 1.0), z, size));
        reflected = mirrored_at(xy, within_foot(xy, shift, base, size), base, size);
        if reflected.share == 0.0 {
            reflected = mirrored_at(xy, base.straight, base, size);
        }
    }
    let lookup = xy + shift;
    let uv = vec2<f32>(params.look.z - lookup.x / size.x, lookup.y / size.y);
    var mirrored = textureSampleLevel(picture, filtered, uv, 0.0).rgb;
    var shown = reflected.light;
    var f = schlick(clamp(dot(n, v), 0.0, 1.0)) * params.look.w;
    var hit = vec4<f32>(0.0);
    if sloped() && !under {
        var o = p;
        var m = n;
        if (params.ground_dims.w & 2u) != 0u {
            let e = params.eye.xyz;
            o = e + (p - e) * ((params.ground[1].x - e.y) / min(p.y - e.y, -1e-6));
            m = vec3<f32>(0.0, 1.0, 0.0);
        }
        let r = reflect(-v, m);
        hit = walk(o, r);
        let sky = mix(params.sky[1].rgb, params.sky[0].rgb, sqrt(max(r.y, 0.0)));
        mirrored = sky;
        if hit.w > 0.5 {
            mirrored = below;
            let s = screen_of(hit.xyz, size);
            if s.z >= 0.0 && all(s.xy >= vec2<f32>(0.0)) && all(s.xy < size) {
                mirrored = textureLoad(bed_color, vec2<i32>(s.xy), 0).rgb;
            }
        }
        shown = mirrored;
        f = schlick(clamp(dot(m, v), 0.0, 1.0));
    }
    var color = mix(transmitted, shown, f);
    var layers: array<Layer, 2>;
    let split = others_at(bent) != 0u;
    if split {
        layers = bed_layers(bent, select(-1, which, all(bent == px)));
        var through = array<vec3<f32>, 2>(vec3<f32>(0.0), vec3<f32>(0.0));
        for (var k = 0; k < 2; k++) {
            let left = share_behind(layers[k].z, bent, p, rest, w, t, scale, facing, size);
            through[k] = layers[k].light * left + params.absorption.rgb * params.ambient.rgb * (1.0 - left);
        }
        color = mix(mix(through[0], through[1], layers[1].part), shown, f);
    }
    if under {
        // #3034: light crosses the surface only inside a cone of asin(1 ÷ ior) about the bent
        // normal. Inside it the surface shows what is above it as the frame drew it, dimmed
        // already by the water the eye sees it through; where nothing stands and no sky's pass
        // drew, the ground, dimmed over the distance to the surface. Outside it the surface
        // mirrors what is below it, and deep water's color fills what the mirror leaves.
        let filled = params.absorption.rgb * params.ambient.rgb;
        let cosine = dot(n, v);
        if (1.0 - cosine * cosine) * params.under.y * params.under.y < 1.0 {
            color = below;
            if far && params.above.w > 0.5 {
                let seen = select(exp(-distance(p, params.eye.xyz) / params.absorption.w), 1.0, params.under.z > 0.5);
                color = mix(filled, params.above.rgb, seen);
            }
            if split {
                color = mix(above_through(layers[0], p), above_through(layers[1], p), layers[1].part);
            }
        } else {
            color = mix(filled, shown, params.look.w);
        }
    }

    // Foam where the waves grow steep past the threshold and along the wake, in patches.
    var cause = 0.0;
    if params.look.y < 1.0 {
        cause = smoothstep(params.look.y, min(params.look.y + 0.15, 1.0), w.steep);
    }
    var foam = 0.0;
    // The span foam's texture is filtered by, its stretch along the view capped.
    let pixel = span / max(facing, 0.3);
    if cause > 0.0 {
        foam = foam_cover(cause, flowing_texture(rest, pixel, ph));
    }
    if params.flow_dims.z == 1u && params.flow[1].x >= 0.0 {
        // #968: foam covers the water where the flow runs faster than foam's speed, its edge
        // frayed and its body mottled by foam's texture riding the flow. The fray moves the edge
        // by at most 0.04 m/s and the ramp spans 0.06 either side, so water 0.1 m/s slower than
        // foam's speed stays clear and water 0.1 m/s faster is covered.
        // Water slower than foam's speed by more than the fray and the ramp reach takes none, so
        // its streaks aren't read.
        let speed = length(ph.v);
        if speed > params.flow[1].x - 0.1 {
            let tex = streaks(rest, pixel, ph, ph.v);
            let fast = smoothstep(params.flow[1].x - 0.06, params.flow[1].x + 0.06, speed + 0.08 * (tex - 0.5));
            foam = max(foam, fast * (0.7 + 0.3 * tex));
        }
    }
    if wk.foam > 0.0 {
        // The wake's foam streaks along its path: its texture stretched that way.
        foam = max(foam, foam_cover(wk.foam, foam_texture(vec2<f32>(wk.back * 0.5, wk.out * 3.0), pixel * 3.0)));
    }
    if params.shore[2].w > 0.5 && shore.d < params.shore[1].x {
        // #268: the shore's band, drifting with the ripples: dense to 0.82 of its width, its
        // outer edge frayed by foam's texture between 0.9 and 1 of the width, its body mottled
        // by that texture; seeded noise clears about `breakup` of it in soft holes a few
        // decimetres across, and nothing adds foam past the width.
        let width = params.shore[1].x;
        let q = rest - params.drift.xy * t;
        let tex = foam_texture(q, pixel);
        var band = (1.0 - smoothstep(0.82 * width, width * (0.9 + 0.1 * tex), shore.d)) * (0.8 + 0.2 * tex);
        let breakup = params.shore[1].z;
        if breakup > 0.0 {
            let n = clamp((0.6 * noise(q * 3.1, 0x73u) + 0.4 * noise(q * 7.9, 0x74u) - 0.5) * 2.6 + 0.5, 0.0, 1.0);
            band *= smoothstep(breakup - 0.12, breakup + 0.12, n);
        }
        foam = max(foam, band * params.shore[1].y);
    }
    if params.wake.w > 0.5 && keep {
        // The planted foam keeps a running value from frame to frame.
        let k = u32(px.x) % 1024u;
        kept[k] = kept[k] * 0.9 + foam;
        foam = min(kept[k], 1.0);
    }
    let lit = params.sun.w * max(dot(n, params.sun.xyz), 0.0) + dot(params.ambient.rgb, vec3<f32>(1.0 / 3.0));
    color = mix(color, vec3<f32>(0.88, 0.91, 0.93) * lit, foam);
    // #268: water an item of the shore covers from above darkens by `shade`, over a pixel's span
    // inside the footprint's edge and never outside it.
    if params.shore[2].w > 0.5 && shore.c < 0.0 {
        let cover = 1.0 - smoothstep(-max(span, 1e-4), 0.0, shore.c);
        color *= 1.0 - params.shore[1].w * cover;
    }
    return Lit(color, mirrored, foam, n, hit);
}

struct Bed {
    @location(0) color: vec4<f32>,
    @location(1) depth: vec2<f32>,
};

@group(0) @binding(15) var bed_source: texture_depth_2d;
@group(0) @binding(16) var bed_light: texture_2d<f32>;

@fragment
fn bed_fs(@builtin(position) at: vec4<f32>) -> Bed {
    let px = vec2<i32>(at.xy);
    let size = vec2<f32>(textureDimensions(bed_source));
    let light = textureLoad(bed_light, px, 0).rgb;
    let z = textureLoad(bed_source, px, 0);
    var seen: array<vec2<u32>, 4>;
    var depths: array<f32, 4>;
    var same = true;
    var lo = 1e30;
    var hi = -1e30;
    for (var s = 0; s < SAMPLES; s++) {
        seen[s] = textureLoad(ids_ms, px, s).xy;
        depths[s] = textureLoad(depth_ms, px, s);
        same = same && all(seen[s] == seen[0]);
        lo = min(lo, depths[s]);
        hi = max(hi, depths[s]);
    }
    var others = 0u;
    var rest = z;
    if !same || (lo != hi && apart(at.xy, lo, hi, size)) {
        var first = 0;
        for (var s = SAMPLES - 1; s >= 0 && !FIRST_SAMPLE; s--) {
            if any(seen[s] != vec2<u32>(0u)) {
                first = s;
            }
        }
        for (var s = 0; s < SAMPLES && z == depths[first]; s++) {
            if any(seen[s] != seen[first]) || (depths[s] != depths[first] && apart(at.xy, depths[first], depths[s], size)) {
                let further = select(depths[s] > rest, depths[s] < rest, params.pick.y == 1u);
                rest = select(rest, depths[s], others == 0u || further);
                others |= 1u << u32(s);
            }
        }
    }
    return Bed(vec4<f32>(light, f32(others)), vec2<f32>(z, rest));
}
