use deep_gpu::device::Backend;

use crate::App;

impl App {
    pub(crate) fn backend_name(&self) -> &'static str {
        match self.backend {
            Backend::Noop => "noop",
            Backend::Gpu if cfg!(target_os = "macos") => "metal",
            Backend::Gpu if cfg!(windows) => "dx12",
            Backend::Gpu => "gpu",
        }
    }
}
