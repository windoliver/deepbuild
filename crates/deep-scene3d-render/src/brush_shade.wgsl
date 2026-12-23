const BRUSH_READS_ROUND: bool = false;

fn brush_albedo(n: vec3<f32>, v: vec3<f32>, s: Surface, strength: f32) -> vec2<f32> {
    let rough = clamp(s.rough, 0.045, 1.0);
    let across = rough * rough;
    let along = across + (1.0 - across) * select(strength * strength, 0.0, BRUSH_READS_ROUND);
    let even = even_width(along, across);
    let nv = max(dot(n, v), 1e-4);
    let slope = vec2<f32>(along * dot(s.t, v), across * dot(cross(n, s.t), v)) / even;
    return dfg_at(nv / length(vec3<f32>(slope, nv)), sqrt(even));
}
