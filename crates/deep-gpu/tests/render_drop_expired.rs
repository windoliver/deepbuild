use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use deep_gpu::wait::{expire, Render};

struct DropsLikeAHungDevice(mpsc::Receiver<()>);

impl Drop for DropsLikeAHungDevice {
    fn drop(&mut self) {
        let _ = self.0.recv();
    }
}

#[test]
fn after_a_wait_expired_a_dropped_render_returns_without_waiting_on_its_thread() {
    let (release, hung) = mpsc::channel();
    let render = Render::start("render drop test", move || DropsLikeAHungDevice(hung)).unwrap();
    render.call("touch", |_| ()).unwrap();
    expire("render drop test", Duration::ZERO);
    let (done, dropped) = mpsc::channel();
    thread::spawn(move || {
        drop(render);
        let _ = done.send(());
    });
    let returned = dropped.recv_timeout(Duration::from_secs(30)).is_ok();
    drop(release);
    assert!(
        returned,
        "Render's drop waited on a thread whose state drops like a hung device, after a wait had expired"
    );
}
