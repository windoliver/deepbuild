use std::sync::Arc;

use deep_gpu::counted::Reading;
use deep_gpu::device::{Backend, Device, Gpu};

pub const UI_THREAD: &str = "main";
pub const RENDER_THREAD: &str = "acceptance-4632-render";

pub fn on_thread<R: Send + 'static>(name: &str, f: impl FnOnce() -> R + Send + 'static) -> R {
    std::thread::Builder::new()
        .name(name.to_string())
        .spawn(f)
        .expect("the thread starts")
        .join()
        .expect("the thread finishes")
}

pub fn read_frame_on(thread: &str, frame: fn(&Device)) -> Reading {
    on_thread(thread, move || {
        let gpu: Arc<Gpu> = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
        let device = gpu.device();
        let before = device.device.counts().read();
        frame(&device);
        device.device.counts().read().since(before)
    })
}

pub fn waits_through_poll_and_poll_until(device: &Device) {
    deep_gpu::wait::poll(&device.device, "acceptance 4632 poll").expect("the noop device's poll returns");
    let sent = device.queue.submit(std::iter::empty());
    deep_gpu::wait::poll_until(&device.device, sent, "acceptance 4632 poll_until")
        .expect("the noop device's poll_until returns");
}

pub fn waits_on_nothing(device: &Device) {
    device.queue.submit(std::iter::empty());
}

pub fn waits_once(device: &Device) {
    deep_gpu::wait::poll(&device.device, "acceptance 4632 ui poll").expect("the noop device's poll returns");
}

pub fn two_waits_problems(made: &Reading) -> Vec<String> {
    if made.waits == 2 {
        return Vec::new();
    }
    vec![format!(
        "a frame that waited twice, once through wait::poll and once through wait::poll_until, reads {} waits",
        made.waits
    )]
}
