// Copyright 2026 the Vello Authors
// SPDX-License-Identifier: Apache-2.0 OR MIT

struct View {
    size: vec2<f32>,
    shift: vec2<f32>,
}

struct Paint {
    color: vec4<f32>,
    m: vec4<f32>,
    t: vec4<f32>,
    k: vec4<u32>,
    g: vec4<f32>,
}

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> instances: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read> alphas: array<u32>;
@group(0) @binding(3) var<storage, read> paints: array<Paint>;
@group(0) @binding(4) var<storage, read> luts: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> rects: array<vec4<f32>>;
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var backdrop: texture_2d<f32>;
@group(1) @binding(2) var mask: texture_2d<f32>;

struct Strip {
    @builtin(position) pos: vec4<f32>,
    @location(0) @interpolate(flat) x0: u32,
    @location(1) @interpolate(flat) y0: u32,
    @location(2) @interpolate(flat) alpha: u32,
    @location(3) @interpolate(flat) paint: u32,
}

@vertex
fn vs_strip(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Strip {
    let s = instances[i];
    let x0 = s.x & 0xffffu;
    let x1 = s.x >> 16u;
    let y0 = s.y & 0xffffu;
    let rows = s.y >> 16u;
    let corner = array<vec2<u32>, 6>(
        vec2(0u, 0u), vec2(1u, 0u), vec2(0u, 1u), vec2(0u, 1u), vec2(1u, 0u), vec2(1u, 1u),
    )[v];
    let x = f32(select(x0, x1, corner.x == 1u));
    let y = f32(y0 + corner.y * rows);
    var out: Strip;
    let at = vec2(x, y) + view.shift;
    out.pos = vec4(at.x / view.size.x * 2.0 - 1.0, 1.0 - at.y / view.size.y * 2.0, 0.0, 1.0);
    out.x0 = x0;
    out.y0 = y0;
    out.alpha = s.z;
    out.paint = s.w;
    return out;
}

fn on_canvas(s: Strip) -> vec2<f32> {
    return s.pos.xy - view.shift;
}

fn coverage(s: Strip) -> f32 {
    if s.alpha == 0xffffffffu {
        return 1.0;
    }
    if (s.alpha & 0x80000000u) != 0u {
        let r = rects[s.alpha & 0x7fffffffu];
        let p = floor(on_canvas(s));
        let c = clamp(min(r.zw, p + 1.0) - max(r.xy, p), vec2(0.0), vec2(1.0));
        return floor(c.x * c.y * 255.0 + 0.5) / 255.0;
    }
    let c = on_canvas(s);
    let col = u32(c.x) - s.x0;
    let row = u32(c.y) - s.y0;
    let idx = s.alpha + col * 4u + row;
    return f32((alphas[idx >> 2u] >> ((idx & 3u) * 8u)) & 0xffu) / 255.0;
}

fn mapped(p: Paint, at: vec2<f32>) -> vec2<f32> {
    return vec2(p.m.x * at.x + p.m.z * at.y + p.t.x, p.m.y * at.x + p.m.w * at.y + p.t.y);
}

fn extend_t(v: f32, e: u32) -> f32 {
    switch e {
        case 1u: {
            return v - floor(v);
        }
        case 2u: {
            return clamp(abs((v - 1.0) - 2.0 * floor((v - 1.0) * 0.5) - 1.0), 0.0, 1.0);
        }
        default: {
            return clamp(v, 0.0, 1.0);
        }
    }
}

fn unit_angle(x: f32, y: f32) -> f32 {
    let xa = abs(x);
    let ya = abs(y);
    let hi = max(xa, ya);
    if hi == 0.0 {
        return 0.0;
    }
    let slope = min(xa, ya) / hi;
    let s = slope * slope;
    let a = fma(-7.0547382e-3, s, 2.476102e-2);
    let b = fma(a, s, -5.185397e-2);
    let c = fma(b, s, 0.15912117);
    var phi = slope * c;
    if xa < ya {
        phi = 0.25 - phi;
    }
    if x < 0.0 {
        phi = 0.5 - phi;
    }
    if y < 0.0 {
        phi = 1.0 - phi;
    }
    return phi;
}

fn gradient(p: Paint, at: vec2<f32>) -> vec4<f32> {
    let q = mapped(p, at);
    let x = q.x;
    let y = q.y;
    let flags = p.k.y;
    var t = x;
    var valid = true;
    switch p.k.x {
        case 2u: {
            t = fma(sqrt(fma(x, x, y * y)), p.g.z, p.g.y);
        }
        case 3u: {
            let p1 = fma(y, -y, p.g.y);
            valid = p1 >= 0.0;
            t = x + sqrt(max(p1, 0.0));
        }
        case 4u: {
            let on_circle = (flags & 0x200u) != 0u;
            let well = (flags & 0x400u) != 0u;
            let swapped = (flags & 0x800u) != 0u;
            let native = (flags & 0x1000u) != 0u;
            let past = (flags & 0x2000u) != 0u;
            if on_circle {
                t = fma(y, y / x, x);
                valid = x != 0.0;
            } else if well {
                t = fma(x, -p.g.y, sqrt(fma(x, x, y * y)));
            } else {
                let r2 = fma(x, x, -(y * y));
                valid = r2 >= 0.0;
                let r = sqrt(max(r2, 0.0));
                if swapped || past {
                    t = fma(x, -p.g.y, -r);
                } else {
                    t = fma(x, -p.g.y, r);
                }
            }
            if !well && t <= 0.0 {
                valid = false;
            }
            if past {
                t = -t;
            }
            if !native {
                t = t + p.g.z;
            }
            if swapped {
                t = 1.0 - t;
            }
        }
        case 5u: {
            t = (unit_angle(x, y) * 6.2831855 - p.g.y) * p.g.z;
        }
        default: {}
    }
    if !valid {
        return vec4(0.0);
    }
    let e = extend_t(t, flags & 3u);
    let idx = min(u32(max(e * p.g.x, 0.0)), p.k.w - 1u);
    return luts[p.k.z + idx];
}

fn euclid(t: f32, m: f32) -> f32 {
    let q = round(t * (1.0 / m));
    let r = fma(q, -m, t);
    return select(r, r + m, r < 0.0);
}

fn extend_i(v: f32, e: u32, m: f32) -> f32 {
    switch e {
        case 1u: {
            return euclid(floor(v), m);
        }
        case 2u: {
            let period = m + m;
            let r = euclid(floor(v), period);
            return select(r, period - 1.0 - r, r >= m);
        }
        default: {
            return max(min(v, m - 1.0), 0.0);
        }
    }
}

fn texel(p: Paint, x: f32, y: f32) -> vec4<f32> {
    let xi = extend_i(x, p.k.y & 3u, p.t.z);
    let yi = extend_i(y, (p.k.y >> 2u) & 3u, p.t.w);
    return textureLoad(image, vec2<i32>(i32(p.g.x) + i32(xi), i32(p.g.y) + i32(yi)), 0);
}

fn cubic(t: f32) -> vec4<f32> {
    let b = 1.0 / 3.0;
    let c = 1.0 / 3.0;
    let w0 = fma(fma(fma(t, -(1.0 / 6.0) * b - c, (3.0 / 6.0) * b + 2.0 * c), t, -(3.0 / 6.0) * b - c), t, (1.0 / 6.0) * b);
    let w1 = fma(fma(fma(t, 2.0 - (9.0 / 6.0) * b - c, -3.0 + (12.0 / 6.0) * b + c), t, 0.0), t, 1.0 - (2.0 / 6.0) * b);
    let w2 = fma(fma(fma(t, -2.0 + (9.0 / 6.0) * b + c, 3.0 - (15.0 / 6.0) * b - 2.0 * c), t, (3.0 / 6.0) * b + c), t, (1.0 / 6.0) * b);
    let w3 = fma(fma(fma(t, (1.0 / 6.0) * b + c, -c), t, 0.0), t, 0.0);
    return vec4(w0, w1, w2, w3);
}

fn pattern(p: Paint, at: vec2<f32>) -> vec4<f32> {
    let q = mapped(p, at);
    let quality = (p.k.y >> 4u) & 3u;
    var c = vec4(0.0);
    if quality == 0u {
        c = texel(p, q.x, q.y);
    } else {
        let s = q + 0.5;
        let base = floor(s);
        let f = s - base;
        if quality == 1u {
            let cx = vec2(1.0 - f.x, f.x);
            let cy = vec2(1.0 - f.y, f.y);
            for (var i = 0u; i < 2u; i++) {
                for (var j = 0u; j < 2u; j++) {
                    let w = cx[i] * cy[j];
                    c = fma(vec4(w), texel(p, base.x - 1.0 + f32(i), base.y - 1.0 + f32(j)) * 255.0, c);
                }
            }
            c = c * (1.0 / 255.0);
        } else {
            let cx = cubic(f.x);
            let cy = cubic(f.y);
            for (var i = 0u; i < 4u; i++) {
                for (var j = 0u; j < 4u; j++) {
                    let w = cx[i] * cy[j];
                    c = fma(vec4(w), texel(p, base.x - 2.0 + f32(i), base.y - 2.0 + f32(j)) * 255.0, c);
                }
            }
            c = c * (1.0 / 255.0);
            c = max(min(min(c, vec4(c.a)), vec4(1.0)), vec4(0.0));
        }
    }
    switch (p.k.y >> 6u) & 3u {
        case 1u: {
            c = p.color * c.a;
        }
        case 2u: {
            c = c * p.color;
        }
        default: {}
    }
    return c;
}

fn painted(p: Paint, at: vec2<f32>) -> vec4<f32> {
    switch p.k.x {
        case 0u: {
            return p.color;
        }
        case 6u: {
            return pattern(p, at);
        }
        default: {
            return gradient(p, at);
        }
    }
}

@fragment
fn fs_strip(s: Strip) -> @location(0) vec4<f32> {
    return painted(paints[s.paint], on_canvas(s)) * coverage(s);
}

fn unpremultiply(c: vec3<f32>, a: f32) -> vec3<f32> {
    return select(c / a, vec3(0.0), a == 0.0);
}

fn hard_light(s: f32, b: f32) -> f32 {
    return select(b + (2.0 * s - 1.0) - b * (2.0 * s - 1.0), b * (2.0 * s), s <= 0.5);
}

fn soft_light(s: f32, b: f32) -> f32 {
    let d = select(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, b <= 0.25);
    return select(b + (2.0 * s - 1.0) * (d - b), b - (1.0 - 2.0 * s) * b * (1.0 - b), s <= 0.5);
}

fn dodge(s: f32, b: f32) -> f32 {
    if b == 0.0 {
        return 0.0;
    }
    if s == 1.0 {
        return 1.0;
    }
    return min(1.0, b / (1.0 - s));
}

fn burn(s: f32, b: f32) -> f32 {
    if b == 1.0 {
        return 1.0;
    }
    if s == 0.0 {
        return 0.0;
    }
    return 1.0 - min(1.0, (1.0 - b) / s);
}

fn lum(c: vec3<f32>) -> f32 {
    return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
}

fn sat(c: vec3<f32>) -> f32 {
    return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

fn clip_color(c: vec3<f32>) -> vec3<f32> {
    let l = lum(c);
    let n = min(c.r, min(c.g, c.b));
    let x = max(c.r, max(c.g, c.b));
    var o = c;
    if n < 0.0 {
        o = l + ((o - l) * l) / (l - n);
    }
    if x > 1.0 {
        o = l + ((o - l) * (1.0 - l)) / (x - l);
    }
    return o;
}

fn set_lum(c: vec3<f32>, l: f32) -> vec3<f32> {
    return clip_color(c + (l - lum(c)));
}

fn set_sat(c: vec3<f32>, s: f32) -> vec3<f32> {
    let mn = min(c.r, min(c.g, c.b));
    let mx = max(c.r, max(c.g, c.b));
    let range = mx - mn;
    return select((c - mn) * s / range, vec3(0.0), range == 0.0);
}

fn mixed(s: vec3<f32>, b: vec3<f32>, mode: u32) -> vec3<f32> {
    switch mode {
        case 1u: {
            return s * b;
        }
        case 2u: {
            return b + s - s * b;
        }
        case 3u: {
            return vec3(hard_light(b.r, s.r), hard_light(b.g, s.g), hard_light(b.b, s.b));
        }
        case 4u: {
            return min(s, b);
        }
        case 5u: {
            return max(s, b);
        }
        case 6u: {
            return vec3(dodge(s.r, b.r), dodge(s.g, b.g), dodge(s.b, b.b));
        }
        case 7u: {
            return vec3(burn(s.r, b.r), burn(s.g, b.g), burn(s.b, b.b));
        }
        case 8u: {
            return vec3(hard_light(s.r, b.r), hard_light(s.g, b.g), hard_light(s.b, b.b));
        }
        case 9u: {
            return vec3(soft_light(s.r, b.r), soft_light(s.g, b.g), soft_light(s.b, b.b));
        }
        case 10u: {
            return abs(s - b);
        }
        case 11u: {
            return (s + b) - 2.0 * (s * b);
        }
        case 12u: {
            return set_lum(set_sat(s, sat(b)), lum(b));
        }
        case 13u: {
            return set_lum(set_sat(b, sat(s)), lum(b));
        }
        case 14u: {
            return set_lum(s, lum(b));
        }
        case 15u: {
            return set_lum(b, lum(s));
        }
        default: {
            return s;
        }
    }
}

fn code(c: vec4<f32>) -> vec4<f32> {
    return round(clamp(c, vec4(0.0), vec4(1.0)) * 255.0) / 255.0;
}

fn blend(color: vec4<f32>, backdrop: vec4<f32>, mode: u32) -> vec4<f32> {
    if mode == 0u {
        return color;
    }
    let src = code(color);
    let bg = code(backdrop);
    let us = unpremultiply(src.rgb, src.a);
    let ub = unpremultiply(bg.rgb, bg.a);
    let m = mixed(us, ub, mode);
    return vec4(((1.0 - bg.a) * us + bg.a * m) * src.a, src.a);
}

fn compose(s: vec4<f32>, b: vec4<f32>, mode: u32) -> vec4<f32> {
    switch mode {
        case 0u: {
            return vec4(0.0);
        }
        case 1u: {
            return s;
        }
        case 2u: {
            return b;
        }
        case 4u: {
            return b + s * (1.0 - b.a);
        }
        case 5u: {
            return s * b.a;
        }
        case 6u: {
            return b * s.a;
        }
        case 7u: {
            return s * (1.0 - b.a);
        }
        case 8u: {
            return b * (1.0 - s.a);
        }
        case 9u: {
            return s * b.a + b * (1.0 - s.a);
        }
        case 10u: {
            return b * s.a + s * (1.0 - b.a);
        }
        case 11u: {
            return s * (1.0 - b.a) + b * (1.0 - s.a);
        }
        case 12u, 13u: {
            return min(s + b, vec4(1.0));
        }
        default: {
            return s + b * (1.0 - s.a);
        }
    }
}

@fragment
fn fs_pop(s: Strip) -> @location(0) vec4<f32> {
    let p = paints[s.paint];
    let at = vec2<i32>(s.pos.xy);
    var src = textureLoad(image, at, 0) * p.color.x;
    if p.k.z != 0u {
        src = src * textureLoad(mask, vec2<i32>(on_canvas(s)), 0).r;
    }
    let bg = textureLoad(backdrop, at, 0);
    let res = compose(blend(src, bg, p.k.x), bg, p.k.y);
    let c = coverage(s);
    return c * res + (1.0 - c) * bg;
}

@vertex
fn vs_full(@builtin(vertex_index) v: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2(f32((v << 1u) & 2u), f32(v & 2u));
    return vec4(uv * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}

@fragment
fn fs_wipe() -> @location(0) vec4<f32> {
    return vec4(0.0);
}

@fragment
fn fs_blit(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(image, vec2<i32>(pos.xy), 0);
}
