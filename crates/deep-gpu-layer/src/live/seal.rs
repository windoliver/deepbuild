use std::sync::OnceLock;

use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_effects::{check::FLATTENING_PLANTED, module::group::counts_top_steps_only};

use crate::Planted;

pub fn sealed() -> &'static Sealed {
    sealed_with(None)
}

pub(super) fn sealed_with(planted: Option<Planted>) -> &'static Sealed {
    static SEALED: OnceLock<Sealed> = OnceLock::new();
    let uncounted = Planted::Named(FLATTENING_PLANTED[0]);
    SEALED.get_or_init(|| {
        let registry = crate::plugin::catalog("gpu-layer.live")
            .into_iter()
            .map(|m| {
                if planted == Some(uncounted) && m.manifest.name == "effects" {
                    counts_top_steps_only()
                } else {
                    m
                }
            })
            .fold(Registry::new(BuildSet::Full), Registry::with);
        #[cfg(feature = "test-meter")]
        let registry = registry.with(deep_canvas_test_modules::test_gpu());
        crate::plugin::lent(registry).expect("the live build's canvas modules seal")
    })
}
