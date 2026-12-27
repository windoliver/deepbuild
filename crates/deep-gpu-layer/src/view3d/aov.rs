use std::sync::Arc;

use deep_canvas_scene3d::scene::Scene;
use deep_gpu::device::Backend;

use crate::refusal::Refusal;
use crate::session3::{self, Drawn, Opened};
use crate::view3d_args::Args;
use crate::App;

pub(super) fn read(
    app: &mut App,
    opened: &Opened,
    args: &Args,
    (n, samples): (u64, u32),
    still: &Arc<Scene>,
    drawn: &mut Drawn,
) -> Result<(), Refusal> {
    let asked = args.targets.contains("aov") && args.capture.wants(n);
    if !asked || app.backend == Backend::Noop {
        return Ok(());
    }
    if samples > 1 {
        let still = Arc::clone(still);
        session3::draw(app, opened, still, args.look.clone(), n, 0, false, false)?;
    }
    drawn.aov = session3::aov(app);
    Ok(())
}
