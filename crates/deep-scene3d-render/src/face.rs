const BLENDED: [&str; 5] = [
    "mesh_fs",
    "oit_fallback_fs",
    "hidden_fs",
    "op_mesh_fs",
    "op_colored_fs",
];

pub(crate) fn own_triangle(d: &deep_gpu::counted::Wgpu, source: String) -> String {
    if !d.features().contains(wgpu::Features::SHADER_BARYCENTRICS) {
        return source;
    }
    BLENDED.iter().fold(source, |source, entry| {
        let shared = format!("fn {entry}(in: MeshOut, @builtin(front_facing) front: bool)");
        let Some((before, after)) = source.split_once(&shared) else {
            return source;
        };
        let own = format!(
            "fn {entry}(in: MeshOut, @builtin(front_facing) faced: bool, @builtin(barycentric) own: vec3<f32>)"
        );
        let body = after.replacen("{\n", "{\n    let front = faced && own.x < 2.0;\n", 1);
        format!("{before}{own}{body}")
    })
}
