use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};

pub type Hook = Arc<dyn Fn(u64, f64) + Send + Sync>;

static HOOK: RwLock<Option<Hook>> = RwLock::new(None);
static LABEL: AtomicU64 = AtomicU64::new(0);
// cache: entries one per labelled frame presented since the last take, bytes two u64 each
static WAITS: Mutex<Vec<(u64, u64)>> = Mutex::new(Vec::new());

pub fn take_waits() -> Vec<(u64, u64)> {
    std::mem::take(&mut *WAITS.lock().unwrap_or_else(|e| e.into_inner()))
}

pub fn set_hook(hook: Option<Hook>) {
    let old = std::mem::replace(&mut *HOOK.write().unwrap_or_else(|e| e.into_inner()), hook);
    drop(old);
}

pub fn label_next(label: u64) {
    LABEL.store(label, Ordering::SeqCst);
}

#[cfg(target_os = "macos")]
fn hook() -> Option<Hook> {
    HOOK.read().unwrap_or_else(|e| e.into_inner()).clone()
}

#[cfg(target_os = "macos")]
pub(crate) fn reporting() -> bool {
    hook().is_some()
}

#[cfg(target_os = "macos")]
pub(crate) fn present(
    renderer: &super::render::Renderer,
    surface: &wgpu::Surface<'static>,
    source: &wgpu::Texture,
) -> bool {
    use std::ptr::NonNull;
    use std::time::Instant;

    use block2::RcBlock;
    use objc2::msg_send;
    use objc2::runtime::{AnyObject, ProtocolObject};
    use objc2_metal::{MTLCommandBuffer, MTLCommandQueue, MTLDrawable, MTLTexture, MTLTextureType};
    use objc2_quartz_core::{CAMetalDrawable, CAMetalLayer};
    use wgpu::hal::api::Metal;

    fn occluded(layer: &CAMetalLayer) -> bool {
        let mut current: *const AnyObject = (layer as *const CAMetalLayer).cast();
        unsafe {
            while let Some(at) = current.as_ref() {
                let delegate: *mut AnyObject = msg_send![at, delegate];
                if let Some(delegate) = delegate.as_ref() {
                    let window: *mut AnyObject = msg_send![delegate, window];
                    let Some(window) = window.as_ref() else {
                        return false;
                    };
                    let state: usize = msg_send![window, occlusionState];
                    return state & (1 << 1) == 0;
                }
                let above: *mut AnyObject = msg_send![at, superlayer];
                current = above;
            }
        }
        false
    }

    let Some(hook) = hook() else {
        return false;
    };
    let device: &wgpu::Device = renderer.device();
    let queue = renderer.queue();
    let Some(layer) =
        (unsafe { surface.as_hal::<Metal>() }).map(|s| s.render_layer().lock().clone())
    else {
        return false;
    };
    if occluded(&layer) {
        return false;
    }
    let asking = Instant::now();
    let Some(drawable) = layer.nextDrawable() else {
        return false;
    };
    let waited = asking.elapsed().as_nanos() as u64;
    let texture = drawable.texture();
    let width = (texture.width() as u32).min(source.width());
    let height = (texture.height() as u32).min(source.height());
    let size = wgpu::Extent3d {
        width,
        height,
        depth_or_array_layers: 1,
    };
    let target = unsafe {
        let raw = wgpu::hal::metal::Device::texture_from_raw(
            texture,
            source.format(),
            MTLTextureType::Type2D,
            1,
            1,
            wgpu::hal::CopyExtent {
                width,
                height,
                depth: 1,
            },
            None,
        );
        device.create_texture_from_hal::<Metal>(
            raw,
            &wgpu::TextureDescriptor {
                label: None,
                size,
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: source.format(),
                usage: wgpu::TextureUsages::COPY_DST,
                view_formats: &[],
            },
            wgpu::TextureUses::UNINITIALIZED,
        )
    };
    let mut encoder = device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_texture(source.as_image_copy(), target.as_image_copy(), size);
    renderer.commit(super::gpu_ledger::Submission::Present, encoder.finish());
    let Some(buffer) =
        (unsafe { queue.as_hal::<Metal>() }).and_then(|q| q.as_raw().commandBuffer())
    else {
        return false;
    };
    let label = LABEL.swap(0, Ordering::SeqCst);
    if label != 0 {
        WAITS
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push((label, waited));
    }
    let shown = RcBlock::new(move |shown: NonNull<ProtocolObject<dyn MTLDrawable>>| {
        hook(label, unsafe { shown.as_ref() }.presentedTime());
    });
    unsafe { drawable.addPresentedHandler(RcBlock::as_ptr(&shown)) };
    if layer.presentsWithTransaction() {
        buffer.commit();
        buffer.waitUntilScheduled();
        drawable.present();
    } else {
        buffer.presentDrawable(ProtocolObject::from_ref(&*drawable));
        buffer.commit();
    }
    true
}
