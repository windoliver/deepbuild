use std::sync::{Arc, Mutex};

use deep_gpu::device::{Backend, Gpu};

static GPU: Mutex<Option<Arc<Gpu>>> = Mutex::new(None);

pub fn gpu() -> Result<Arc<Gpu>, String> {
    let mut gpu = GPU.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(opened) = gpu.as_ref() {
        return Ok(opened.clone());
    }
    let opened = Gpu::open(Backend::Gpu)?;
    *gpu = Some(opened.clone());
    Ok(opened)
}
