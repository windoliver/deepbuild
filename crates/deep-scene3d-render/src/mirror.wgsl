// #465: Material: mirror. The mirrored pass's picture laid over the mirror's parts in the linear
// target, before the effects, bloom and tone mapping: at each pixel whose object ID is one of the
// mirror's parts, the picture at (2 × centre x − x, y), blurred by `blur`, mixed over the part's
// own shading by `strength`.

struct Params {
    // x: 2 × the camera's centre x ÷ the frame's width; y: strength; z: the blur's radius in the
    // picture's texels; w: how many part IDs follow.
    flip: vec4<f32>,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var filtered: sampler;
@group(0) @binding(3) var ids: texture_2d<u32>;
@group(0) @binding(4) var<storage, read> parts: array<u32>;
@group(0) @binding(5) var nearest: sampler;
@group(0) @binding(6) var ids_ms: texture_multisampled_2d<u32>;
@group(0) @binding(7) var color_ms: texture_multisampled_2d<f32>;
const SAMPLES: i32 = 4;
const FIRST_SAMPLE: bool = false;

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

fn is_part(id: u32) -> bool {
    let n = u32(params.flip.w);
    for (var k = 0u; k < n; k++) {
        if parts[k] == id {
            return true;
        }
    }
    return false;
}

struct Own {
    id: u32,
    share: f32,
    light: vec3<f32>,
};

fn id_at(px: vec2<i32>, s: i32) -> u32 {
    let id = textureLoad(ids_ms, px, s).xy;
    return id.x | (id.y << 16u);
}

fn own_at(px: vec2<i32>) -> Own {
    let resolved = textureLoad(ids, px, 0).r;
    let first = id_at(px, 0);
    var same = true;
    for (var s = 1; s < SAMPLES; s++) {
        same = same && id_at(px, s) == first;
    }
    if same || FIRST_SAMPLE {
        return Own(resolved, 1.0, vec3<f32>(0.0));
    }
    var own = Own(resolved, 0.0, vec3<f32>(0.0));
    for (var s = 0; s < SAMPLES; s++) {
        let id = id_at(px, s);
        if is_part(id) {
            own.id = id;
            own.share += 1.0 / f32(SAMPLES);
            own.light += textureLoad(color_ms, px, s).rgb / f32(SAMPLES);
        }
    }
    return own;
}

fn shows_an_item(at: vec2<f32>, own: u32, size: vec2<f32>) -> bool {
    let seen = textureGather(0, ids, nearest, at / size);
    if all(seen == vec4<u32>(own)) {
        return false;
    }
    for (var k = 0; k < 4; k++) {
        if seen[k] != 0u && !is_part(seen[k]) {
            return true;
        }
    }
    return false;
}

fn beside_items(uv: vec2<f32>, own: u32, size: vec2<f32>) -> vec4<f32> {
    let texels = vec2<f32>(textureDimensions(picture));
    let corner = floor(uv * texels - 0.5);
    var covered = 0u;
    for (var k = 0; k < 4; k++) {
        let centre = (corner + vec2<f32>(f32(k & 1), f32(k >> 1)) + 0.5) / texels;
        let under = vec2<f32>(params.flip.x - centre.x, centre.y) * size;
        covered |= select(0u, 1u << u32(k), shows_an_item(under, own, size));
    }
    if covered == 0u {
        return vec4<f32>(textureSampleLevel(picture, filtered, uv, 0.0).rgb, 1.0);
    }
    let f = uv * texels - 0.5 - corner;
    var sum = vec4<f32>(0.0);
    for (var k = 0; k < 4; k++) {
        if ((covered >> u32(k)) & 1u) == 0u {
            let step = vec2<f32>(f32(k & 1), f32(k >> 1));
            let near = mix(1.0 - f, f, step);
            let texel = clamp(vec2<i32>(corner + step), vec2<i32>(0), vec2<i32>(texels) - 1);
            sum += vec4<f32>(textureLoad(picture, texel, 0).rgb, 1.0) * near.x * near.y;
        }
    }
    return sum;
}

struct Laid {
    @location(0) color: vec4<f32>,
    // #166: the lookup alone, before its strength (view3d's `reflection` target).
    @location(1) reflection: vec4<f32>,
};

@fragment
fn fs(@builtin(position) at: vec4<f32>) -> Laid {
    let px = vec2<i32>(at.xy);
    let mine = own_at(px);
    let own = mine.id;
    if !is_part(own) {
        discard;
    }
    let size = vec2<f32>(textureDimensions(ids));
    let uv = vec2<f32>(params.flip.x - at.x / size.x, at.y / size.y);
    let texel = 1.0 / vec2<f32>(textureDimensions(picture));
    let r = params.flip.z;
    var sum = vec3<f32>(0.0);
    var weight = 0.0;
    var beside = r == 0.0;
    // A 3 × 3 grid of filtered taps over the blur's radius, a single tap with none.
    let taps = select(0, 1, r > 0.0);
    for (var j = -taps; j <= taps; j++) {
        for (var i = -taps; i <= taps; i++) {
            let o = vec2<f32>(f32(i), f32(j)) * r * texel;
            sum += textureSampleLevel(picture, filtered, uv + o, 0.0).rgb;
            weight += 1.0;
            let tap = vec2<f32>(params.flip.x - uv.x - o.x, uv.y + o.y) * size + vec2<f32>(f32(-i), f32(j));
            beside = beside || shows_an_item(tap, own, size);
        }
    }
    let s = params.flip.y;
    var laid = Laid(vec4<f32>(sum / weight * s, s), vec4<f32>(sum / weight, 1.0));
    if beside {
        var shown = vec4<f32>(0.0);
        for (var j = -taps; j <= taps; j++) {
            for (var i = -taps; i <= taps; i++) {
                shown += beside_items(uv + vec2<f32>(f32(i), f32(j)) * r * texel, own, size);
            }
        }
        if shown.a > 0.0 && shown.a < weight {
            laid.color = vec4<f32>(shown.rgb / shown.a * s, s);
        }
    }
    if mine.share < 1.0 {
        laid.color = vec4<f32>(laid.color.rgb * mine.share - mine.light * s, 0.0);
        if !is_part(textureLoad(ids, px, 0).r) {
            laid.reflection = vec4<f32>(0.0);
        }
    }
    return laid;
}
