struct FogHit {
    found: bool,
    t: f32,
    p: vec3<f32>,
    weight: vec3<f32>,
    albedo: vec3<f32>,
    emission: vec3<f32>,
    g: f32,
};

struct Flight {
    t: f32,
    end: f32,
    bound: f32,
    cell: vec3<i32>,
    step: vec3<i32>,
    next: vec3<f32>,
    delta: vec3<f32>,
};

@group(0) @binding(15) var<storage, read> media_rows: array<vec4<f32>>;

const INV_4PI: f32 = 0.0795774715;
const MEDIUM_ROWS: u32 = 10u;
const MOST_MEDIA: u32 = 16u;
const MOST_CANDIDATES: u32 = 65536u;
const TRACK_ROULETTE: f32 = 0.1;
const REGION_ELLIPSOID: f32 = 1.0;
const REGION_WORLD: f32 = 2.0;
const REGION_SLAB: f32 = 3.0;
const FIELD_SHAPED: f32 = 1.0;
const FIELD_CLOUD: f32 = 2.0;
const FIELD_GRID: f32 = 3.0;
const BROKEN_EXCEEDED: u32 = 1u;
const BROKEN_UNFINISHED: u32 = 2u;

fn fog_count() -> u32 {
    return u32(params.media.w);
}

fn medium_row(m: u32, k: u32) -> vec4<f32> {
    return media_rows[m * MEDIUM_ROWS + k];
}

fn tell_broken(kind: u32, m: u32, cell: vec3<i32>) {
    var index = 0u;
    if medium_row(m, 8u).x == FIELD_GRID {
        index = medium_cell_index(m, cell);
    }
    ids_out[params.size.x * params.size.y] = (kind << 30u) | (m << 24u) | index;
}

fn fog_hash(p: vec3<i32>, seed: u32) -> f32 {
    var h = (bitcast<u32>(p.x) * 73856093u) ^ (bitcast<u32>(p.y) * 19349663u) ^ (bitcast<u32>(p.z) * 83492791u) ^ (seed * 2654435761u);
    h = (h ^ (h >> 16u)) * 0x45d9f3bu;
    h = (h ^ (h >> 16u)) * 0x45d9f3bu;
    h = h ^ (h >> 16u);
    return f32(h & 0xffffffu) / 16777216.0;
}

fn fog_noise(p: vec3<f32>, seed: u32) -> f32 {
    let i = vec3<i32>(floor(p));
    let f = p - floor(p);
    let w = f * f * (3.0 - 2.0 * f);
    let x0 = mix(mix(fog_hash(i, seed), fog_hash(i + vec3<i32>(1, 0, 0), seed), w.x), mix(fog_hash(i + vec3<i32>(0, 1, 0), seed), fog_hash(i + vec3<i32>(1, 1, 0), seed), w.x), w.y);
    let x1 = mix(mix(fog_hash(i + vec3<i32>(0, 0, 1), seed), fog_hash(i + vec3<i32>(1, 0, 1), seed), w.x), mix(fog_hash(i + vec3<i32>(0, 1, 1), seed), fog_hash(i + vec3<i32>(1, 1, 1), seed), w.x), w.y);
    return mix(x0, x1, w.z);
}

fn fog_fbm(p: vec3<f32>, seed: u32) -> f32 {
    return 0.5714 * fog_noise(p, seed) + 0.2857 * fog_noise(p * 2.03, seed + 1u) + 0.1429 * fog_noise(p * 4.01, seed + 2u);
}

fn medium_local(m: u32, r: vec3<f32>) -> vec3<f32> {
    let x = medium_row(m, 1u);
    let y = medium_row(m, 2u);
    let z = medium_row(m, 3u);
    return vec3<f32>(dot(r, x.xyz) / x.w, dot(r, y.xyz) / y.w, dot(r, z.xyz) / z.w);
}

fn medium_dims(m: u32) -> vec3<i32> {
    return vec3<i32>(medium_row(m, 9u).yzw);
}

fn medium_cell_index(m: u32, cell: vec3<i32>) -> u32 {
    let dims = medium_dims(m);
    return u32(cell.x + dims.x * (cell.y + dims.y * cell.z));
}

fn medium_word(m: u32, index: u32) -> f32 {
    let at = u32(medium_row(m, 9u).x) + index / 4u;
    return media_rows[at][index % 4u];
}

fn medium_node(m: u32, cell: vec3<i32>) -> f32 {
    let top = medium_dims(m) - vec3<i32>(1);
    return medium_word(m, medium_cell_index(m, clamp(cell, vec3<i32>(0), top)));
}

fn medium_bound(m: u32, cell: vec3<i32>) -> f32 {
    let dims = medium_dims(m);
    let count = u32(dims.x * dims.y * dims.z);
    let first = (count + 3u) / 4u * 4u;
    return medium_word(m, first + medium_cell_index(m, cell)) * medium_row(m, 4u).w;
}

fn medium_grid(m: u32, q: vec3<f32>) -> f32 {
    let g = (0.5 * q + 0.5) * vec3<f32>(medium_dims(m)) - 0.5;
    let i = vec3<i32>(floor(g));
    let w = g - floor(g);
    let x0 = mix(mix(medium_node(m, i), medium_node(m, i + vec3<i32>(1, 0, 0)), w.x), mix(medium_node(m, i + vec3<i32>(0, 1, 0)), medium_node(m, i + vec3<i32>(1, 1, 0)), w.x), w.y);
    let x1 = mix(mix(medium_node(m, i + vec3<i32>(0, 0, 1)), medium_node(m, i + vec3<i32>(1, 0, 1)), w.x), mix(medium_node(m, i + vec3<i32>(0, 1, 1)), medium_node(m, i + vec3<i32>(1, 1, 1)), w.x), w.y);
    return mix(x0, x1, w.z);
}

fn medium_density(m: u32, p: vec3<f32>) -> f32 {
    let at = medium_row(m, 0u);
    let field = medium_row(m, 8u);
    let noise = medium_row(m, 7u);
    let region = at.w;
    let q = medium_local(m, p - at.xyz);
    var reach = 0.0;
    if region == REGION_ELLIPSOID {
        reach = length(q);
    } else if region < REGION_ELLIPSOID {
        reach = max(abs(q.x), max(abs(q.y), abs(q.z)));
    }
    if reach > 1.0 || (region == REGION_SLAB && (p.y < field.z || p.y > field.w)) {
        return 0.0;
    }
    if field.x == FIELD_GRID {
        return medium_grid(m, q);
    }
    let w = p + params.media.xyz;
    if field.x == FIELD_CLOUD {
        let h = clamp((p.y - field.z) / (field.w - field.z), 0.0, 1.0);
        let profile = smoothstep(0.0, 0.15, h) * (1.0 - smoothstep(0.6, 1.0, h));
        let n = fog_fbm(vec3<f32>(w.x + noise.w, w.y, w.z) / noise.x, u32(noise.z)) * profile;
        return clamp((n - (1.0 - field.y)) / max(field.y, 1e-3), 0.0, 1.0);
    }
    var density = 1.0;
    if field.x == FIELD_SHAPED {
        let edge = medium_row(m, 6u).w;
        if region < REGION_WORLD && edge > 0.0 {
            density = smoothstep(0.0, 1.0, clamp((1.0 - reach) / edge, 0.0, 1.0));
        }
        if noise.y > 0.0 {
            let n = fog_fbm(w / noise.x + vec3<f32>(noise.w / noise.x, 0.0, 0.0), u32(noise.z));
            density *= 1.0 - noise.y + noise.y * n;
        }
    }
    return density;
}

fn slab_span(o: f32, d: f32, a: f32, b: f32, span: vec2<f32>) -> vec2<f32> {
    if abs(d) < 1e-12 {
        return select(vec2<f32>(1.0, -1.0), span, o >= a && o <= b);
    }
    let x = (a - o) / d;
    let y = (b - o) / d;
    return vec2<f32>(max(span.x, min(x, y)), min(span.y, max(x, y)));
}

fn medium_span(m: u32, o: vec3<f32>, d: vec3<f32>) -> vec2<f32> {
    let at = medium_row(m, 0u);
    let field = medium_row(m, 8u);
    var span = vec2<f32>(0.0, 1e30);
    if at.w == REGION_WORLD {
        return vec2<f32>(0.0, field.z);
    }
    if at.w == REGION_SLAB {
        return slab_span(o.y, d.y, field.z, field.w, span);
    }
    let lo = medium_local(m, o - at.xyz);
    let ld = medium_local(m, d);
    if at.w == REGION_ELLIPSOID {
        let a = dot(ld, ld);
        let b = dot(lo, ld);
        let disc = b * b - a * (dot(lo, lo) - 1.0);
        if disc <= 0.0 || a <= 0.0 {
            return vec2<f32>(1.0, -1.0);
        }
        let s = sqrt(disc);
        return vec2<f32>(max((-b - s) / a, 0.0), (-b + s) / a);
    }
    for (var k = 0; k < 3; k++) {
        span = slab_span(lo[k], ld[k], -1.0, 1.0, span);
    }
    return span;
}

fn flight_of(m: u32, o: vec3<f32>, d: vec3<f32>, tmax: f32) -> Flight {
    var f: Flight;
    let span = medium_span(m, o, d);
    f.t = span.x;
    f.end = min(span.y, tmax);
    f.bound = medium_row(m, 4u).w;
    if f.end <= f.t || medium_row(m, 8u).x != FIELD_GRID {
        return f;
    }
    let dims = vec3<f32>(medium_dims(m));
    let at = (0.5 * medium_local(m, o + d * f.t - medium_row(m, 0u).xyz) + 0.5) * dims;
    let along = 0.5 * medium_local(m, d) * dims;
    f.cell = vec3<i32>(clamp(floor(at), vec3<f32>(0.0), dims - 1.0));
    for (var k = 0; k < 3; k++) {
        f.step[k] = select(-1, 1, along[k] > 0.0);
        if abs(along[k]) < 1e-12 {
            f.next[k] = 1e30;
            f.delta[k] = 1e30;
            continue;
        }
        let face = f32(f.cell[k]) + select(0.0, 1.0, along[k] > 0.0);
        f.next[k] = f.t + (face - at[k]) / along[k];
        f.delta[k] = 1.0 / abs(along[k]);
    }
    f.bound = medium_bound(m, f.cell);
    return f;
}

fn flight_on(m: u32, f: ptr<function, Flight>, seed: u32, drawn: ptr<function, u32>) -> bool {
    let grid = medium_row(m, 8u).x == FIELD_GRID;
    loop {
        if *drawn >= MOST_CANDIDATES {
            tell_broken(BROKEN_UNFINISHED, m, (*f).cell);
            return false;
        }
        var exit = (*f).end;
        var axis = 0;
        if grid {
            let n = (*f).next;
            axis = select(select(2, 1, n.y <= n.z), select(2, 0, n.x <= n.z), n.x <= n.y);
            exit = min(exit, n[axis]);
        }
        if (*f).bound > 0.0 {
            let u = walk_unit(seed, *drawn).x;
            *drawn += 1u;
            let t = (*f).t - log(max(1.0 - u, 1e-12)) / (*f).bound;
            if t < exit {
                (*f).t = t;
                return true;
            }
        }
        if !grid || (*f).next[axis] >= (*f).end {
            return false;
        }
        (*f).t = max((*f).next[axis], (*f).t);
        (*f).next[axis] += (*f).delta[axis];
        (*f).cell[axis] += (*f).step[axis];
        if (*f).cell[axis] < 0 || (*f).cell[axis] >= medium_dims(m)[axis] {
            return false;
        }
        (*f).bound = medium_bound(m, (*f).cell);
    }
    return false;
}

struct Flights {
    ahead: array<Flight, 16>,
    live: u32,
    drawn: u32,
};

fn flights_of(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> Flights {
    var all: Flights;
    for (var m = 0u; m < min(fog_count(), MOST_MEDIA); m++) {
        var f = flight_of(m, o, d, tmax);
        if f.end <= f.t {
            continue;
        }
        if flight_on(m, &f, seed, &all.drawn) {
            all.ahead[m] = f;
            all.live |= 1u << m;
        }
    }
    return all;
}

fn nearest_flight(all: ptr<function, Flights>) -> u32 {
    var best = 0u;
    var t = 3.0e38;
    for (var left = (*all).live; left != 0u; left &= left - 1u) {
        let m = firstTrailingBit(left);
        if (*all).ahead[m].t < t {
            t = (*all).ahead[m].t;
            best = m;
        }
    }
    return best;
}

fn sampled_extinction(m: u32, f: Flight, p: vec3<f32>, density: f32) -> vec3<f32> {
    let sigma = (medium_row(m, 4u).rgb + medium_row(m, 5u).rgb) * density;
    if max(sigma.r, max(sigma.g, sigma.b)) > f.bound {
        tell_broken(BROKEN_EXCEEDED, m, f.cell);
    }
    return sigma;
}

fn medium_albedo(m: u32) -> vec3<f32> {
    let s = medium_row(m, 5u).rgb;
    let whole = medium_row(m, 4u).rgb + s;
    return select(vec3<f32>(0.0), s / max(whole, vec3<f32>(1e-30)), whole > vec3<f32>(0.0));
}

fn fog_collide(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> FogHit {
    var out: FogHit;
    out.weight = vec3<f32>(1.0);
    var all = flights_of(o, d, tmax, seed);
    while all.live != 0u {
        let m = nearest_flight(&all);
        var f = all.ahead[m];
        let p = o + d * f.t;
        let sigma = sampled_extinction(m, f, p, medium_density(m, p));
        let mean = (sigma.r + sigma.g + sigma.b) / 3.0;
        let u = walk_unit(seed, all.drawn).y;
        all.drawn += 1u;
        if u * f.bound < mean {
            out.weight *= sigma / mean;
            out.found = true;
            out.t = f.t;
            out.p = p;
            out.albedo = medium_albedo(m);
            out.emission = medium_row(m, 6u).rgb;
            out.g = medium_row(m, 5u).w;
            return out;
        }
        out.weight *= (vec3<f32>(f.bound) - sigma) / (f.bound - mean);
        if flight_on(m, &f, seed, &all.drawn) {
            all.ahead[m] = f;
        } else {
            all.live &= ~(1u << m);
        }
    }
    return out;
}

fn fog_transmittance(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> vec3<f32> {
    var tr = vec3<f32>(1.0);
    var all = flights_of(o, d, tmax, seed);
    while all.live != 0u {
        let m = nearest_flight(&all);
        var f = all.ahead[m];
        let p = o + d * f.t;
        tr *= vec3<f32>(1.0) - sampled_extinction(m, f, p, medium_density(m, p)) / f.bound;
        let most = max(tr.r, max(tr.g, tr.b));
        if most <= 0.0 {
            return vec3<f32>(0.0);
        }
        if most < TRACK_ROULETTE {
            let u = walk_unit(seed, all.drawn).y;
            all.drawn += 1u;
            if u * TRACK_ROULETTE >= most {
                return vec3<f32>(0.0);
            }
            tr *= TRACK_ROULETTE / most;
        }
        if flight_on(m, &f, seed, &all.drawn) {
            all.ahead[m] = f;
        } else {
            all.live &= ~(1u << m);
        }
    }
    return tr;
}

fn medium_phase(g: f32, cosine: f32) -> f32 {
    let d = 1.0 + g * g - 2.0 * g * cosine;
    return INV_4PI * (1.0 - g * g) / (d * sqrt(max(d, 1e-6)));
}

fn medium_turn(g: f32, u: f32) -> f32 {
    if abs(g) < 1e-3 {
        return 1.0 - 2.0 * u;
    }
    let s = (1.0 - g * g) / (1.0 - g + 2.0 * g * u);
    return clamp((1.0 + g * g - s * s) / (2.0 * g), -1.0, 1.0);
}
