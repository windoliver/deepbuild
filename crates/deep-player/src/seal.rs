//! The player's module set: the shipped canvas modules its build's set carries (#1490: figure,
//! game2d, game3d or full), sealed beside the web's seam backends. Its digest is the receipt's
//! `player.module_set_digest`; a document that needs a module outside it is refused at export,
//! naming the module.

use deep_canvas::registry::{BuildSet, Module, Registry, Sealed};

/// The canvas modules the player carries: its set's shipped modules, from the module catalog.
pub fn modules() -> Vec<Module> {
    let set = if cfg!(feature = "full") {
        "player.full"
    } else if cfg!(feature = "game3d") {
        "player.game3d"
    } else if cfg!(feature = "game2d") {
        "player.game2d"
    } else {
        "player.figure"
    };
    #[cfg(feature = "play")]
    deep_logic::module::bind_services(deep_play::cast::bound);
    #[allow(unused_mut)]
    let mut out = deep_module_catalog::modules(set).expect("the player's set is in the catalog");
    #[cfg(feature = "play")]
    for m in &mut out {
        if m.manifest.name == "physics" {
            m.register = |r| {
                (shipped("physics").register)(r);
                deep_play::cast::register(r);
            };
        }
    }
    out
}

#[cfg(feature = "play")]
fn shipped(name: &str) -> Module {
    deep_module_catalog::module(name).expect("the catalog builds its own module")
}

/// The web's seam backends the seal holds beside the modules.
fn backends() -> Vec<Module> {
    use deep_canvas_seams::module;
    vec![
        module("fonts", "seam.fonts", deep_text::FONTS),
        module("cpu", "seam.cpu", deep_canvas_seams::cpu("wasm32")),
        module("headless", "seam.headless", deep_canvas_seams::HEADLESS),
    ]
}

/// The player's sealed set.
pub fn sealed() -> Result<Sealed, String> {
    let mut registry = Registry::new(BuildSet::Full);
    for b in backends() {
        registry = registry.backend(b);
    }
    for m in modules() {
        registry = registry.with(m);
    }
    registry
        .seal()
        .map_err(|e| format!("{}: {}", e.code, e.what))
}
