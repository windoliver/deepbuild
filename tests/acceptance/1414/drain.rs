use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use deep_gpu::device::{Backend, Gpu};
use deep_gpu::memory;
use deep_gpu::wait::{plant_polls_never_finish, take_expired, POLL_LIMIT};

const ID: &str = "#1414.21df5e74";
const MARGIN: Duration = Duration::from_secs(30);
const THREAD: &str = "acceptance 1414 drain";

#[test]
fn ac2_drain_on_a_device_whose_poll_never_finishes_returns_within_its_limit_and_its_expired_wait_names_the_wait_and_the_thread() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    plant_polls_never_finish();
    let before = take_expired();
    assert!(
        before.is_empty(),
        "{ID}: no wait has expired before the drain; these have: {before:?}"
    );
    let (tx, rx) = mpsc::channel();
    thread::Builder::new()
        .name(THREAD.into())
        .spawn(move || {
            memory::drain(&device);
            let _ = tx.send(());
        })
        .expect("a thread for the drain");
    match rx.recv_timeout(POLL_LIMIT + MARGIN) {
        Ok(()) => {}
        Err(mpsc::RecvTimeoutError::Timeout) => panic!(
            "{ID}: memory::drain on a device whose poll never finishes still waits {MARGIN:?} past its limit of {POLL_LIMIT:?}"
        ),
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            panic!("{ID}: memory::drain panicked on the thread {THREAD:?} instead of returning")
        }
    }
    let expired = take_expired();
    assert!(
        expired
            .iter()
            .any(|wait| wait.contains("drain") && wait.contains(THREAD)),
        "{ID}: the drain's expired wait is recorded naming the wait (drain) and the thread ({THREAD}); the expired waits are {expired:?}"
    );
    let again = take_expired();
    assert!(
        again.is_empty(),
        "{ID}: an expired wait is taken once; a second take still holds {again:?}"
    );
}
