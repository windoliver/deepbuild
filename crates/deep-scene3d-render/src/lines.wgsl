
struct LineOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) @interpolate(flat) a: vec2<f32>,
    @location(1) @interpolate(flat) b: vec2<f32>,
    @location(2) @interpolate(flat) r: vec2<f32>,
    @location(3) @interpolate(flat) alpha: vec2<f32>,
    @location(4) @interpolate(flat) color: u32,
    @location(5) @interpolate(flat) pick: u32,
    @location(6) @interpolate(flat) joined: u32,
    @location(7) @interpolate(flat) dash: vec2<f32>,
    @location(8) @interpolate(flat) metres: vec3<f32>,
    @location(9) @interpolate(flat) caps: u32,
    @location(10) @interpolate(flat) wa: vec4<f32>,
    @location(11) @interpolate(flat) wb: vec4<f32>,
};

@vertex
fn line_vs(
    @builtin(vertex_index) vi: u32,
    @location(0) a: vec4<f32>,
    @location(1) b: vec4<f32>,
    @location(2) color: u32,
    @location(3) pick: u32,
    @location(4) flags: u32,
    @location(5) dash: u32,
    @location(6) fade: u32,
) -> LineOut {
    var out: LineOut;
    let ca = frame.clip * vec4<f32>(a.xyz, 1.0);
    let cb = frame.clip * vec4<f32>(b.xyz, 1.0);
    out.color = color;
    out.pick = pick;
    out.joined = (flags >> 3u) & 1u;
    out.caps = flags >> 6u;
    out.wa = vec4<f32>(a.xyz, ca.w);
    out.wb = vec4<f32>(b.xyz, cb.w);
    out.dash = unpack2x16float(dash);
    out.metres = vec3<f32>(0.0);
    if (flags & 16u) != 0u {
        out.metres = vec3<f32>(length(b.xyz - a.xyz), ca.w, cb.w);
    } else {
        out.dash = out.dash * frame.px.x;
    }
    if ca.w <= 0.0 || cb.w <= 0.0 || (flags & 32u) != 0u {
        out.pos = OFF;
        return out;
    }
    let pa = to_px(ca);
    let pb = to_px(cb);
    var w = vec2<f32>(a.w, b.w);
    if (flags & 1u) != 0u {
        w = w * vec2<f32>(px_per_m(ca), px_per_m(cb));
    } else {
        w = w * frame.px.x;
    }
    let thin = max(w.x, w.y) <= frame.px.x;
    if (frame.px.y == 1.0 && thin) || (frame.px.y == 2.0 && !thin) {
        out.pos = OFF;
        return out;
    }
    out.alpha = min(w, vec2<f32>(1.0)) * unpack2x16float(fade);
    out.r = max(w, vec2<f32>(1.0)) * 0.5;
    out.a = pa;
    out.b = pb;
    let reach = (max(out.r.x, out.r.y) + 1.0) * widest_stretch(pa, pb);
    let d = pb - pa;
    let len = length(d);
    var dir = vec2<f32>(1.0, 0.0);
    if len > 1e-6 {
        dir = d / len;
    }
    let nrm = vec2<f32>(-dir.y, dir.x);
    let k = corner(vi);
    let end = select(pa - dir * reach, pb + dir * reach, k.x > 0.5);
    let side = select(-reach, reach, k.y > 0.5);
    out.pos = from_px(end + nrm * side, select(ca, cb, k.x > 0.5));
    if (flags & 2u) != 0u {
        out.pos.z = out.pos.z * 1.01;
    }
    if (flags & 4u) != 0u {
        out.pos.z = out.pos.w;
    }
    return out;
}

@fragment
fn line_fs(in: LineOut) -> Targets {
    let p = in.pos.xy;
    let d = in.b - in.a;
    let l2 = dot(d, d);
    var t = 0.0;
    if l2 > 1e-12 {
        t = clamp(dot(p - in.a, d) / l2, 0.0, 1.0);
    }
    var dist = length(p - (in.a + d * t));
    if frame.right.w > 0.5 {
        let nearest = lens_nearest(p, in.a, in.b, frame.viewport.xy, frame.viewport.z, frame.right.w);
        t = nearest.x;
        dist = nearest.y;
    }
    let cov = capped(in, p, t, clamp(mix(in.r.x, in.r.y, t) + 0.5 - dist, 0.0, 1.0));
    if cov <= 0.0 {
        discard;
    }
    if in.dash.x > 0.0 && in.dash.y > 0.0 {
        var along = t * sqrt(l2);
        if frame.right.w > 0.5 {
            along = distance(onto_frame(in.a), onto_frame(in.a + d * t));
        }
        if in.metres.x > 0.0 {
            let wa = in.metres.y;
            let wb = in.metres.z;
            along = in.metres.x * (t / wb) / ((1.0 - t) / wa + t / wb);
        }
        if along - floor(along / (in.dash.x + in.dash.y)) * (in.dash.x + in.dash.y) >= in.dash.x {
            discard;
        }
    }
    if in.joined != 0u && cov < 1.0 && (t <= 0.0 || t >= 1.0) {
        discard;
    }
    let alpha = cov * mix(in.alpha.x, in.alpha.y, t) * unpack4x8unorm(in.color).a;
    var c = paint(in.color);
    if (in.caps & 8u) != 0u {
        let s = (t / in.wb.w) / ((1.0 - t) / in.wa.w + t / in.wb.w);
        c = fogged(c, mix(in.wa.xyz, in.wb.xyz, s));
    }
    return targets(vec4<f32>(c * alpha, alpha), select(0u, in.pick, cov >= 0.5));
}
