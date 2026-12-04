//! DeepBuild patch (windoliver/deepbuild#4155): which shared surfaces each frame samples, and
//! when the GPU is done with them, for a caller that recycles the textures behind the handles,
//! as the Metal renderer's `gpu_surfaces` reports its pixel buffers.

use std::sync::{Arc, Mutex};

/// What a frame did with the shared surfaces it drew.
pub enum Event {
    /// Frame `frame` sampled the surfaces with these shared handles.
    Encoded { frame: u64, surfaces: Vec<u64> },
    /// The GPU finished frame `frame`; its surfaces are free to write.
    Completed { frame: u64, gpu_ns: u64 },
}

type Hook = Arc<dyn Fn(Event) + Send + Sync>;

static HOOK: Mutex<Option<Hook>> = Mutex::new(None);

/// Routes every frame's surface reports to `hook`, or stops with `None`.
pub fn set_hook(hook: Option<Hook>) {
    *HOOK.lock().unwrap_or_else(|e| e.into_inner()) = hook;
}

pub(crate) fn emit(event: Event) {
    let hook = HOOK.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if let Some(hook) = hook {
        hook(event);
    }
}
