struct Stamp {
    pos: vec3<f32>,
    radius: f32,
    shape: u32,
    seed: u32,
    pad: vec2<u32>,
}

struct Shape {
    keys: array<vec4<f32>, 4>,
    count: u32,
    metres: u32,
    lobes: f32,
    stretch: f32,
    drip_len: f32,
    drip_secs: f32,
    specks: u32,
    pad: u32,
}

struct Chart {
    corner: vec4<f32>,
    u: vec4<f32>,
    v: vec4<f32>,
    rect: vec4<u32>,
}

struct Work {
    stamp: u32,
    chart: u32,
    age: f32,
    word: u32,
    rect: vec4<u32>,
    slot: u32,
    pad0: u32,
    tile: vec2<u32>,
    pad1: vec4<u32>,
}

struct Params {
    size: u32,
    mode: u32,
    feather: f32,
    count: u32,
}

@group(0) @binding(0) var<storage, read_write> keys: array<atomic<u32>>;
@group(0) @binding(1) var<storage, read> stamps: array<Stamp>;
@group(0) @binding(2) var<storage, read> shapes: array<Shape>;
@group(0) @binding(3) var<storage, read> charts: array<Chart>;
@group(0) @binding(4) var<storage, read> works: array<Work>;
@group(0) @binding(5) var<uniform> params: Params;
@group(0) @binding(6) var<storage, read_write> tiles: array<atomic<u32>>;

const TILE: u32 = 64u;
const ROW: u32 = 65535u;
const DRIP_WIDTH: f32 = 0.22;
const SPECK_RING: f32 = 1.3;
const SPECK_SIZE: f32 = 0.2;
const DRIP_GROWS: f32 = 0.12;
const SPECK_GROWS: f32 = 0.08;

fn grown(age: f32, span: f32) -> f32 {
    return select(age / span, 1.0, age >= span);
}

fn key_at(s: Shape, k: u32) -> vec2<f32> {
    let pair = s.keys[k / 2u];
    if (k % 2u) == 0u {
        return pair.xy;
    }
    return pair.zw;
}

fn radius_at(s: Shape, age: f32) -> f32 {
    let first = key_at(s, 0u);
    if age <= first.x {
        return first.y;
    }
    for (var k = 1u; k < s.count; k++) {
        let a = key_at(s, k - 1u);
        let b = key_at(s, k);
        if age < b.x {
            return a.y + (b.y - a.y) * ((age - a.x) / (b.x - a.x));
        }
    }
    return key_at(s, s.count - 1u).y;
}

fn hash(x: u32) -> u32 {
    var h = x * 747796405u + 2891336453u;
    h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
    return (h >> 22u) ^ h;
}

fn unit(x: u32) -> f32 {
    return f32(hash(x) & 0xffffu) / 65535.0;
}

fn direction(seed: u32) -> vec3<f32> {
    let z = unit(seed) * 2.0 - 1.0;
    let a = unit(seed ^ 0x9e3779b9u) * 6.2831853;
    let r = sqrt(max(1.0 - z * z, 0.0));
    return vec3<f32>(r * cos(a), z, r * sin(a));
}

fn edge(reach: f32, d: f32) -> f32 {
    return clamp((reach - d) / params.feather + 0.5, 0.0, 1.0);
}

fn coverage(st: Stamp, sh: Shape, age: f32, p: vec3<f32>) -> f32 {
    let scale = select(st.radius, 1.0, sh.metres == 1u);
    let r = radius_at(sh, age) * scale;
    let d3 = p - st.pos;
    var d = length(d3);
    if sh.stretch > 1.0 {
        let along = dot(d3, direction(st.seed));
        let squeeze = 1.0 - 1.0 / (sh.stretch * sh.stretch);
        d = sqrt(max(dot(d3, d3) - squeeze * along * along, 0.0));
    }
    var w = 0.0;
    if sh.lobes > 0.0 && d > 0.0 {
        let u = d3 / length(d3);
        let ph = unit(st.seed ^ 0x51ed27u) * 6.2831853;
        let pz = unit(st.seed ^ 0x2545f491u) * 6.2831853;
        w = sin(5.0 * u.x + 3.0 * u.y + ph) * cos(4.0 * u.z - 2.0 * u.y + pz);
    }
    var c = edge(r * (1.0 + sh.lobes * w), d);
    if sh.drip_secs > 0.0 {
        let len = st.radius * sh.drip_len * grown(age, sh.drip_secs);
        let down = clamp(-d3.y, 0.0, len);
        let off = d3 + vec3<f32>(0.0, down, 0.0);
        let width = st.radius * DRIP_WIDTH * grown(age, DRIP_GROWS);
        c = max(c, edge(width, length(off)));
    }
    for (var k = 0u; k < sh.specks; k++) {
        let s = hash(st.seed + k * 7919u);
        let at = st.pos + direction(s) * (st.radius * SPECK_RING * (0.6 + 0.4 * unit(s ^ 0xabcdu)));
        let size = st.radius * SPECK_SIZE * grown(age, SPECK_GROWS);
        c = max(c, edge(size, length(p - at)));
    }
    return c;
}

fn coded(c: f32) -> u32 {
    return u32(round(c * 255.0));
}

@compute @workgroup_size(8, 8)
fn fold(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_id) local: vec3<u32>) {
    let index = group.y * ROW + group.x;
    if index >= params.count {
        return;
    }
    let w = works[index];
    let st = stamps[w.stamp];
    let sh = shapes[st.shape];
    let ch = charts[w.chart];
    for (var y = w.rect.y + local.y; y < w.rect.w; y += 8u) {
        for (var x = w.rect.x + local.x; x < w.rect.z; x += 8u) {
            let p = ch.corner.xyz + (f32(x - ch.rect.x) + 0.5) * ch.u.xyz + (f32(y - ch.rect.y) + 0.5) * ch.v.xyz;
            let c = coverage(st, sh, w.age, p);
            if c <= 0.5 {
                continue;
            }
            var q = coded(c);
            if w.slot > 0u {
                let at = (w.slot - 1u) * TILE * TILE + (y - w.tile.y) * TILE + (x - w.tile.x);
                atomicMax(&tiles[at], (w.word << 8u) | q);
                continue;
            }
            let at = y * params.size + x;
            if params.mode == 1u {
                let old = atomicLoad(&keys[at]);
                if (old >> 8u) == w.word {
                    let a = f32(old & 255u) / 255.0;
                    q = coded(1.0 - (1.0 - a) * (1.0 - c));
                }
            }
            if params.mode == 2u {
                atomicMax(&keys[at], (q << 24u) | w.word);
            } else {
                atomicMax(&keys[at], (w.word << 8u) | q);
            }
        }
    }
}

@compute @workgroup_size(64)
fn copy_tiles(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_id) local: vec3<u32>) {
    let index = group.y * ROW + group.x;
    if index >= params.count {
        return;
    }
    let w = works[index];
    let y = w.tile.y + local.x;
    for (var x = 0u; x < TILE; x++) {
        let held = atomicLoad(&keys[y * params.size + w.tile.x + x]);
        atomicStore(&tiles[(w.slot - 1u) * TILE * TILE + local.x * TILE + x], held);
    }
}
