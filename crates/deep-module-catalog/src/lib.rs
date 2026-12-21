use deep_canvas::registry::Module;

pub struct Set {
    pub name: &'static str,
    pub on: Option<&'static str>,
    pub adds: &'static [&'static str],
    pub why: &'static str,
}

pub const SETS: &[Set] = &[
    Set {
        name: "core",
        on: None,
        adds: &["text", "look"],
        why: "deep-show's core build set: text and the look every set draws with",
    },
    Set {
        name: "r1",
        on: Some("core"),
        adds: &["marks2d", "data", "graph", "record", "sheet", "motion"],
        why: "deep-show's r1 build set: figures, data, graphs, records, sheets and motion",
    },
    Set {
        name: "r2",
        on: Some("r1"),
        adds: &["cells", "scene3d", "effects", "vector"],
        why: "deep-show's r2 build set: r1 with cells, 3D scenes, effects and vector art",
    },
    Set {
        name: "full",
        on: Some("r2"),
        adds: &[
            "building", "loop", "media", "input", "export", "physics", "net", "popup", "geo",
            "sandbox", "logic",
        ],
        why: "deep-show's full build set: every shipped module",
    },
    Set {
        name: "gpu-layer",
        on: Some("core"),
        adds: &[
            "marks2d", "data", "geo", "graph", "record", "sheet", "motion", "media", "scene3d",
            "effects", "physics",
        ],
        why: "the GPU layer checks a host's revision in this set (#382): r1 with geo's maps (#898) after data, media for films (#2412), scene3d, effects and physics; it links no cells, vector, loop, export, sandbox, logic or net",
    },
    Set {
        name: "gpu-layer.live",
        on: Some("gpu-layer"),
        adds: &["input"],
        why: "the GPU layer's live view: its check set with input, for the controls a live document plays through (#432)",
    },
    Set {
        name: "gpu-layer.pack",
        on: Some("gpu-layer"),
        adds: &["building", "vector"],
        why: "the GPU layer's pack: its check set with the building and vector items a pack holds",
    },
    Set {
        name: "app.scene-view",
        on: Some("core"),
        adds: &[
            "marks2d", "data", "geo", "vector", "motion", "input", "scene3d", "effects", "building",
        ],
        why: "the app's 3D view (#2494): the 2D items, shots and buildings it draws over a 3D scene, at the session's time and with its controls",
    },
    Set {
        name: "player.figure",
        on: Some("core"),
        adds: &["marks2d", "data", "motion", "input", "geo"],
        why: "the web player's figure set (#1490): figures with motion, controls and maps (#898), linking no other module",
    },
    Set {
        name: "player.game2d",
        on: Some("player.figure"),
        adds: &["physics", "sandbox", "logic"],
        why: "the web player's game2d set (#1490): figure with physics and logic on sandbox",
    },
    Set {
        name: "player.game3d",
        on: Some("core"),
        adds: &[
            "marks2d", "motion", "input", "physics", "sandbox", "logic", "scene3d", "media",
        ],
        why: "the web player's game3d set (#5997): the modules its 3D game fixtures use, #923's oval and the walker on its terrain plate, with what each needs",
    },
    Set {
        name: "player.full",
        on: Some("player.game2d"),
        adds: &[
            "graph", "record", "sheet", "cells", "scene3d", "effects", "vector", "building",
            "loop", "media", "popup", "net",
        ],
        why: "the web player's full set: deep-show's full set less export, whose work runs only in the app",
    },
];

fn set(name: &str) -> Option<&'static Set> {
    SETS.iter().find(|s| s.name == name)
}

fn names(set_name: &str) -> Result<Vec<&'static str>, String> {
    let s = set(set_name).ok_or_else(|| format!("the module catalog names no set {set_name}"))?;
    let mut out = match s.on {
        Some(on) => names(on)?,
        None => Vec::new(),
    };
    out.extend(s.adds);
    Ok(out)
}

pub fn modules(set_name: &str) -> Result<Vec<Module>, String> {
    names(set_name)?
        .into_iter()
        .map(|name| {
            module(name).ok_or_else(|| {
                let feature = set_name.replace('.', "-");
                format!("set {set_name} holds {name}, which this build doesn't link: enable the catalog's {feature} feature")
            })
        })
        .collect()
}

pub fn module(name: &str) -> Option<Module> {
    Some(match name {
        "text" => deep_canvas_marks::modules::text(),
        "look" => deep_canvas_marks::modules::look(),
        "marks2d" => deep_canvas_marks::modules::marks2d(),
        "data" => deep_canvas_marks::modules::data(),
        #[cfg(feature = "geo")]
        "geo" => deep_canvas_geo::module::module(),
        #[cfg(feature = "graph")]
        "graph" => deep_canvas_graph::module::module(),
        #[cfg(feature = "record")]
        "record" => deep_canvas_record::module::module(),
        #[cfg(feature = "sheet")]
        "sheet" => deep_canvas_sheet::module::module(),
        #[cfg(feature = "motion")]
        "motion" => deep_canvas_motion::module::module(),
        #[cfg(feature = "cells")]
        "cells" => deep_canvas_cells::module::module(),
        #[cfg(feature = "scene3d")]
        "scene3d" => deep_canvas_scene3d::module::module(),
        #[cfg(feature = "building")]
        "building" => deep_canvas_scene3d::building::module(),
        #[cfg(feature = "effects")]
        "effects" => deep_canvas_effects::module::module(),
        #[cfg(feature = "vector")]
        "vector" => deep_canvas_vector::module::module(),
        #[cfg(feature = "loop")]
        "loop" => deep_canvas_loop::module(),
        #[cfg(feature = "media")]
        "media" => deep_canvas_media::module::module(),
        #[cfg(feature = "input")]
        "input" => deep_canvas_input::module::module(),
        #[cfg(feature = "export")]
        "export" => deep_canvas_export::module::module(),
        #[cfg(feature = "physics")]
        "physics" => deep_canvas_physics::module::module(&deep_physics_rapier::build()),
        #[cfg(feature = "net")]
        "net" => deep_net::kind::module(),
        #[cfg(feature = "popup")]
        "popup" => deep_canvas_popup::module::module(),
        #[cfg(feature = "sandbox")]
        "sandbox" => deep_canvas_sandbox::module::module(),
        #[cfg(feature = "logic")]
        "logic" => deep_logic::module::module(),
        _ => return None,
    })
}

#[cfg(test)]
mod tests;
