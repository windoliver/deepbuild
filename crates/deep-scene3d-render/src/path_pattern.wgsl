fn unit_axis(c: vec3<f32>) -> vec3<f32> {
    return c / max(length(c), 1e-9);
}

fn draw_pattern(hit: Hit, foot: f32, m: ptr<function, Mat>, g: ptr<function, Geo>) {
    let id = (*m).info.z & 0xffffu;
    if id == 0u {
        return;
    }
    let scale = bitcast<f32>((*m).info.w);
    var means = PATTERN_MEANS;
    let mean = means[id - 1u];
    let kept = clamp(2.0 - foot / (scale * mean.z), 0.0, 1.0);
    var t = mean.xy;
    if kept > 0.0 {
        let own = mat3x3<f32>(unit_axis(hit.o2w[0]), unit_axis(hit.o2w[1]), unit_axis(hit.o2w[2]));
        let q = ((*g).p - hit.o2w[3]) * own / scale;
        t = mix(t, pattern(id, q, (*g).ng * own, (*m).info.z >> 16u), kept);
    }
    (*m).base = vec4<f32>((*m).base.rgb * t.x, (*m).base.a);
    (*g).tint = vec4<f32>((*g).tint.rgb * t.x, (*g).tint.w);
    (*m).surf.y = clamp((*m).surf.y + t.y, 0.0, 1.0);
}
