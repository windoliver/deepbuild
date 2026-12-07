use std::sync::{Arc, Mutex};

use deep_effects_render::frame::{self as fx, Effects};
use deep_gpu::render::{plan, unread_keeps, Determinism, Keep, Pass, RenderModule, Resolution};
use deep_scene3d_render::status::{self, lock, Stage};
use deep_scene3d_render::{diag_passes, hidden, Module3};
use serde_json::{json, Value};

use crate::{refused, App, Planted};

pub const PLANTED_PASS: &str = "planted.keeps_unread_depth";
pub const PLANTED_TARGET: &str = "planted.depth";

pub fn call(app: &mut App) -> Value {
    let planted = app.planted == Some(Planted::KeepsUnreadDepth);
    app.worker.run(move |state| {
        let device = match state.gpu.recover() {
            Ok(d) => d,
            Err(e) => return refused("no_device", e),
        };
        let (module, shared) = Module3::new(Default::default());
        let effects = Arc::new(Mutex::new(Effects::new(
            Default::default(),
            Default::default(),
        )));
        let post = crate::drawn::Post3::new(
            Box::new(fx::Shared(effects.clone())),
            Default::default(),
            effects,
        );
        lock(&shared).post = Some(Box::new(post));
        let stage = Arc::new(Mutex::new(Stage::new(&device)));
        lock(&shared).after = Some(Box::new(status::Shared(stage)));
        let mut scene = module.passes();
        if planted {
            scene.push(planted_pass());
        }
        let frames = [
            (module.name(), scene),
            (hidden::PASS, hidden::passes(true)),
            ("scene3d diag", diag_passes()),
        ];
        let mut out = Vec::new();
        for (name, passes) in frames {
            if let Err(e) = plan(&passes) {
                return refused("bad_plan", format!("{name}: {e}"));
            }
            out.push(json!({
                "frame": name,
                "passes": passes.iter().map(described).collect::<Vec<_>>(),
                "unread": unread_keeps(&passes),
            }));
        }
        json!({"frames": out})
    })
}

fn planted_pass() -> Pass {
    Pass {
        name: PLANTED_PASS.into(),
        place: "geometry",
        order: 0,
        reads: Vec::new(),
        writes: vec![PLANTED_TARGET],
        keeps: vec![Keep {
            target: PLANTED_TARGET,
            outside: None,
        }],
        resolution: Resolution::Full,
        ns_per_px: 0.0,
        determinism: Determinism::SameMachine,
    }
}

fn described(p: &Pass) -> Value {
    json!({
        "name": p.name,
        "place": p.place,
        "reads": p.reads,
        "writes": p.writes,
        "keeps": p.keeps.iter().map(|k| json!({"target": k.target, "outside": k.outside})).collect::<Vec<_>>(),
    })
}
