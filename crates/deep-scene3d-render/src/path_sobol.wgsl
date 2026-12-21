fn lowbias32(v: u32) -> u32 {
    var x = v;
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}

fn mix32(h: u32, v: u32) -> u32 {
    return lowbias32(h ^ v);
}

fn laine_karras(v: u32, seed: u32) -> u32 {
    var x = v + seed;
    x ^= x * 0x6c50b47cu;
    x ^= x * 0xb82f1e52u;
    x ^= x * 0xc7afe638u;
    x ^= x * 0x8d22f6e6u;
    return x;
}

fn owen(v: u32, seed: u32) -> u32 {
    return reverseBits(laine_karras(reverseBits(v), seed));
}

fn sobol_second(index: u32) -> u32 {
    var x = 0u;
    var i = index;
    var v = 0x80000000u;
    loop {
        if i == 0u {
            break;
        }
        if (i & 1u) != 0u {
            x ^= v;
        }
        i >>= 1u;
        v ^= v >> 1u;
    }
    return x;
}

fn sobol_pair(pixel: u32, index: u32, group: u32) -> vec2<u32> {
    let g = mix32(pixel, group);
    if planted_sampler() {
        let h = mix32(mix32(g, index), 0x68e31da4u);
        return vec2<u32>(lowbias32(h), lowbias32(h ^ 0x9e3779b9u));
    }
    let i = owen(index, mix32(g, 0u));
    return vec2<u32>(owen(reverseBits(i), mix32(g, 1u)), owen(sobol_second(i), mix32(g, 2u)));
}

fn sobol_high(index: u32, s: u32, a: u32, m: vec4<u32>) -> u32 {
    var v: array<u32, 32>;
    var x = 0u;
    var i = index;
    for (var k = 0u; k < 32u && i != 0u; k++) {
        if k < s {
            v[k] = m[k] << (31u - k);
        } else {
            var w = v[k - s] ^ (v[k - s] >> s);
            for (var j = 1u; j < s; j++) {
                if ((a >> (s - 1u - j)) & 1u) != 0u {
                    w ^= v[k - j];
                }
            }
            v[k] = w;
        }
        if (i & 1u) != 0u {
            x ^= v[k];
        }
        i >>= 1u;
    }
    return x;
}

fn sobol_scatter(pixel: u32, index: u32, scatter: u32) -> vec2<u32> {
    if planted_sampler() {
        return sobol_pair(pixel, index, 0x40000000u + scatter);
    }
    let g = mix32(pixel, 0u);
    let i = owen(index, mix32(g, 0u));
    if scatter == 0u {
        return vec2<u32>(owen(sobol_high(i, 2u, 1u, vec4<u32>(1u, 3u, 0u, 0u)), mix32(g, 3u)), owen(sobol_high(i, 3u, 1u, vec4<u32>(1u, 3u, 1u, 0u)), mix32(g, 4u)));
    }
    return vec2<u32>(owen(sobol_high(i, 3u, 2u, vec4<u32>(1u, 1u, 1u, 0u)), mix32(g, 5u)), owen(sobol_high(i, 4u, 1u, vec4<u32>(1u, 1u, 3u, 3u)), mix32(g, 6u)));
}

fn to_unit(v: vec2<u32>) -> vec2<f32> {
    return vec2<f32>(v >> vec2<u32>(8u)) * (1.0 / 16777216.0);
}

fn pixel_seed(seed: vec2<u32>, frame: u32, x: u32, y: u32) -> u32 {
    return mix32(mix32(mix32(mix32(mix32(0u, seed.x), seed.y), frame), x), y);
}
