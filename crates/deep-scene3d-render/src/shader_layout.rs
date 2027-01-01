//! The layout lane (issue #3256): this crate's shader modules as the renderer assembles them, and
//! the structs that have one side only, each with its reason. A `#[repr(C)]` struct names its
//! shader struct beside its definition (`deep_gpu::paired!`), and the test that line makes reads
//! the module from here.
#![cfg(test)]

use std::sync::OnceLock;

use deep_gpu::layout::{Lane, Module};

use crate::Planted;

/// `#[repr(C)]` structs with no shader struct: the file, the struct, and why.
const HOST_ONLY: &[(&str, &str, &str)] = &[
    (
        "lib.rs",
        "AdjustEntry",
        "scene3d.wgsl reads the adjust table as array<vec4<f32>, 768>, three to an entry, with no struct",
    ),
    (
        "fill.rs",
        "Record",
        "scene3d.wgsl reads a fill light from the light grid's words (FILL_LIGHTS), with no struct",
    ),
];

/// Shader structs bound as a uniform or as storage that no host struct names: the file that
/// declares it, the struct, and why.
const GPU_ONLY: &[(&str, &str, &str)] = &[
    (
        "mirror.wgsl",
        "Params",
        "the mirror's flip, which mirror.rs writes as one [f32; 4], with no host struct",
    ),
    (
        "exposure/finite.wgsl",
        "Params",
        "the non-finite count's size, last writer and rotation, which finite.rs writes as one [u32; 4], with no host struct",
    ),
    (
        "exposure.wgsl",
        "Partial",
        "the reduction's partial sums, which its compute pass writes and the host reads back",
    ),
    (
        "flare.wgsl",
        "Source",
        "the sources the flare's compute pass finds and writes; the host's own are in Params, which is paired",
    ),
    (
        "op.rs",
        "OpFrame",
        "a material operator's frame, which the effects core's emitter declares and writes, outside this crate",
    ),
    (
        "hits.rs",
        "HitInputs",
        "the inputs of the operators a ray can hit, which `written` declares from each operator's own list, with no host struct",
    ),
    (
        "skins/bind.rs",
        "OpFrame",
        "a bind-space operator's frame in the pre-skin, which the effects core's emitter declares and the pre-skin's vertex steps write, outside this crate",
    ),
];

/// The scene's module, in the order `SHADER` joins it.
const SCENE: &[&str] = &[
    "scene3d.wgsl",
    "scene_lens.wgsl",
    "side_passes.wgsl",
    "lines.wgsl",
    "local_lit.wgsl",
    "sun_plane.wgsl",
    "cycle.wgsl",
    "area.wgsl",
    "sky.wgsl",
    "scene3d_labels_sky.wgsl",
    "tiles.wgsl",
    "fog.wgsl",
    "grid.wgsl",
    "shafts.wgsl",
    "volumes.wgsl",
    "data_volume.wgsl",
    "smoke_volume.wgsl",
    "oklab.wgsl",
    "reflect_probes.wgsl",
    "ao_shade.wgsl",
    "tree_shade.wgsl",
    "ambient.wgsl",
    "catch_shade.wgsl",
    "tint.wgsl",
    "cover.wgsl",
    "caps.wgsl",
    "inset_lit.wgsl",
    "inset.wgsl",
];

/// A pass whose module is one file.
macro_rules! alone {
    ($($name:literal),* $(,)?) => {
        [$(Module::new(&[$name], include_str!($name))),*]
    };
}

fn after_the_scene(files: &[&'static str]) -> &'static [&'static str] {
    // fixed: one list of file names, built once by the layout lane
    Box::leak([SCENE, files].concat().into_boxed_slice())
}

pub(crate) fn lane() -> &'static Lane {
    static LANE: OnceLock<Lane> = OnceLock::new();
    LANE.get_or_init(|| {
        let scene = crate::shader(&Planted::default(), true);
        let mut modules = vec![
            Module::new(
                &["mask_dump.wgsl"],
                crate::mask_dump_source(&scene).expect("the scene's band masks"),
            ),
            Module::new(SCENE, scene.clone()),
            Module::new(&["output.wgsl"], crate::OUTPUT),
            Module::new(
                &["output.wgsl", "outline.wgsl", "label.wgsl"],
                crate::lens_resample::marks_source(),
            ),
            Module::new(
                &["output.wgsl", "hdr.wgsl"],
                format!("{}\n{}", crate::OUTPUT, include_str!("hdr.wgsl")),
            ),
            Module::new(
                &["inset_unlit.wgsl", "inset.wgsl"],
                [
                    include_str!("inset_unlit.wgsl"),
                    include_str!("inset.wgsl"),
                    deep_canvas::lens::WGSL,
                ]
                .concat(),
            ),
            Module::new(&["sss.rs"], crate::sss::SHADER),
            Module::new(
                &["rays.wgsl", "tree_node.wgsl"],
                crate::rays::shader(&[], false),
            ),
            Module::new(
                after_the_scene(&[
                    "rays.wgsl",
                    "tree_node.wgsl",
                    "rays/light.wgsl",
                    "hit.wgsl",
                    "hits.rs",
                ]),
                crate::rays::light::source(
                    &scene,
                    Some(&crate::hits::written(&[], 1, Default::default())),
                ),
            ),
            Module::new(
                &[
                    "path.wgsl",
                    "path_media.wgsl",
                    "tree_node.wgsl",
                    "path_lamps.wgsl",
                    "path_stop.wgsl",
                    "path_probe.wgsl",
                ],
                crate::path::probe_shader(Default::default()),
            ),
            Module::new(
                &[
                    "path.wgsl",
                    "path_media.wgsl",
                    "tree_node.wgsl",
                    "path_lamps.wgsl",
                    "path_stop.wgsl",
                    "hit.wgsl",
                    "hits.rs",
                ],
                crate::path::shader_at_hits(
                    &crate::hits::written(&[], 1, Default::default()),
                    Default::default(),
                ),
            ),
            Module::new(
                &["reflect_probes.wgsl", "probe_points.wgsl"],
                concat!(
                    include_str!("reflect_probes.wgsl"),
                    include_str!("probe_points.wgsl")
                ),
            ),
            Module::new(&["backdrop.wgsl", "around.wgsl"], crate::backdrop::SHADER),
            Module::new(&["dof.wgsl"], crate::dof::source()),
            Module::new(&["motion.wgsl"], crate::motion::source()),
            Module::new(&["lens_resample.wgsl"], crate::lens_resample::source()),
            Module::new(
                after_the_scene(&["colored/shade_probe.wgsl"]),
                crate::colored::shade_probe::shader(),
            ),
            Module::new(
                &["grid.wgsl", "grid_points.wgsl"],
                concat!(include_str!("grid.wgsl"), include_str!("grid_points.wgsl")),
            ),
            Module::new(&["hair_table.wgsl"], crate::hair::SHADER),
        ];
        modules.extend(alone![
            "air.wgsl",
            "ao.wgsl",
            "cull.wgsl",
            "diag.wgsl",
            "env.wgsl",
            "exposure.wgsl",
            "fill.wgsl",
            "flare.wgsl",
            "froxel_sum.wgsl",
            "history.wgsl",
            "lens.wgsl",
            "local_tone.wgsl",
            "mirror.wgsl",
            "inset/paint.wgsl",
            "print.wgsl",
            "sdf.wgsl",
            "skins.wgsl",
            "skins/strands.wgsl",
            "status.wgsl",
            "sway.wgsl",
            "water.wgsl",
        ]);
        Lane {
            file: file!(),
            root: env!("CARGO_MANIFEST_DIR"),
            modules,
            host_only: HOST_ONLY,
            gpu_only: GPU_ONLY,
            sums_host_sizes: false,
        }
    })
}

#[test]
fn closed() {
    lane().closed();
}
