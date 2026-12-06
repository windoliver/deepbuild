//! DeepBuild patch (windoliver/deepbuild#4281): a resize whose buffers DXGI couldn't resize leaves
//! them as they were, so the renderer goes on drawing into them at the old size.

use std::slice;

use anyhow::{Context, Result};

use super::DirectXRenderer;

impl DirectXRenderer {
    pub(super) fn keep_size(&mut self, (width, height): (u32, u32), error: anyhow::Error) -> Result<()> {
        self.width = width;
        self.height = height;
        let devices = self.devices.as_ref().context("devices missing")?;
        let resources = self.resources.as_mut().context("resources missing")?;
        resources.recreate_resources(devices, width, height)?;
        unsafe {
            devices.device_context.OMSetRenderTargets(
                Some(slice::from_ref(&resources.render_target_view)),
                resources.depth_stencil_view.as_ref(),
            );
        }
        Err(error)
    }
}
