use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use deep_gpu::device::{Backend, Gpu};
use deep_gpu::submission::Submissions;
use deep_gpu::wait::Render;

const LIMIT: Duration = Duration::from_secs(2);
const A_TILE: Duration = Duration::from_millis(100);

fn render_thread(name: &str) -> Render<Arc<Gpu>> {
    Render::start(name, || Gpu::open(Backend::Noop).expect("a device")).expect("a thread")
}

fn trace_while(gpu: &Gpu, more: impl Fn() -> bool) {
    let device = gpu.device();
    let mut submissions = Submissions::begin(&device, None);
    while more() {
        thread::sleep(A_TILE);
        let tile = device.device.create_command_encoder(&Default::default());
        submissions.complete(tile, "tile", 0).expect("a tile");
    }
}

fn trace_for(gpu: &Gpu, long: Duration) {
    let started = Instant::now();
    trace_while(gpu, || started.elapsed() < long);
}

fn hang_until(released: &Receiver<()>) {
    let _ = released.recv_timeout(5 * LIMIT);
}

#[test]
fn a_call_longer_than_the_limit_is_answered_while_its_submissions_keep_finishing() {
    let render = render_thread("long final");
    let answered = render
        .send("view3d", |gpu| trace_for(gpu, 3 * LIMIT))
        .expect("the call is taken");
    let answer = render.answer_within(LIMIT, "view3d", &answered);
    assert_eq!(answer, Ok(()));
}

#[test]
fn a_call_that_hangs_after_its_submissions_is_given_up_on_by_name() {
    let render = render_thread("hung final");
    let (release, released) = channel();
    let answered = render
        .send("view3d", move |gpu| {
            trace_for(gpu, LIMIT);
            hang_until(&released);
        })
        .expect("the call is taken");
    let answer = render.answer_within(LIMIT, "view3d", &answered);
    drop(release);
    let given_up = "the call `view3d` on the thread `hung final` passed its limit of 2s";
    assert_eq!(answer, Err(given_up.to_string()));
    assert_eq!(render.dead(), Some(given_up.to_string()));
}

#[test]
fn another_threads_submissions_do_not_keep_a_hung_call_waiting() {
    let (stop, stopped) = channel::<()>();
    let busy = render_thread("busy final");
    let tracing = busy.send("view3d", move |gpu| {
        trace_while(gpu, || stopped.try_recv() == Err(TryRecvError::Empty));
    });
    let hung = render_thread("hung beside it");
    let (release, released) = channel();
    let answered = hung
        .send("view3d", move |_| hang_until(&released))
        .expect("the call is taken");
    let answer = hung.answer_within(LIMIT, "view3d", &answered);
    drop((release, stop));
    let given_up = "the call `view3d` on the thread `hung beside it` passed its limit of 2s";
    assert_eq!(answer, Err(given_up.to_string()));
    let tracing = tracing.expect("the call is taken");
    assert_eq!(busy.answer("view3d", &tracing), Ok(()));
}
