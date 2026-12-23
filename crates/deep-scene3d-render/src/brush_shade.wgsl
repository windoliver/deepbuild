const BRUSH_READS_ROUND: bool = false;

fn brushing(k: u32) -> f32 {
    if k == 0u || slabs_on(k) || hair_on(k) {
        return 0.0;
    }
    return lobe(k, 1u).x;
}

struct Lean {
    w: vec3<f32>,
    widths: vec2<f32>,
};

fn leaned(n: vec3<f32>, w: vec3<f32>, s: Surface, strength: f32) -> Lean {
    let up = max(dot(n, w), 1e-4);
    let rough = clamp(s.rough, 0.045, 1.0);
    let across = rough * rough;
    if strength == 0.0 {
        return Lean(vec3<f32>(sqrt(max(1.0 - up * up, 0.0)), 0.0, up), vec2<f32>(across));
    }
    let along = across + (1.0 - across) * select(strength * strength, 0.0, BRUSH_READS_ROUND);
    return Lean(vec3<f32>(dot(s.t, w), dot(cross(n, s.t), w), up), vec2<f32>(along, across));
}

fn brush_albedo(n: vec3<f32>, w: vec3<f32>, s: Surface, strength: f32) -> vec4<f32> {
    let to = leaned(n, w, s, strength);
    let at = brush_reads(to.w, to.widths.x, to.widths.y, even_width(to.widths.x, to.widths.y));
    let whole = dfg_at(at.whole.x, at.whole.y);
    return vec4<f32>(brush_split(whole.x + whole.y, dfg_at(at.grazing.x, at.grazing.y).y), whole.zw);
}

fn base_albedo(n: vec3<f32>, w: vec3<f32>, s: Surface, strength: f32) -> vec4<f32> {
    if strength != 0.0 {
        return brush_albedo(n, w, s, strength);
    }
    return dfg_at(max(dot(n, w), 1e-4), clamp(s.rough, 0.045, 1.0));
}
