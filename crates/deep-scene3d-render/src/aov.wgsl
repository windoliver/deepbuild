override AOV: bool = false;

struct Aov {
    @location(0) base: vec4<f32>,
    @location(1) normal: vec4<f32>,
    @location(2) slab_mask: vec4<f32>,
};

var<private> aov: Aov;

fn widened_by(rough: f32, spread: f32) -> f32 {
    if spread >= 0.9999 {
        return rough;
    }
    let more = 2.0 * (1.0 - spread * spread) / max(3.0 * spread - spread * spread * spread, 1e-4);
    return sqrt(sqrt(min(rough * rough * rough * rough + min(more, 1.0), 1.0)));
}

fn aov_note(base: vec3<f32>, rough: f32, n: vec3<f32>, k: u32) {
    aov = Aov(vec4<f32>(base, rough), vec4<f32>(n, 1.0), vec4<f32>(0.0));
    if !slabs_on(k) {
        return;
    }
    let lowest = slab_at(k, 0u);
    aov.base = vec4<f32>(lowest.color, lowest.rough);
    for (var i = 0u; i < slab_count(k); i++) {
        aov.slab_mask[i] = slab_at(k, i).coverage;
    }
}

@fragment
fn aov_fs(in: MeshOut, @builtin(front_facing) front: bool) -> Aov {
    mesh(in, front);
    return aov;
}
