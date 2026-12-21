const SHADER: &str = concat!(
    include_str!("scene3d.wgsl"),
    include_str!("thin_film.wgsl"),
    include_str!("hair.wgsl"),
    include_str!("side_passes.wgsl"),
    include_str!("lines.wgsl"),
    include_str!("local_lit.wgsl"),
    include_str!("sun_plane.wgsl"),
    include_str!("colored.wgsl"),
    include_str!("cycle.wgsl"),
    include_str!("area.wgsl"),
    include_str!("light_fn.wgsl"),
    include_str!("scene3d_labels_sky.wgsl"),
    include_str!("tiles.wgsl"),
    include_str!("fog.wgsl"),
    include_str!("grid.wgsl"),
    include_str!("shafts.wgsl"),
    include_str!("volumes.wgsl"),
    include_str!("data_volume.wgsl"),
    include_str!("oklab.wgsl"),
    include_str!("reflect_probes.wgsl"),
    include_str!("ao_shade.wgsl"),
    include_str!("tree_shade.wgsl"),
    include_str!("ambient.wgsl"),
    include_str!("tint.wgsl"),
    include_str!("cover.wgsl"),
    include_str!("caps.wgsl"),
    include_str!("inset_lit.wgsl"),
    include_str!("inset.wgsl")
);

const RAY_SHADE: &str = include_str!("ray_shade.wgsl");
const NO_RAY_SHADE: &str = "fn ray_seen(pos: vec4<f32>, slot: u32) -> f32 { return -1.0; }\nfn ray_lit(lit: ptr<function, f32>, tint: ptr<function, vec3<f32>>, pos: vec4<f32>, ray: u32, receives: bool) {}\n";

pub(crate) fn scene_source(rays: bool) -> String {
    [SHADER, if rays { RAY_SHADE } else { NO_RAY_SHADE }].concat()
}
