struct FogHit {
    found: bool,
    t: f32,
    p: vec3<f32>,
    weight: vec3<f32>,
    albedo: vec3<f32>,
    emission: vec3<f32>,
    g: f32,
    medium: u32,
};

struct Flight {
    o: vec3<f32>,
    entry: f32,
    t: f32,
    end: f32,
    bound: f32,
    seed: u32,
    drawn: u32,
    cell: vec3<i32>,
    step: vec3<i32>,
    next: vec3<f32>,
    delta: vec3<f32>,
};

struct Tracked {
    found: bool,
    t: f32,
    weight: vec3<f32>,
};

@group(0) @binding(15) var<storage, read> media_rows: array<vec4<u32>>;

const INV_4PI: f32 = 0.0795774715;
const MEDIUM_ROWS: u32 = 10u;
const STREAM_STEP: u32 = 0x9e3779b9u;
const MOST_CANDIDATES: u32 = 65536u;
const TRACK_ROULETTE: f32 = 0.1;
const REGION_ELLIPSOID: f32 = 1.0;
const REGION_WORLD: f32 = 2.0;
const REGION_SLAB: f32 = 3.0;
const FIELD_SHAPED: f32 = 1.0;
const FIELD_CLOUD: f32 = 2.0;
const FIELD_GRID: f32 = 3.0;
const FIELD_BRICKS: f32 = 4.0;
const BRICK_SIDE: i32 = 8;
const BRICK_VOXELS: u32 = 512u;
const BROKEN_EXCEEDED: u32 = 1u;
const BROKEN_UNFINISHED: u32 = 2u;

fn as_live() -> bool {
    return params.tile.z != 0u;
}

fn fogs_met(depth: u32, scattered: u32) -> u32 {
    if as_live() && scattered > 0u {
        return 0u;
    }
    return u32(select(params.media.w, params.pick.w, depth == 0u));
}

fn medium_row(m: u32, k: u32) -> vec4<f32> {
    return bitcast<vec4<f32>>(media_rows[m * MEDIUM_ROWS + k]);
}

fn medium_grid_row(m: u32) -> vec4<u32> {
    return media_rows[m * MEDIUM_ROWS + 9u];
}

fn is_bricks(m: u32) -> bool {
    return medium_row(m, 8u).x == FIELD_BRICKS;
}

fn is_grid(m: u32) -> bool {
    return medium_row(m, 8u).x >= FIELD_GRID;
}

fn tell_broken(kind: u32, m: u32, cell: vec3<i32>) {
    var index = 0u;
    if is_grid(m) {
        index = medium_cell_index(m, cell);
    }
    ids_out[params.tile.x * params.tile.y] = (kind << 30u) | (m << 24u) | index;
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
    return vec3<i32>(medium_grid_row(m).yzw);
}

fn medium_cells(m: u32) -> vec3<i32> {
    let dims = medium_dims(m);
    return select(dims, (dims + BRICK_SIDE - 1) / BRICK_SIDE, is_bricks(m));
}

fn medium_across(m: u32) -> vec3<f32> {
    return vec3<f32>(medium_dims(m)) / select(1.0, f32(BRICK_SIDE), is_bricks(m));
}

fn medium_cell_index(m: u32, cell: vec3<i32>) -> u32 {
    let cells = medium_cells(m);
    return u32(cell.x + cells.x * (cell.y + cells.y * cell.z));
}

fn medium_padded_cells(m: u32) -> u32 {
    let cells = medium_cells(m);
    return (u32(cells.x * cells.y * cells.z) + 3u) / 4u * 4u;
}

fn medium_word(m: u32, index: u32) -> u32 {
    let at = medium_grid_row(m).x + index / 4u;
    return media_rows[at][index % 4u];
}

fn medium_node(m: u32, cell: vec3<i32>) -> f32 {
    let at = clamp(cell, vec3<i32>(0), medium_dims(m) - vec3<i32>(1));
    if !is_bricks(m) {
        return bitcast<f32>(medium_word(m, medium_cell_index(m, at)));
    }
    let held = medium_word(m, medium_cell_index(m, at / BRICK_SIDE));
    if held == 0u {
        return 0.0;
    }
    let within = vec3<u32>(at % BRICK_SIDE);
    let side = u32(BRICK_SIDE);
    let voxel = (held - 1u) * BRICK_VOXELS + within.x + side * (within.y + side * within.z);
    return unpack2x16float(medium_word(m, 2u * medium_padded_cells(m) + voxel / 2u))[1u - voxel % 2u];
}

fn medium_bound(m: u32, cell: vec3<i32>) -> f32 {
    let word = medium_word(m, medium_padded_cells(m) + medium_cell_index(m, cell));
    return bitcast<f32>(word) * medium_row(m, 4u).w;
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
    if is_grid(m) {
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

fn flight_of(m: u32, o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> Flight {
    var f: Flight;
    f.seed = seed + m * STREAM_STEP;
    let span = medium_span(m, o, d);
    f.entry = span.x;
    f.o = o + d * f.entry;
    f.end = min(span.y, tmax) - f.entry;
    f.bound = medium_row(m, 4u).w;
    if !is_grid(m) {
        f.end = min(f.end, medium_row(m, 9u).x);
        return f;
    }
    if f.end <= 0.0 {
        return f;
    }
    let across = medium_across(m);
    let at = (0.5 * medium_local(m, f.o - medium_row(m, 0u).xyz) + 0.5) * across;
    let along = 0.5 * medium_local(m, d) * across;
    f.cell = vec3<i32>(clamp(floor(at), vec3<f32>(0.0), vec3<f32>(medium_cells(m)) - 1.0));
    for (var k = 0; k < 3; k++) {
        f.step[k] = select(-1, 1, along[k] > 0.0);
        if abs(along[k]) < 1e-12 {
            f.next[k] = 1e30;
            f.delta[k] = 1e30;
            continue;
        }
        let face = f32(f.cell[k]) + select(0.0, 1.0, along[k] > 0.0);
        f.next[k] = (face - at[k]) / along[k];
        f.delta[k] = 1.0 / abs(along[k]);
    }
    f.bound = medium_bound(m, f.cell);
    return f;
}

fn flight_on(m: u32, f: ptr<function, Flight>) -> bool {
    let grid = is_grid(m);
    while (*f).t < (*f).end {
        if (*f).drawn >= MOST_CANDIDATES {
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
            let u = walk_unit((*f).seed, (*f).drawn).x;
            (*f).drawn += 1u;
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
        if (*f).cell[axis] < 0 || (*f).cell[axis] >= medium_cells(m)[axis] {
            return false;
        }
        (*f).bound = medium_bound(m, (*f).cell);
    }
    return false;
}

fn flight_pick(f: ptr<function, Flight>) -> f32 {
    let u = walk_unit((*f).seed, (*f).drawn).y;
    (*f).drawn += 1u;
    return u;
}

fn medium_extinction(m: u32) -> vec3<f32> {
    return medium_row(m, 4u).rgb + medium_row(m, 5u).rgb;
}

fn sampled_extinction(m: u32, f: Flight, d: vec3<f32>) -> vec3<f32> {
    let sigma = medium_extinction(m) * medium_density(m, f.o + d * f.t);
    if max(sigma.r, max(sigma.g, sigma.b)) > f.bound {
        tell_broken(BROKEN_EXCEEDED, m, f.cell);
    }
    return sigma;
}

fn medium_albedo(m: u32) -> vec3<f32> {
    let s = medium_row(m, 5u).rgb;
    let whole = medium_extinction(m);
    return select(vec3<f32>(0.0), s / max(whole, vec3<f32>(1e-30)), whole > vec3<f32>(0.0));
}

fn tracked(m: u32, o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> Tracked {
    var weight = vec3<f32>(1.0);
    var f = flight_of(m, o, d, tmax, seed);
    let whole = medium_extinction(m);
    while dot(weight, whole) > 0.0 && flight_on(m, &f) {
        let sigma = sampled_extinction(m, f, d);
        let mean = dot(weight, sigma) / 3.0;
        if flight_pick(&f) * f.bound < mean {
            return Tracked(true, f.entry + f.t, weight * (sigma / mean));
        }
        weight *= (vec3<f32>(f.bound) - sigma) / (f.bound - mean);
    }
    return Tracked(false, tmax, weight);
}

fn marched_as_live(m: u32, o: vec3<f32>, d: vec3<f32>, tmax: f32, before: f32, seed: u32) -> Tracked {
    let span = medium_span(m, o, d);
    let step = (min(span.y, tmax) - span.x) / f32(params.tile.z);
    let u = walk_unit(seed + m * STREAM_STEP, 0u);
    let mean = mean_extinction(m);
    var left = -log(max(1.0 - u.x, 1e-12));
    for (var i = 0u; i < params.tile.z; i++) {
        let t = span.x + (f32(i) + u.y) * step;
        if step <= 0.0 || t >= before {
            break;
        }
        left -= mean * medium_density(m, o + d * t) * step;
        if left < 0.0 {
            return Tracked(true, t, medium_extinction(m) / mean);
        }
    }
    return Tracked(false, tmax, vec3<f32>(1.0));
}

fn fog_collide(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32, count: u32) -> FogHit {
    var out: FogHit;
    out.t = tmax;
    out.weight = vec3<f32>(1.0);
    var hit = 0u;
    for (var k = 0u; k < count + hit; k++) {
        let m = select(k, k - count, k >= count);
        var one: Tracked;
        if as_live() && is_cloud(m) {
            one = marched_as_live(m, o, d, tmax, out.t, seed);
        } else {
            one = tracked(m, o, d, out.t, seed);
        }
        if one.found {
            hit = m;
            out.found = true;
            out.t = one.t;
            out.weight = one.weight;
        } else {
            out.weight *= one.weight;
        }
    }
    if out.found {
        out.p = o + d * out.t;
        out.albedo = medium_albedo(hit);
        out.emission = medium_row(hit, 6u).rgb;
        out.g = medium_row(hit, 5u).w;
        out.medium = hit;
    }
    return out;
}

fn left_by(m: u32, before: vec3<f32>, o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> vec3<f32> {
    var tr = before;
    var f = flight_of(m, o, d, tmax, seed);
    let taken = medium_extinction(m) > vec3<f32>(0.0);
    while flight_on(m, &f) {
        tr *= vec3<f32>(1.0) - sampled_extinction(m, f, d) / f.bound;
        let left = select(vec3<f32>(0.0), tr, taken);
        let most = max(left.r, max(left.g, left.b));
        if most >= TRACK_ROULETTE {
            continue;
        }
        if flight_pick(&f) * TRACK_ROULETTE >= most {
            tr = select(tr, vec3<f32>(0.0), taken);
            break;
        }
        tr = select(tr, tr * (TRACK_ROULETTE / most), taken);
    }
    return tr;
}

fn fog_transmittance(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> vec3<f32> {
    var tr = vec3<f32>(1.0);
    for (var m = 0u; m < u32(params.media.w); m++) {
        tr = left_by(m, tr, o, d, tmax, seed);
        if all(tr <= vec3<f32>(0.0)) {
            return tr;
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

fn mean_extinction(m: u32) -> f32 {
    return dot(medium_extinction(m), vec3<f32>(1.0 / 3.0));
}

fn is_cloud(m: u32) -> bool {
    return medium_row(m, 0u).w == REGION_SLAB;
}

fn is_fog(m: u32) -> bool {
    return !is_cloud(m) && !is_grid(m);
}

fn lamp_left_as_live(fog: FogHit, d: vec3<f32>, tmax: f32, seed: u32) -> vec3<f32> {
    if !is_fog(fog.medium) {
        return left_by(fog.medium, vec3<f32>(1.0), fog.p, d, tmax, seed);
    }
    var tau = 0.0;
    for (var m = 0u; m < u32(params.media.w); m++) {
        if is_fog(m) && medium_row(m, 0u).w != REGION_WORLD {
            let span = medium_span(m, fog.p, d);
            tau += mean_extinction(m) * max(min(span.y, tmax) - span.x, 0.0);
        }
    }
    return vec3<f32>(exp(-tau));
}

fn sky_left_as_live(fog: FogHit, side: f32, seed: u32) -> vec3<f32> {
    let m = fog.medium;
    if is_fog(m) {
        return vec3<f32>(1.0);
    }
    if !is_cloud(m) {
        return left_by(m, vec3<f32>(1.0), fog.p, vec3<f32>(0.0, side, 0.0), 1e30, seed);
    }
    let field = medium_row(m, 8u);
    let thick = mean_extinction(m) * select(1.0, field.y, field.x == FIELD_CLOUD);
    let above = select(fog.p.y - field.z, field.w - fog.p.y, side > 0.0);
    return vec3<f32>(exp(-thick * max(above, 0.0)));
}

fn sky_as_live(fog: FogHit, side: f32, u: vec2<f32>, us: vec2<f32>, seed: u32) -> vec3<f32> {
    let left = sky_left_as_live(fog, side, seed);
    if params.env.x <= 0.5 {
        return left * sky_radiance(vec3<f32>(0.0, side, 0.0));
    }
    let r = sqrt(u.x);
    let away = vec3<f32>(r * cos(2.0 * PI * u.y), side * sqrt(1.0 - u.x), r * sin(2.0 * PI * u.y));
    var sum = sky_radiance(away) * power_heuristic(abs(away.y) / PI, sky_pdf(away));
    let s = sky_sample(us);
    if s.pdf > 0.0 && s.d.y * side > 0.0 {
        let even = abs(s.d.y) / PI;
        sum += sky_radiance(s.d) * (even * power_heuristic(s.pdf, even) / s.pdf);
    }
    return left * sum;
}

fn lit_as_live(fog: FogHit, d: vec3<f32>, look: Look, u: vec2<f32>, uc: vec2<f32>, pseed: u32, sample: u32, depth: u32, global_sample: u32) -> vec3<f32> {
    let g0 = 3u + depth * 5u;
    let seed = mix32(mix32(mix32(pseed, sample), depth), 0x6c697665u);
    let lamps = 1.0 - params.pick.x;
    var sum = vec3<f32>(0.0);
    if params.path.z > 0u {
        let chosen = pick_lamp(fog.p, vec3<f32>(0.0), params.pick.x + uc.x * lamps);
        let li = lights[chosen.row];
        let s = lamp_sample(li, fog.p, u);
        if s.pdf * chosen.pdf > 0.0 && (li.pos.w == K_SUN || !is_cloud(fog.medium)) {
            var left = lamp_left_as_live(fog, s.wi, min(s.dist, 1e30), seed);
            if !is_cloud(fog.medium) {
                left *= lit(fog.p, s.wi, s.dist * 0.9999, li.info.y, depth, global_sample, look.arrived, TINTS, look.eta_scale > IN_GLASS).through;
            }
            sum += s.l * left * (medium_phase(fog.g, dot(d, s.wi)) * lamps / (s.pdf * chosen.pdf));
        }
    }
    if has_sky() {
        let side = select(-1.0, 1.0, uc.y < 0.5);
        sum += sky_as_live(fog, side, group_pair(pseed, sample, g0), group_pair(pseed, sample, g0 + 1u), seed + 1u);
    }
    return sum;
}
