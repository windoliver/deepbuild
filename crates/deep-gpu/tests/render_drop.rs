use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use deep_gpu::wait::Render;

struct SlowToDrop(Arc<AtomicBool>);

impl Drop for SlowToDrop {
    fn drop(&mut self) {
        let mut n = 0u64;
        for i in 0..50_000_000u64 {
            n = std::hint::black_box(n.wrapping_add(i));
        }
        std::hint::black_box(n);
        self.0.store(true, Ordering::SeqCst);
    }
}

#[test]
fn a_dropped_render_thread_has_dropped_its_state_before_the_drop_returns() {
    let dropped = Arc::new(AtomicBool::new(false));
    let held = dropped.clone();
    let render = Render::start("render drop test", move || SlowToDrop(held)).unwrap();
    render.call("touch", |_| ()).unwrap();
    drop(render);
    assert!(
        dropped.load(Ordering::SeqCst),
        "the render thread still held its state after Render dropped, so it can drop a device racing process exit"
    );
}
