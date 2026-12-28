use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use deep_gpu::device::{Backend, Gpu};
use deep_gpu::encode::{Job, Pool};
use deep_gpu::wait::POOL_LIMIT;

const ID: &str = "#1414.fc8bcc3d";
const MARGIN: Duration = Duration::from_secs(30);

struct ParksForeverWhenItsThreadExits;

impl Drop for ParksForeverWhenItsThreadExits {
    fn drop(&mut self) {
        loop {
            thread::park();
        }
    }
}

thread_local! {
    static NEVER_EXITS: ParksForeverWhenItsThreadExits = const { ParksForeverWhenItsThreadExits };
}

fn job_that_keeps_its_worker_from_exiting() -> Job {
    Box::new(|_: &mut wgpu::CommandEncoder| NEVER_EXITS.with(|_| ()))
}

#[test]
fn ac3_dropping_a_pool_whose_worker_thread_never_exits_returns_within_its_limit() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let pool = Pool::new(1);
    let jobs = vec![
        job_that_keeps_its_worker_from_exiting(),
        job_that_keeps_its_worker_from_exiting(),
    ];
    let encodes = pool.run(&device.device, &device.queue, jobs);
    assert_eq!(
        encodes.len(),
        2,
        "{ID}: the pool's one worker encoded both planted jobs before the drop"
    );
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        drop(pool);
        let _ = tx.send(());
    });
    match rx.recv_timeout(POOL_LIMIT + MARGIN) {
        Ok(()) => {}
        Err(mpsc::RecvTimeoutError::Timeout) => panic!(
            "{ID}: dropping a Pool whose worker thread (deep-gpu encode 0) never exits still waits {MARGIN:?} past its limit of {POOL_LIMIT:?}"
        ),
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            panic!("{ID}: dropping a Pool whose worker thread never exits panicked instead of returning")
        }
    }
}
