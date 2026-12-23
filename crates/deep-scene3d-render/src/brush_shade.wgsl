const BRUSH_READS_ROUND: bool = false;

fn brushing(k: u32) -> f32 {
    if k == 0u || slabs_on(k) || hair_on(k) {
        return 0.0;
    }
    return lobe(k, 1u).x;
}

fn brush_albedo(n: vec3<f32>, w: vec3<f32>, s: Surface, strength: f32) -> vec4<f32> {
    let rough = clamp(s.rough, 0.045, 1.0);
    let across = rough * rough;
    let along = across + (1.0 - across) * select(strength * strength, 0.0, BRUSH_READS_ROUND);
    let local = vec3<f32>(dot(s.t, w), dot(cross(n, s.t), w), max(dot(n, w), 1e-4));
    let at = brush_reads(local, along, across, even_width(along, across));
    let whole = dfg_at(at.whole.x, at.whole.y);
    return vec4<f32>(brush_split(whole.x + whole.y, dfg_at(at.grazing.x, at.grazing.y).y), whole.zw);
}

fn base_albedo(n: vec3<f32>, w: vec3<f32>, s: Surface, strength: f32) -> vec4<f32> {
    if strength != 0.0 {
        return brush_albedo(n, w, s, strength);
    }
    return dfg_at(max(dot(n, w), 1e-4), clamp(s.rough, 0.045, 1.0));
}
