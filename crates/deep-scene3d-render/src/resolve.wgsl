// Issue #1173: the geometry pass draws into multisampled targets; color_fs resolves its color,
// and resolve_fs its object IDs and depth before anything reads them. Both come from the
// pixel's first sample an item covers (else its first), so an ID is never a blend of two items, a
// depth is one a surface had (with `centred`, at the pixel's centre where one item covers it whole),
// and an empty ID means no item touches the pixel: its resolved color is the background's alone. The IDs come as two 16-bit halves (the multisampled ID format) and
// leave as one u32.

@group(0) @binding(0) var ids_ms: texture_multisampled_2d<u32>;
@group(0) @binding(1) var depth_ms: texture_depth_multisampled_2d;
@group(0) @binding(4) var<uniform> origin: vec4<i32>;

// The targets' sample count; the single-sample variant reads 1.
const SAMPLES: i32 = 4;

struct Resolved {
    @location(0) id: u32,
    @builtin(frag_depth) depth: f32,
};

struct Full {
    @builtin(position) at: vec4<f32>,
    @location(0) @interpolate(flat) centred: u32,
};

@vertex
fn resolve_vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) centred: u32) -> Full {
    let x = f32((vi << 1u) & 2u);
    let y = f32(vi & 2u);
    return Full(vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0), centred);
}

@fragment
fn resolve_fs(in: Full) -> Resolved {
    let at = vec2<i32>(in.at.xy) - origin.xy;
    var s = 0;
    for (var i = 0; i < SAMPLES; i++) {
        if any(textureLoad(ids_ms, at, i).xy != vec2<u32>(0u)) {
            s = i;
            break;
        }
    }
    let id = textureLoad(ids_ms, at, s).xy;
    var depth = textureLoad(depth_ms, at, s);
    if in.centred == 1u {
        var sum = 0.0;
        var alone = true;
        for (var i = 0; i < SAMPLES; i++) {
            sum += textureLoad(depth_ms, at, i);
            alone = alone && all(textureLoad(ids_ms, at, i).xy == id);
        }
        depth = select(depth, sum * SHARE, alone);
    }
    return Resolved(id.x | (id.y << 16u), depth);
}

// The planted resolve_accumulates_frames: the view's previous resolved frame, which the pipeline
// blends in at half.
@group(0) @binding(2) var previous: texture_2d<f32>;

@fragment
fn previous_fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(previous, vec2<i32>(p.xy), 0);
}

@group(0) @binding(3) var color_ms: texture_multisampled_2d<f32>;

@fragment
fn first_sample_fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(color_ms, vec2<i32>(p.xy) - origin.xy, 0);
}

const SHARE: f32 = 1.0 / f32(SAMPLES);
const HALF_SMALLEST_NORMAL: f32 = 6.103515625e-5;
const HALF_SUBNORMAL_STEPS: f32 = 16777216.0;
const HALF_SUBNORMAL_STEP: f32 = 5.9604644775390625e-8;

fn half_away(x: f32) -> f32 {
    if abs(x) < HALF_SMALLEST_NORMAL {
        return sign(x) * floor(abs(x) * HALF_SUBNORMAL_STEPS + 0.5) * HALF_SUBNORMAL_STEP;
    }
    return bitcast<f32>((bitcast<u32>(x) + 0x1000u) & 0xffffe000u);
}

@fragment
fn color_fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    var sum = vec4<f32>(0.0);
    for (var i = 0; i < SAMPLES; i++) {
        sum += textureLoad(color_ms, vec2<i32>(p.xy) - origin.xy, i);
    }
    let mean = sum * SHARE;
    return vec4<f32>(half_away(mean.r), half_away(mean.g), half_away(mean.b), half_away(mean.a));
}
