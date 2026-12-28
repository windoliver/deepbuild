const SHADER: &str = concat!(
    include_str!("scene3d.wgsl"),
    include_str!("scene_lens.wgsl"),
    include_str!("op_outputs.wgsl"),
    include_str!("pattern.wgsl"),
    include_str!("flake.wgsl"),
    include_str!("thin_film.wgsl"),
    include_str!("sheen.wgsl"),
    include_str!("sheen_table.wgsl"),
    include_str!("bare.wgsl"),
    include_str!("bare_terms.wgsl"),
    include_str!("hair_fiber.wgsl"),
    include_str!("hair.wgsl"),
    include_str!("brush.wgsl"),
    include_str!("brush_shade.wgsl"),
    include_str!("slabs.wgsl"),
    include_str!("slab_shade.wgsl"),
    include_str!("under_coat.wgsl"),
    include_str!("flake_shade.wgsl"),
    include_str!("aov.wgsl"),
    include_str!("side_passes.wgsl"),
    include_str!("lines.wgsl"),
    include_str!("facet.wgsl"),
    include_str!("local_lit.wgsl"),
    include_str!("sun_plane.wgsl"),
    include_str!("colored.wgsl"),
    include_str!("cycle.wgsl"),
    include_str!("area.wgsl"),
    include_str!("light_fn.wgsl"),
    include_str!("sky.wgsl"),
    include_str!("scene3d_labels_sky.wgsl"),
    include_str!("tiles.wgsl"),
    include_str!("fog.wgsl"),
    include_str!("grid.wgsl"),
    include_str!("shafts.wgsl"),
    include_str!("volumes.wgsl"),
    include_str!("data_volume.wgsl"),
    include_str!("smoke_volume.wgsl"),
    include_str!("oklab.wgsl"),
    include_str!("reflect_probes.wgsl"),
    include_str!("ao_shade.wgsl"),
    include_str!("tree_shade.wgsl"),
    include_str!("ambient.wgsl"),
    include_str!("catch_shade.wgsl"),
    include_str!("tint.wgsl"),
    include_str!("cover.wgsl"),
    include_str!("caps.wgsl"),
    include_str!("inset_lit.wgsl"),
    include_str!("inset.wgsl")
);

const RAY_SHADE: &str = include_str!("ray_shade.wgsl");
const NO_RAY_SHADE: &str = include_str!("no_ray_shade.wgsl");

pub(crate) fn scene_source(rays: bool) -> String {
    [
        SHADER,
        deep_canvas::lens::WGSL,
        if rays { RAY_SHADE } else { NO_RAY_SHADE },
    ]
    .concat()
}

#[cfg(test)]
mod tests {
    fn validate(source: &str) {
        let module = naga::front::wgsl::parse_str(source)
            .unwrap_or_else(|e| panic!("{}", e.emit_to_string(source)));
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        )
        .validate(&module)
        .unwrap_or_else(|e| panic!("{}", e.emit_to_string(source)));
    }

    #[test]
    fn the_scene_shader_with_traced_rays_parses_and_validates() {
        validate(&super::scene_source(true));
    }

    #[test]
    fn the_scene_shader_without_traced_rays_parses_and_validates() {
        validate(&super::scene_source(false));
    }
}
