const PLASTER: u32 = 1u;
const STONE_COURSES: u32 = 2u;
const ROOF_TILES: u32 = 3u;
const WOOD: u32 = 4u;
const ROCK: u32 = 5u;
const GRASS: u32 = 6u;
const COBBLES: u32 = 7u;
const GLASS_CURTAIN: u32 = 8u;
const CONCRETE: u32 = 9u;
const ASPHALT: u32 = 10u;

fn hash3(p: vec3<i32>, seed: u32) -> f32 {
    var h = (bitcast<u32>(p.x) * 73856093u) ^ (bitcast<u32>(p.y) * 19349663u) ^ (bitcast<u32>(p.z) * 83492791u) ^ (seed * 2654435761u);
    h = (h ^ (h >> 16u)) * 0x45d9f3bu;
    h = (h ^ (h >> 16u)) * 0x45d9f3bu;
    h = h ^ (h >> 16u);
    return f32(h & 0xffffffu) / 16777216.0;
}

fn vnoise(p: vec3<f32>, seed: u32) -> f32 {
    let i = vec3<i32>(floor(p));
    let f = fract(p);
    let w = f * f * (3.0 - 2.0 * f);
    var out = 0.0;
    for (var k = 0; k < 8; k++) {
        let o = vec3<i32>(k & 1, (k >> 1) & 1, (k >> 2) & 1);
        let t = select(1.0 - w, w, vec3<bool>(o == vec3<i32>(1)));
        out += hash3(i + o, seed) * t.x * t.y * t.z;
    }
    return out;
}

fn fbm(p: vec3<f32>, seed: u32) -> f32 {
    var out = 0.0;
    var amp = 0.5;
    var q = p;
    for (var k = 0u; k < 4u; k++) {
        out += amp * vnoise(q, seed + k);
        q = q * 2.03;
        amp = amp * 0.5;
    }
    return out;
}

fn face(q: vec3<f32>, n: vec3<f32>) -> vec2<f32> {
    if abs(n.y) > max(abs(n.x), abs(n.z)) {
        return q.xz;
    }
    return vec2<f32>(select(q.x, q.z, abs(n.x) > abs(n.z)), q.y);
}

fn pattern(id: u32, q: vec3<f32>, n: vec3<f32>, seed: u32) -> vec2<f32> {
    let f = face(q, n);
    switch id {
        case PLASTER: {
            return vec2<f32>(0.9 + 0.2 * fbm(q * 4.0, seed), 0.1);
        }
        case STONE_COURSES: {
            let row = floor(f.y / 0.3);
            let x = f.x / 0.6 + 0.5 * row;
            let cell = vec3<i32>(i32(floor(x)), i32(row), 0);
            let edge = min(min(fract(x), 1.0 - fract(x)) * 0.6, min(fract(f.y / 0.3), 1.0 - fract(f.y / 0.3)) * 0.3);
            if edge < 0.012 {
                return vec2<f32>(0.55, 0.2);
            }
            return vec2<f32>(0.75 + 0.35 * hash3(cell, seed) + 0.08 * (fbm(q * 9.0, seed) - 0.5), 0.05);
        }
        case ROOF_TILES: {
            let row = floor(f.y / 0.2);
            let x = f.x / 0.3 + 0.5 * row;
            let down = fract(f.y / 0.2);
            let tone = 0.7 + 0.25 * hash3(vec3<i32>(i32(floor(x)), i32(row), 1), seed) + 0.15 * down;
            return vec2<f32>(select(tone, 0.45, down < 0.08 || min(fract(x), 1.0 - fract(x)) < 0.03), 0.0);
        }
        case WOOD: {
            let r = length(q.xz) * 9.0 + 2.0 * fbm(q * vec3<f32>(2.0, 0.4, 2.0), seed);
            return vec2<f32>(0.7 + 0.3 * smoothstep(0.2, 0.8, fract(r)), 0.0);
        }
        case ROCK: {
            let ridge = 1.0 - abs(2.0 * fbm(q * 3.0, seed) - 1.0);
            return vec2<f32>(0.55 + 0.6 * ridge * ridge, 0.2);
        }
        case GRASS: {
            return vec2<f32>(0.6 + 0.6 * vnoise(q * vec3<f32>(60.0, 12.0, 60.0), seed), 0.25);
        }
        case COBBLES: {
            let g = f / 0.18;
            let i = vec2<i32>(floor(g));
            var d1 = 9.0;
            var d2 = 9.0;
            var near = vec2<i32>(0);
            for (var y = -1; y <= 1; y++) {
                for (var x = -1; x <= 1; x++) {
                    let c = i + vec2<i32>(x, y);
                    let at = vec2<f32>(c) + vec2<f32>(hash3(vec3<i32>(c, 2), seed), hash3(vec3<i32>(c, 3), seed));
                    let d = length(g - at);
                    if d < d1 {
                        d2 = d1;
                        d1 = d;
                        near = c;
                    } else if d < d2 {
                        d2 = d;
                    }
                }
            }
            if d2 - d1 < 0.12 {
                return vec2<f32>(0.4, 0.2);
            }
            return vec2<f32>(0.7 + 0.35 * hash3(vec3<i32>(near, 4), seed), 0.0);
        }
        case GLASS_CURTAIN: {
            let g = abs(fract(f / vec2<f32>(1.5, 3.5) + 0.5) - 0.5) * vec2<f32>(1.5, 3.5);
            if min(g.x, g.y) < 0.05 {
                return vec2<f32>(0.35, 0.3);
            }
            return vec2<f32>(1.0, -0.45);
        }
        case CONCRETE: {
            let pore = select(1.0, 0.6, hash3(vec3<i32>(floor(q * 220.0)), seed) > 0.985);
            return vec2<f32>((0.9 + 0.15 * (fbm(q * 6.0, seed) - 0.5)) * pore, 0.05);
        }
        case ASPHALT: {
            return vec2<f32>(0.7 + 0.6 * (vnoise(q * 90.0, seed) - 0.5) + 0.2 * (fbm(q * 3.0, seed) - 0.5), 0.15);
        }
        default: {
            return vec2<f32>(1.0, 0.0);
        }
    }
}
