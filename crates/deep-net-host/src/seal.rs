use deep_canvas::registry::{BuildSet, Registry, Sealed};

pub fn sealed() -> Result<Sealed, String> {
    use deep_canvas_seams::module;
    deep_logic::module::bind_services(deep_play::cast::bound);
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
    for mut m in deep_module_catalog::modules("player.full")? {
        if m.manifest.name == "physics" {
            m.register = |r| {
                let physics = deep_module_catalog::module("physics");
                (physics.expect("the catalog builds its own module").register)(r);
                deep_play::cast::register(r);
            };
        }
        registry = registry.with(m);
    }
    registry
        .seal()
        .map_err(|e| format!("{}: {}", e.code, e.what))
}
