struct Instance {
    @location(0) rect: vec4<f32>,
    @location(1) clip: vec4<f32>,
    @location(2) color: vec4<f32>,
    @location(3) border_color: vec4<f32>,
    @location(4) border: vec4<f32>,
    @location(5) radii: vec4<f32>,
    @location(6) uv: vec4<f32>,
    @location(7) params: vec4<f32>,
}

struct Out {
    @builtin(position) position: vec4<f32>,
    @location(0) at: vec2<f32>,
    @location(1) @interpolate(flat) rect: vec4<f32>,
    @location(2) @interpolate(flat) clip: vec4<f32>,
    @location(3) @interpolate(flat) color: vec4<f32>,
    @location(4) @interpolate(flat) border_color: vec4<f32>,
    @location(5) @interpolate(flat) border: vec4<f32>,
    @location(6) @interpolate(flat) radii: vec4<f32>,
    @location(7) uv: vec2<f32>,
    @location(8) @interpolate(flat) params: vec4<f32>,
}

@group(0) @binding(0) var<uniform> screen: vec4<f32>;
@group(0) @binding(1) var atlas: texture_2d_array<f32>;
@group(0) @binding(2) var linear: sampler;
@group(1) @binding(0) var picture: texture_2d<f32>;

const QUAD: f32 = 0.0;
const SHADOW: f32 = 1.0;
const GLYPH: f32 = 2.0;
const IMAGE: f32 = 3.0;

@vertex
fn vs(@builtin(vertex_index) corner_index: u32, i: Instance) -> Out {
    let corner = vec2<f32>(f32(corner_index & 1u), f32(corner_index >> 1u));
    let at = i.rect.xy + corner * i.rect.zw;
    var out: Out;
    out.position = vec4<f32>(at.x / screen.x * 2.0 - 1.0, 1.0 - at.y / screen.y * 2.0, 0.0, 1.0);
    out.at = at;
    out.rect = i.rect;
    out.clip = i.clip;
    out.color = i.color;
    out.border_color = i.border_color;
    out.border = i.border;
    out.radii = i.radii;
    out.uv = i.uv.xy + corner * i.uv.zw;
    out.params = i.params;
    return out;
}

fn corner_radius(p: vec2<f32>, center: vec2<f32>, radii: vec4<f32>) -> f32 {
    if p.x < center.x {
        if p.y < center.y {
            return radii.x;
        }
        return radii.w;
    }
    if p.y < center.y {
        return radii.y;
    }
    return radii.z;
}

fn rounded_box(p: vec2<f32>, origin: vec2<f32>, size: vec2<f32>, radii: vec4<f32>) -> f32 {
    let half = size * 0.5;
    let center = origin + half;
    let r = min(corner_radius(p, center, radii), min(half.x, half.y));
    let q = abs(p - center) - half + vec2<f32>(r, r);
    return length(max(q, vec2<f32>(0.0, 0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn clip_coverage(p: vec2<f32>, clip: vec4<f32>) -> f32 {
    let inside = p.x >= clip.x && p.y >= clip.y && p.x < clip.x + clip.z && p.y < clip.y + clip.w;
    return select(0.0, 1.0, inside);
}

fn premultiplied(c: vec4<f32>) -> vec4<f32> {
    return vec4<f32>(c.rgb * c.a, c.a);
}

@fragment
fn fs(in: Out) -> @location(0) vec4<f32> {
    let clip = clip_coverage(in.at, in.clip);
    if clip == 0.0 {
        discard;
    }
    let kind = in.params.x;
    if kind == GLYPH {
        let coverage = textureSampleLevel(atlas, linear, in.uv, i32(in.params.w), 0.0).r;
        return premultiplied(vec4<f32>(in.color.rgb, in.color.a * coverage));
    }
    if kind == IMAGE {
        var c = textureSampleLevel(picture, linear, in.uv, 0.0);
        if in.params.z > 0.5 {
            let g = dot(c.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
            c = vec4<f32>(g, g, g, c.a);
        }
        let d = rounded_box(in.at, in.rect.xy, in.rect.zw, in.radii);
        let edge = clamp(0.5 - d, 0.0, 1.0);
        return premultiplied(vec4<f32>(c.rgb, c.a * edge * in.color.a));
    }
    if kind == SHADOW {
        let blur = max(in.params.y, 0.5);
        let inner = in.rect.xy + vec2<f32>(blur, blur);
        let size = in.rect.zw - vec2<f32>(blur, blur) * 2.0;
        let d = rounded_box(in.at, inner, size, in.radii);
        let alpha = 1.0 - smoothstep(-blur, blur, d);
        return premultiplied(vec4<f32>(in.color.rgb, in.color.a * alpha));
    }
    let outer = rounded_box(in.at, in.rect.xy, in.rect.zw, in.radii);
    let outer_edge = clamp(0.5 - outer, 0.0, 1.0);
    let b = in.border;
    let inner_origin = in.rect.xy + vec2<f32>(b.w, b.x);
    let inner_size = in.rect.zw - vec2<f32>(b.y + b.w, b.x + b.z);
    let inner_radii = max(in.radii - vec4<f32>(max(b.x, b.w), max(b.x, b.y), max(b.z, b.y), max(b.z, b.w)), vec4<f32>(0.0));
    var inside = 1.0;
    if b.x + b.y + b.z + b.w > 0.0 {
        let inner = rounded_box(in.at, inner_origin, max(inner_size, vec2<f32>(0.0)), inner_radii);
        inside = clamp(0.5 - inner, 0.0, 1.0);
    }
    let fill = premultiplied(in.color);
    let edge = premultiplied(in.border_color);
    let c = fill * inside + edge * (1.0 - inside);
    return c * outer_edge;
}

struct PathIn {
    @location(0) at: vec2<f32>,
    @location(1) color: vec4<f32>,
    @location(2) clip: vec4<f32>,
}

struct PathOut {
    @builtin(position) position: vec4<f32>,
    @location(0) at: vec2<f32>,
    @location(1) @interpolate(flat) color: vec4<f32>,
    @location(2) @interpolate(flat) clip: vec4<f32>,
}

@vertex
fn path_vs(v: PathIn) -> PathOut {
    var out: PathOut;
    out.position = vec4<f32>(v.at.x / screen.x * 2.0 - 1.0, 1.0 - v.at.y / screen.y * 2.0, 0.0, 1.0);
    out.at = v.at;
    out.color = v.color;
    out.clip = v.clip;
    return out;
}

@fragment
fn path_fs(in: PathOut) -> @location(0) vec4<f32> {
    if clip_coverage(in.at, in.clip) == 0.0 {
        discard;
    }
    return premultiplied(in.color);
}
