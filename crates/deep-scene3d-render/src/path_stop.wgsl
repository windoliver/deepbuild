struct Tile {
    samples: u32,
    passes: u32,
    error: f32,
    stopped: u32,
};

@group(0) @binding(16) var<storage, read_write> tiles: array<Tile>;

const TILE: u32 = 16u;
const PASSES: u32 = 3u;
const LOG_FLOOR: f32 = 1e-3;
const PLANT_TILE_MEAN: u32 = 0x40000000u;
const PLANT_PARITY: u32 = 0x80000000u;

fn halves() -> u32 {
    return max(u32(params.stop.w), 1u);
}

fn half_seed(pseed: u32, half: u32) -> u32 {
    if halves() == 1u || planted_on(PLANT_PARITY) {
        return pseed;
    }
    return mix32(pseed, 0x68616c66u + half);
}

fn half_index(sample: u32) -> u32 {
    if planted_on(PLANT_PARITY) {
        return sample;
    }
    return sample / halves();
}

fn half_channel(split_count: u32, half: u32) -> u32 {
    let turn = split_count % 3u;
    return select(turn, 2u - turn, half == 1u);
}

fn tile_of(px: vec2<u32>) -> u32 {
    return px.y / TILE * ((params.size.x + TILE - 1u) / TILE) + px.x / TILE;
}

fn stopped(px: vec2<u32>) -> bool {
    return halves() > 1u && tiles[tile_of(px)].stopped != 0u;
}

fn half_luminance(slot: u32) -> f32 {
    let whole = accum[slot];
    var light = whole.rgb;
    if arrayLength(&aux) > split_base() {
        let split = aux[split_base() + slot * 2u].xyz;
        let counts = aux[split_base() + slot * 2u + 1u].xyz;
        light += split * select(vec3<f32>(0.0), vec3<f32>(counts.x + counts.y + counts.z) / counts, counts > vec3<f32>(0.0));
    }
    let samples = max(whole.w, 1.0);
    return over_white(slot, luminance(light) / samples, samples);
}

@compute @workgroup_size(1)
fn stop_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let first = id.xy * TILE;
    if !in_tile(first) {
        return;
    }
    let at = tile_of(batch.zw + first);
    if tiles[at].stopped != 0u {
        return;
    }
    let last = min(first + vec2<u32>(TILE), min(params.tile.xy, params.size.xy - batch.zw));
    var apart = 0.0;
    var mean = vec2<f32>(0.0);
    var count = 0.0;
    for (var y = first.y; y < last.y; y++) {
        for (var x = first.x; x < last.x; x++) {
            let slot = tile_index(vec2<u32>(x, y));
            let both = vec2<f32>(half_luminance(slot), half_luminance(slot + params.tile.x * params.tile.y));
            let logs = log(both + LOG_FLOOR);
            apart += abs(logs.x - logs.y);
            mean += both;
            count += 1.0;
        }
    }
    var error = 0.5 * apart / count;
    if planted_on(PLANT_TILE_MEAN) {
        let logs = log(mean / count + LOG_FLOOR);
        error = 0.5 * abs(logs.x - logs.y);
    }
    let passes = select(0u, tiles[at].passes + 1u, error <= params.stop.x);
    tiles[at] = Tile(batch.x + batch.y, passes, error, select(0u, 1u, passes >= PASSES));
}
