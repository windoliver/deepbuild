// Issue #378: scene3d's output pass: exposure, the tone map and the sRGB encode, from the linear
// target into the slot. It's the one pass that writes the final frame. Issue #418: the finish in
// it, each effect an identity at its default: the white balance before the curve, the ASC CDL and
// saturation after it, and the deband dither after the encode, just before the target quantizes.

struct Tone {
    exposure: f32,
    map: u32,
    white: f32,
    contrast: f32,
    // 0 encodes once; the planted outputs: 1 encodes twice, 2 not at all.
    encode: u32,
    // The deband's amplitude in 8-bit steps, 0 with it off.
    deband: f32,
    saturation: f32,
    // 1 applies the grade (white balance and CDL); 0 skips it, the identity.
    graded: u32,
    // Where the curves end (#177): 1 for SDR, the display's headroom for the HDR surface.
    top: f32,
    // #458's planted output: 1 applies the exposure after the tone map.
    late: u32,
    lut_size: u32,
    lut_kind: u32,
    // The white balance's rows on linear sRGB.
    wb0: vec4<f32>,
    wb1: vec4<f32>,
    wb2: vec4<f32>,
    slope: vec4<f32>,
    offset: vec4<f32>,
    power: vec4<f32>,
    lut_lo: vec4<f32>,
    lut_hi: vec4<f32>,
    place: vec4<i32>,
};

@group(0) @binding(0) var linear_target: texture_2d<f32>;
@group(0) @binding(1) var<uniform> tone: Tone;
// What the passes after the finish draw over the frame (status marks and the legend): the
// deband leaves those pixels undithered (#418). One clear texel when nothing does.
@group(0) @binding(2) var covered: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> lut: array<vec4<f32>>;

@vertex
fn out_vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
    let x = f32((vi << 1u) & 2u);
    let y = f32(vi & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

fn srgb_encode(x: vec3<f32>) -> vec3<f32> {
    let v = clamp(x, vec3<f32>(0.0), vec3<f32>(1.0));
    let lo = v * 12.92;
    let hi = 1.055 * pow(v, vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(hi, lo, v <= vec3<f32>(0.0031308));
}

fn filmic(x: vec3<f32>) -> vec3<f32> {
    let v = max(x, vec3<f32>(0.0));
    return clamp((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn agx_curve(x: f32, top: f32) -> f32 {
    let c = tone.contrast;
    let white = tone.white;
    if !(x > 0.0) {
        return 0.0;
    }
    let a = (1.0 / 0.18 - 1.0) * pow(0.18, c);
    if x <= 0.18 {
        let xc = pow(x, c);
        return xc / (xc + a);
    }
    if x >= white {
        return top;
    }
    let shoulder = top - 0.18;
    let s = pow(0.18, c) + a;
    let k = c * pow(0.18, c - 1.0) * a / (s * s);
    let w = k * (white - 0.18) * (white - 0.18) / shoulder;
    let d = x - 0.18;
    return 0.18 + k * d * (1.0 + d / w) / (1.0 + k * d / shoulder);
}

fn agx(x: vec3<f32>, top: f32) -> vec3<f32> {
    let inset = mat3x3<f32>(
        0.856627153315983, 0.137318972929847, 0.11189821299995,
        0.0951212405381588, 0.761241990602591, 0.0767994186031903,
        0.0482516061458583, 0.101439036467562, 0.811302368396859,
    );
    let outset = mat3x3<f32>(
        1.1271005818144368, -0.1413297634984383, -0.14132976349843826,
        -0.11060664309660323, 1.157823702216272, -0.11060664309660294,
        -0.016493938717834573, -0.016493938717834257, 1.2519364065950405,
    );
    let v = inset * max(x, vec3<f32>(0.0));
    let curved = vec3<f32>(agx_curve(v.r, top), agx_curve(v.g, top), agx_curve(v.b, top));
    return clamp(outset * curved, vec3<f32>(0.0), vec3<f32>(top));
}

fn neutral(x: vec3<f32>, top: f32) -> vec3<f32> {
    let start = 0.8 - 0.04;
    let desat = 0.15;
    let m = min(x.r, min(x.g, x.b));
    let offset = select(0.04, m - 6.25 * m * m, m < 0.08);
    var c = x - offset;
    let peak = max(c.r, max(c.g, c.b));
    if peak < start {
        return clamp(c, vec3<f32>(0.0), vec3<f32>(top));
    }
    let d = top - start;
    let new_peak = top - d * d / (peak + d - start);
    c = c * (new_peak / peak);
    let g = 1.0 - 1.0 / (desat * (peak - new_peak) + 1.0);
    return clamp(mix(c, vec3<f32>(new_peak), g), vec3<f32>(0.0), vec3<f32>(top));
}

// The deband's integer hash of a pixel and a lane (lowbias32), as finish.rs has it.
fn hash(x: u32, y: u32, lane: u32) -> u32 {
    var h = x * 0x8da6b343u + y * 0xd8163841u + lane * 0xcb1ab31fu;
    h = h ^ (h >> 16u);
    h = h * 0x7feb352du;
    h = h ^ (h >> 15u);
    h = h * 0x846ca68bu;
    h = h ^ (h >> 16u);
    return h;
}

// A triangular dither of `tone.deband` 8-bit steps at pixel `p`, in (−deband, deband) steps.
fn dither(p: vec2<u32>) -> f32 {
    let a = f32(hash(p.x, p.y, 0u) >> 8u) / 16777216.0;
    let b = f32(hash(p.x, p.y, 1u) >> 8u) / 16777216.0;
    return (a + b - 1.0) * tone.deband;
}

@fragment
fn out_fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    let px = vec2<i32>(p.xy);
    let own = px - tone.place.xy;
    let whole = any(vec2<i32>(textureDimensions(linear_target)) != tone.place.zw);
    var encoded = finish(textureLoad(linear_target, select(own, px, whole), 0).rgb, tone.top);
    if tone.deband > 0.0 {
        let dims = textureDimensions(covered);
        let at = min(vec2<u32>(own), dims - vec2<u32>(1u));
        let under = select(0.0, textureLoad(covered, at, 0).r, all(dims > vec2<u32>(1u)));
        if under == 0.0 {
            encoded = encoded + vec3<f32>(dither(vec2<u32>(own)) / 255.0);
        }
    }
    return vec4<f32>(encoded, 1.0);
}

fn lut_at(i: vec3<u32>) -> vec3<f32> {
    return lut[i.x + (i.y + i.z * tone.lut_size) * tone.lut_size].rgb;
}

fn transformed(v: vec3<f32>) -> vec3<f32> {
    if tone.lut_kind == 0u {
        return v;
    }
    let t = clamp((v - tone.lut_lo.rgb) / (tone.lut_hi.rgb - tone.lut_lo.rgb), vec3<f32>(0.0), vec3<f32>(1.0));
    if tone.lut_kind == 2u {
        let m = clamp(vec3<f32>(dot(lut[0].xyz, t), dot(lut[1].xyz, t), dot(lut[2].xyz, t)), vec3<f32>(0.0), vec3<f32>(1.0));
        return pow(m, lut[3].xyz);
    }
    let at = t * f32(tone.lut_size - 1u);
    let base = min(vec3<u32>(floor(at)), vec3<u32>(tone.lut_size - 2u));
    let f = at - vec3<f32>(base);
    let c000 = lut_at(base);
    let c111 = lut_at(base + vec3<u32>(1u, 1u, 1u));
    if f.r > f.g {
        if f.g > f.b {
            return (1.0 - f.r) * c000 + (f.r - f.g) * lut_at(base + vec3<u32>(1u, 0u, 0u))
                + (f.g - f.b) * lut_at(base + vec3<u32>(1u, 1u, 0u)) + f.b * c111;
        }
        if f.r > f.b {
            return (1.0 - f.r) * c000 + (f.r - f.b) * lut_at(base + vec3<u32>(1u, 0u, 0u))
                + (f.b - f.g) * lut_at(base + vec3<u32>(1u, 0u, 1u)) + f.g * c111;
        }
        return (1.0 - f.b) * c000 + (f.b - f.r) * lut_at(base + vec3<u32>(0u, 0u, 1u))
            + (f.r - f.g) * lut_at(base + vec3<u32>(1u, 0u, 1u)) + f.g * c111;
    }
    if f.b > f.g {
        return (1.0 - f.b) * c000 + (f.b - f.g) * lut_at(base + vec3<u32>(0u, 0u, 1u))
            + (f.g - f.r) * lut_at(base + vec3<u32>(0u, 1u, 1u)) + f.r * c111;
    }
    if f.b > f.r {
        return (1.0 - f.g) * c000 + (f.g - f.b) * lut_at(base + vec3<u32>(0u, 1u, 0u))
            + (f.b - f.r) * lut_at(base + vec3<u32>(0u, 1u, 1u)) + f.r * c111;
    }
    return (1.0 - f.g) * c000 + (f.g - f.r) * lut_at(base + vec3<u32>(0u, 1u, 0u))
        + (f.r - f.b) * lut_at(base + vec3<u32>(1u, 1u, 0u)) + f.b * c111;
}

fn cdl(x: vec3<f32>, top: f32) -> vec3<f32> {
    let v = pow(clamp(x * tone.slope.rgb + tone.offset.rgb, vec3<f32>(0.0), vec3<f32>(top)), tone.power.rgb);
    let l = dot(v, vec3<f32>(0.2126, 0.7152, 0.0722));
    return vec3<f32>(l) + tone.saturation * (v - vec3<f32>(l));
}

// The look's tone curve on an exposed linear value, into [0, top]: agx and neutral end their
// shoulders at `top`, none clips there and filmic stays SDR (#177). A `top` of 1 is SDR.
fn tone_curve(linear: vec3<f32>, top: f32) -> vec3<f32> {
    if tone.map == 1u {
        return filmic(linear);
    } else if tone.map == 2u {
        return agx(linear, top);
    } else if tone.map == 3u {
        return neutral(linear, top);
    }
    return clamp(linear, vec3<f32>(0.0), vec3<f32>(top));
}

// The `tone` call (#418): the curve alone over an input, before any encode; alpha passes through.
@fragment
fn tone_fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    let v = textureLoad(linear_target, vec2<i32>(p.xy), 0);
    var linear = v.rgb;
    if tone.graded == 1u {
        linear = vec3<f32>(dot(tone.wb0.xyz, linear), dot(tone.wb1.xyz, linear), dot(tone.wb2.xyz, linear));
    }
    var mapped = tone_curve(linear, tone.top);
    if tone.graded == 1u {
        mapped = clamp(cdl(mapped, tone.top), vec3<f32>(0.0), vec3<f32>(tone.top));
    }
    return vec4<f32>(transformed(mapped), v.a);
}

// A linear value through the exposure, the white balance, the tone map and the CDL, rolled off
// to `top`: linear light before the encode.
fn finish_linear(value: vec3<f32>, top: f32) -> vec3<f32> {
    var linear = value * tone.exposure;
    if tone.late == 1u {
        linear = value;
    }
    if tone.graded == 1u {
        linear = vec3<f32>(dot(tone.wb0.xyz, linear), dot(tone.wb1.xyz, linear), dot(tone.wb2.xyz, linear));
    }
    var mapped = tone_curve(linear, top);
    if tone.late == 1u {
        mapped = mapped * tone.exposure;
    }
    if tone.graded == 1u {
        mapped = clamp(cdl(mapped, top), vec3<f32>(0.0), vec3<f32>(top));
    }
    return mapped;
}

// A linear value through the exposure, the white balance, the tone map, the CDL and the sRGB
// encode.
fn finish(value: vec3<f32>, top: f32) -> vec3<f32> {
    let mapped = transformed(finish_linear(value, top));
    var encoded = srgb_encode(mapped);
    if tone.encode == 1u {
        encoded = srgb_encode(encoded);
    } else if tone.encode == 2u {
        encoded = mapped;
    }
    return encoded;
}
