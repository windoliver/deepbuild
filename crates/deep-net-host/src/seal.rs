use deep_canvas::registry::{BuildSet, Module, Registry, Sealed};

fn physics() -> Module {
    let mut m = deep_canvas_physics::module::module(&deep_physics_rapier::build());
    m.register = |r| {
        (deep_canvas_physics::module::module(&deep_physics_rapier::build()).register)(r);
        deep_play::cast::register(r);
    };
    m
}

fn modules() -> Vec<Module> {
    deep_logic::module::bind_services(deep_play::cast::bound);
    vec![
        deep_canvas_marks::modules::text(),
        deep_canvas_marks::modules::look(),
        deep_canvas_marks::modules::marks2d(),
        deep_canvas_marks::modules::data(),
        deep_canvas_motion::module::module(),
        deep_canvas_input::module::module(),
        deep_canvas_geo::module::module(),
        physics(),
        deep_canvas_sandbox::module::module(),
        deep_logic::module::module(),
        deep_canvas_graph::module::module(),
        deep_canvas_record::module::module(),
        deep_canvas_sheet::module::module(),
        deep_canvas_cells::module::module(),
        deep_canvas_scene3d::module::module(),
        deep_canvas_effects::module::module(),
        deep_canvas_vector::module::module(),
        deep_canvas_scene3d::building::module(),
        deep_canvas_loop::module(),
        deep_canvas_media::module::module(),
        deep_canvas_popup::module::module(),
        deep_net::kind::module(),
    ]
}

pub fn sealed() -> Result<Sealed, String> {
    use deep_canvas_seams::module;
    let mut registry = Registry::new(BuildSet::Full)
        .backend(module("fonts", "seam.fonts", deep_text::FONTS))
        .backend(module(
            "cpu",
            "seam.cpu",
            deep_canvas_seams::cpu(std::env::consts::ARCH),
        ))
        .backend(module(
            "headless",
            "seam.headless",
            deep_canvas_seams::HEADLESS,
        ));
    for m in modules() {
        registry = registry.with(m);
    }
    registry
        .seal()
        .map_err(|e| format!("{}: {}", e.code, e.what))
}
