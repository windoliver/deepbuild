struct U {
    out: vec2<u32>,
    mesh: vec2<u32>,
    window: vec2<u32>,
    margin: vec2<u32>,
    origin: vec2<f32>,
    step: f32,
    every: f32,
    bounds: vec4<f32>,
    centre: vec2<f32>,
    lo: f32,
    per: f32,
    fixed: f32,
    scaled: f32,
    ring: i32,
    points: u32,
    domain: u32,
    down: u32,
    pad: vec2<u32>,
}

struct Point {
    cell: vec2<i32>,
    into: vec2<f32>,
    weight: f32,
    pad: f32,
}

const PAGE: u32 = 0u;
const LAT: u32 = 1u;

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<uniform> ramp: array<vec4<f32>, 256>;
@group(0) @binding(2) var<storage, read> points: array<Point>;
@group(0) @binding(3) var<storage, read_write> laid: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> middle: array<f32>;
@group(0) @binding(5) var<storage, read_write> nodes: array<f32>;
@group(0) @binding(6) var<storage, read> kernels: array<f32>;
@group(0) @binding(7) var<storage, read> rows: array<vec4<u32>>;
@group(0) @binding(8) var<storage, read> mesh: array<vec2<f32>>;
@group(0) @binding(9) var image: texture_storage_2d<rgba8unorm, write>;

fn wide() -> u32 {
    return u.window.x + 2u * u.margin.x;
}

fn tall() -> u32 {
    return u.window.y + 2u * u.margin.y;
}

fn spline(t: f32) -> vec4<f32> {
    let s = 1.0 - t;
    return vec4<f32>(
        s * s * s,
        3.0 * t * t * t - 6.0 * t * t + 4.0,
        3.0 * s * s * s - 6.0 * s * s + 4.0,
        t * t * t,
    ) / 6.0;
}

@compute @workgroup_size(256)
fn clear(@builtin(global_invocation_id) id: vec3<u32>) {
    let at = id.x + id.y * 256u * 256u;
    if (at < wide() * tall()) {
        atomicStore(&laid[at], 0u);
    }
}

@compute @workgroup_size(256)
fn deposit(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x + id.y * 256u * 256u;
    if (k >= u.points) {
        return;
    }
    let p = points[k];
    let corner = vec2<i32>(u.origin) - vec2<i32>(u.margin);
    let along = spline(p.into.x);
    let down = spline(p.into.y);
    let size = vec2<i32>(i32(wide()), i32(tall()));
    let row = p.cell.y - 1 - corner.y;
    if (row <= -4 || row >= size.y) {
        return;
    }
    let turns = select(0, 1, u.ring > 0);
    for (var turn = -turns; turn <= turns; turn += 1) {
        let column = p.cell.x - 1 - corner.x + turn * u.ring;
        if (column <= -4 || column >= size.x) {
            continue;
        }
        for (var j = 0; j < 4; j += 1) {
            let y = row + j;
            if (y < 0 || y >= size.y) {
                continue;
            }
            for (var i = 0; i < 4; i += 1) {
                let x = column + i;
                if (x < 0 || x >= size.x) {
                    continue;
                }
                let share = p.weight * down[j] * along[i] * u.fixed;
                atomicAdd(&laid[u32(y * size.x + x)], u32(share + 0.5));
            }
        }
    }
}

@compute @workgroup_size(8, 8)
fn blur_down(@builtin(global_invocation_id) id: vec3<u32>) {
    let w = wide();
    if (id.x >= w || id.y >= u.window.y) {
        return;
    }
    let y = id.y + u.margin.y;
    var sum = kernels[0] * f32(atomicLoad(&laid[y * w + id.x]));
    for (var k = 1u; k < u.down; k += 1u) {
        let before = atomicLoad(&laid[(y - k) * w + id.x]);
        let after = atomicLoad(&laid[(y + k) * w + id.x]);
        sum += kernels[k] * (f32(before) + f32(after));
    }
    middle[id.y * w + id.x] = sum / u.fixed;
}

@compute @workgroup_size(8, 8)
fn blur_along(@builtin(global_invocation_id) id: vec3<u32>) {
    if (id.x >= u.window.x || id.y >= u.window.y) {
        return;
    }
    let w = wide();
    let row = rows[id.y];
    let x = id.x + u.margin.x;
    let line = id.y * w;
    var sum = kernels[row.x] * middle[line + x];
    for (var k = 1u; k < row.y; k += 1u) {
        var pair = 0.0;
        if (k <= x) {
            pair += middle[line + x - k];
        }
        if (x + k < w) {
            pair += middle[line + x + k];
        }
        sum += kernels[row.x + k] * pair;
    }
    nodes[id.y * u.window.x + id.x] = sum * bitcast<f32>(row.z);
}

fn node(x: i32, y: i32) -> f32 {
    var at = x;
    if (u.ring > 0) {
        at = select(at, at + u.ring, at < 0);
        at = select(at, at - u.ring, at >= i32(u.window.x));
    }
    if (at < 0 || y < 0 || at >= i32(u.window.x) || y >= i32(u.window.y)) {
        return 0.0;
    }
    return nodes[u32(y) * u.window.x + u32(at)];
}

fn density(p: vec2<f32>) -> f32 {
    let cell = floor(p);
    let along = spline(p.x - cell.x);
    let down = spline(p.y - cell.y);
    let first_node = vec2<i32>(cell) - 1;
    var sum = 0.0;
    for (var j = 0; j < 4; j += 1) {
        var line = vec4<f32>(0.0);
        for (var i = 0; i < 4; i += 1) {
            line[i] = node(first_node.x + i, first_node.y + j);
        }
        sum += down[j] * dot(along, line);
    }
    return sum * u.scaled;
}

fn whole(p: vec2<f32>) -> bool {
    return p.x > -1e8;
}

fn beside(p: vec2<f32>, first: vec2<f32>) -> vec2<f32> {
    if (u.ring == 0) {
        return p;
    }
    let ring = f32(u.ring);
    return vec2<f32>(p.x - ring * round((p.x - first.x) / ring), p.y);
}

fn holds(p: vec2<f32>) -> bool {
    if (u.domain == PAGE) {
        return true;
    }
    let deg = (p + u.origin) * u.step;
    if (u.domain == LAT) {
        return abs(deg.x) <= 180.0 && deg.y >= u.bounds.x && deg.y <= u.bounds.y;
    }
    let at = radians(deg);
    return sin(at.y) * u.centre.x + cos(at.y) * u.centre.y * cos(at.x) >= u.bounds.x;
}

@compute @workgroup_size(8, 8)
fn paint(@builtin(global_invocation_id) id: vec3<u32>) {
    if (id.x >= u.out.x || id.y >= u.out.y) {
        return;
    }
    let at = (vec2<f32>(id.xy) + 0.5) / u.every;
    let block = min(vec2<u32>(at), u.mesh - 2u);
    let share = at - vec2<f32>(block);
    let k = block.y * u.mesh.x + block.x;
    let a = mesh[k];
    var corners = array<vec2<f32>, 4>(a, mesh[k + 1u], mesh[k + u.mesh.x], mesh[k + u.mesh.x + 1u]);
    var color = vec4<f32>(0.0);
    if (whole(corners[0]) && whole(corners[1]) && whole(corners[2]) && whole(corners[3])) {
        let top = mix(a, beside(corners[1], a), share.x);
        let foot = mix(beside(corners[2], a), beside(corners[3], a), share.x);
        let p = mix(top, foot, share.y);
        if (holds(p)) {
            let read = clamp((density(p) - u.lo) * u.per, 0.0, 1.0) * 255.0;
            let stop = min(u32(read), 254u);
            let shown = mix(ramp[stop], ramp[stop + 1u], read - f32(stop));
            color = vec4<f32>(shown.rgb * shown.a, shown.a);
        }
    }
    textureStore(image, vec2<i32>(id.xy), color);
}
