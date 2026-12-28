use crate::graph::{Sc, Ty};

pub const MAT_OUT: &str = "struct MatOut {
    base: vec4<f32>,
    emission: vec4<f32>,
    mr: vec4<f32>,
    wrote: vec4<u32>,
    normal: vec4<f32>,
    coat_normal: vec4<f32>,
    coat: vec4<f32>,
    specular: vec4<f32>,
    sheen: vec4<f32>,
    lobes: vec4<f32>,
    aniso: vec4<f32>,
    light_filter: vec4<f32>,
    slab_mask: vec4<f32>,
};
";

pub const MAT_OUTPUTS: &[(&str, u32, &str)] = &[
    ("base_color", 1, "o.base = vec4<f32>({v}, o.base.w);"),
    ("alpha", 2, "o.base.w = {v};"),
    ("emission", 4, "o.emission = vec4<f32>({v}, 0.0);"),
    ("metallic", 8, "o.mr.x = {v};"),
    ("roughness", 16, "o.mr.y = {v};"),
    ("specular_level", 32, "o.mr.z = {v};"),
    ("occlusion", 64, "o.mr.w = {v};"),
    ("normal", 128, "o.normal = vec4<f32>({v}, 0.0);"),
    ("coat_normal", 256, "o.coat_normal = vec4<f32>({v}, 0.0);"),
    ("coat", 512, "o.coat.x = {v};"),
    ("coat_roughness", 1024, "o.coat.y = {v};"),
    ("sheen", 2048, "o.coat.z = {v};"),
    ("sheen_roughness", 4096, "o.coat.w = {v};"),
    (
        "specular_color",
        8192,
        "o.specular = vec4<f32>({v}, o.specular.w);",
    ),
    ("diffuse_roughness", 16384, "o.specular.w = {v};"),
    ("sheen_color", 32768, "o.sheen = vec4<f32>({v}, o.sheen.w);"),
    ("iridescence_thickness", 65536, "o.sheen.w = {v};"),
    ("translucency", 131_072, "o.lobes.x = {v};"),
    ("transmission", 262_144, "o.lobes.y = {v};"),
    ("subsurface", 524_288, "o.lobes.z = {v};"),
    (
        "anisotropy",
        1_048_576,
        "o.aniso = vec4<f32>({v}, 0.0, 0.0);",
    ),
    (
        "shadow_filter",
        2_097_152,
        "o.light_filter = vec4<f32>({v}, 0.0);",
    ),
    ("thickness", 4_194_304, "o.lobes.w = {v};"),
    ("iridescence", 8_388_608, "o.aniso.z = {v};"),
    ("depth_offset", 16_777_216, "o.aniso.w = {v};"),
    ("slab_mask", 33_554_432, "o.slab_mask = {v};"),
];

pub(super) fn mat_output_ty(name: &str) -> Ty {
    let ty = deep_canvas::registry::core_lists::output_type("material", name)
        .or_else(|| deep_canvas_scene3d::gpu::output_type(name));
    match ty {
        Some("vec4<f32>") => Ty::V(Sc::F32, 4),
        Some("vec3<f32>") => Ty::V(Sc::F32, 3),
        Some("vec2<f32>") => Ty::V(Sc::F32, 2),
        _ => Ty::F32,
    }
}
