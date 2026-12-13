struct DataVolume {
    center: vec4<f32>,
    ax: vec4<f32>,
    ay: vec4<f32>,
    az: vec4<f32>,
    dims: vec4<f32>,
    window: vec4<f32>,
    stops: array<vec4<f32>, 8>,
    at: array<vec4<f32>, 2>,
    planes: array<vec4<f32>, 3>,
    plant: vec4<u32>,
};

@group(2) @binding(33) var<uniform> data_volume: DataVolume;
@group(2) @binding(34) var data_grid: texture_3d<f32>;

const DATA_FIRST_ABOVE: f32 = 0.1;

fn data_srgb_encode(c: vec3<f32>) -> vec3<f32> {
    let x = max(c, vec3<f32>(0.0));
    return select(1.055 * pow(x, vec3<f32>(1.0 / 2.4)) - 0.055, 12.92 * x, x <= vec3<f32>(0.0031308));
}

fn data_stop_at(i: u32) -> f32 {
    return data_volume.at[i / 4u][i % 4u];
}

fn data_ramp(w: f32) -> vec4<f32> {
    let n = u32(data_volume.window.z + 0.5);
    var lo = 0u;
    for (var i = 1u; i < n; i++) {
        if data_stop_at(i) <= w {
            lo = i;
        }
    }
    let hi = min(lo + 1u, n - 1u);
    let a = data_stop_at(lo);
    let b = data_stop_at(hi);
    var f = 0.0;
    if hi != lo && b > a {
        f = clamp((w - a) / (b - a), 0.0, 1.0);
    }
    let s = data_volume.stops[lo];
    let e = data_volume.stops[hi];
    let opacity = mix(s.w, e.w, f);
    if data_volume.plant.y != 0u {
        let srgb = mix(data_srgb_encode(from_oklab(s.xyz)), data_srgb_encode(from_oklab(e.xyz)), f);
        return vec4<f32>(srgb_decode(srgb), opacity);
    }
    return vec4<f32>(max(from_oklab(mix(s.xyz, e.xyz, f)), vec3<f32>(0.0)), opacity);
}

fn data_half() -> vec3<f32> {
    return vec3<f32>(data_volume.ax.w, data_volume.ay.w, data_volume.az.w);
}

fn data_value(lp: vec3<f32>) -> f32 {
    let dims = data_volume.dims.xyz;
    let g = (lp / (2.0 * data_half()) + 0.5) * dims - 0.5;
    let base = vec3<i32>(floor(g));
    let f = g - floor(g);
    let top = vec3<i32>(dims) - vec3<i32>(1);
    var v = array<f32, 8>();
    for (var k = 0; k < 8; k++) {
        let o = vec3<i32>(k & 1, (k >> 1) & 1, (k >> 2) & 1);
        v[k] = textureLoad(data_grid, clamp(base + o, vec3<i32>(0), top), 0).r;
    }
    let x0 = mix(v[0], v[1], f.x);
    let x1 = mix(v[2], v[3], f.x);
    let x2 = mix(v[4], v[5], f.x);
    let x3 = mix(v[6], v[7], f.x);
    return mix(mix(x0, x1, f.y), mix(x2, x3, f.y), f.z);
}

fn data_windowed(v: f32) -> f32 {
    let w = data_volume.window;
    return clamp((v - w.x) / max(w.y - w.x, 1e-30), 0.0, 1.0);
}

fn data_span(lo: vec3<f32>, ld: vec3<f32>) -> vec2<f32> {
    let half = data_half();
    var t0 = -1e30;
    var t1 = 1e30;
    for (var k = 0; k < 3; k++) {
        if abs(ld[k]) < 1e-12 {
            if abs(lo[k]) > half[k] {
                return vec2<f32>(1.0, -1.0);
            }
            continue;
        }
        let a = (-half[k] - lo[k]) / ld[k];
        let b = (half[k] - lo[k]) / ld[k];
        t0 = max(t0, min(a, b));
        t1 = min(t1, max(a, b));
    }
    return vec2<f32>(t0, t1);
}

@fragment
fn data_volume_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let at = vec2<i32>(floor(pos.xy));
    let ndc = vec2<f32>(pos.x / frame.viewport.x * 2.0 - 1.0, 1.0 - pos.y / frame.viewport.y * 2.0);
    let near = volume_ray_point(ndc, 1.0 - frame.px.w);
    let dir = normalize(volume_ray_point(ndc, mix(1.0 - frame.px.w, frame.px.w, 0.5)) - near);
    let o = select(near, frame.eye.xyz, frame.viewport.w > 0.5);
    let z = textureLoad(volume_depth, at, 0);
    var reach = 1e30;
    if z != frame.px.w {
        reach = distance(o, volume_ray_point(ndc, z));
    }
    let r = o - data_volume.center.xyz;
    let axes = mat3x3<f32>(data_volume.ax.xyz, data_volume.ay.xyz, data_volume.az.xyz);
    let lo = r * axes;
    let ld = dir * axes;
    let span = data_span(lo, ld);
    let t0 = max(span.x, 0.0);
    var t1 = min(span.y, reach);
    if t1 <= t0 {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    var sliced = false;
    let planes = u32(data_volume.window.w + 0.5);
    for (var k = 0u; k < planes; k++) {
        let p = data_volume.planes[k];
        let along = dot(p.xyz, ld);
        if abs(along) < 1e-12 {
            continue;
        }
        let ts = (p.w - dot(p.xyz, lo)) / along;
        if ts > t0 && ts < t1 {
            t1 = ts;
            sliced = true;
        }
    }
    let steps = max(u32(data_volume.center.w + 0.5), 1u);
    let step = (t1 - t0) / f32(steps);
    let offset = volume_hash(u32(at.x), u32(at.y), 0u, 0xd47au);
    var behind = vec4<f32>(0.0, 0.0, 0.0, 1.0);
    if sliced {
        let face = data_ramp(data_windowed(data_value(lo + ld * t1)));
        behind = vec4<f32>(face.rgb, 0.0);
    }
    if data_volume.dims.w > 1.5 {
        return behind;
    }
    if data_volume.dims.w > 0.5 {
        var best = 0.0;
        var sum = 0.0;
        var first = -1.0;
        for (var i = 0u; i < steps; i++) {
            let w = data_windowed(data_value(lo + ld * (t0 + (f32(i) + offset) * step)));
            best = max(best, w);
            sum += w;
            if first < 0.0 && w > DATA_FIRST_ABOVE {
                first = w;
            }
        }
        var chosen = best;
        if data_volume.plant.z != 0u {
            chosen = sum / f32(steps);
        }
        if data_volume.plant.w != 0u && first >= 0.0 {
            chosen = first;
        }
        let c = data_ramp(chosen);
        return vec4<f32>(c.rgb * c.a + (1.0 - c.a) * behind.rgb, (1.0 - c.a) * behind.a);
    }
    let per_step = step * length(ld * data_volume.dims.xyz / (2.0 * data_half()));
    var color = vec3<f32>(0.0);
    var keep = 1.0;
    for (var i = 0u; i < steps; i++) {
        let c = data_ramp(data_windowed(data_value(lo + ld * (t0 + (f32(i) + offset) * step))));
        var alpha = 1.0 - pow(max(1.0 - c.a, 0.0), per_step);
        if data_volume.plant.x != 0u {
            alpha = c.a;
        }
        color += keep * alpha * c.rgb;
        keep *= 1.0 - alpha;
        if keep < 1e-6 {
            break;
        }
    }
    return vec4<f32>(color + keep * behind.rgb, keep * behind.a);
}
