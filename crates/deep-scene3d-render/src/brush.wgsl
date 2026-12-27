const EVEN_POWER: f32 = 1.7;

fn even_width(along: f32, across: f32) -> f32 {
    return pow(0.5 * (pow(along, EVEN_POWER) + pow(across, EVEN_POWER)), 1.0 / EVEN_POWER);
}

struct BrushReads {
    whole: vec2<f32>,
    grazing: vec2<f32>,
};

fn brush_reads(w: vec3<f32>, along: f32, across: f32, even: f32) -> BrushReads {
    let slope = vec2<f32>(along * w.x, across * w.y);
    let whole = vec2<f32>(w.z / length(vec3<f32>(slope / even, w.z)), sqrt(even));
    return BrushReads(whole, vec2<f32>(w.z, sqrt(length(vec3<f32>(slope, even * w.z)))));
}

fn brush_split(whole: f32, grazing: f32) -> vec2<f32> {
    let edge = min(grazing, whole);
    return vec2<f32>(whole - edge, edge);
}
