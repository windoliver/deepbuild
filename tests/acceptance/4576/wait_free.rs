use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::{Job, Pool};
use deep_gpu::render::{Determinism, Pass, RenderModule, Resolution, Target};
use deep_gpu::ring::SlotState;
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, Ui, View};

const ID: &str = "#4576.4d661536";
const BUSY_FOR: Duration = Duration::from_millis(200);
const MOST_WAKEUPS: u64 = 2;

struct Counting;

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.realloc(ptr, layout, size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static COUNTING: Counting = Counting;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

struct Clears {
    epoch: Option<u64>,
}

impl RenderModule for Clears {
    fn name(&self) -> &'static str {
        "test.clears"
    }

    fn declared(&self) -> Vec<&'static str> {
        Vec::new()
    }

    fn passes(&self) -> Vec<Pass> {
        vec![Pass {
            name: "clear".into(),
            place: "geometry",
            order: 0,
            reads: Vec::new(),
            writes: vec!["slot"],
            keeps: Vec::new(),
            resolution: Resolution::Full,
            ns_per_px: 0.01,
            determinism: Determinism::SameMachine,
        }]
    }

    fn build(&mut self, device: &Device) -> Result<(), String> {
        self.epoch = Some(device.epoch);
        Ok(())
    }

    fn built_on(&self) -> Option<u64> {
        self.epoch
    }

    fn layers(&mut self, _: &Device, target: &Target) -> Vec<(String, Job)> {
        let view = target.view.clone();
        let job = Box::new(move |encoder: &mut wgpu::CommandEncoder| {
            let _ = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: None,
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
        }) as Job;
        vec![("clear".to_string(), job)]
    }
}

fn two_slot_view_on_noop() -> View {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let config = Config {
        path: Path::Copy,
        slots: 2,
        size: [16, 16],
        upload_bytes_per_frame: 1 << 20,
    };
    View::new(gpu, config, Box::new(Clears { epoch: None }), Pool::new(1)).expect("a view on noop")
}

fn draw_until_no_slot_is_free(view: &mut View, frame: &mut u64) {
    while view.ui().states().contains(&SlotState::Free) {
        let drawn = view.render(*frame).expect("renders").expect("a free slot");
        assert!(view.wait_done(drawn.slot), "frame {frame} finishes");
        *frame += 1;
    }
    assert!(
        view.ui().states().iter().all(|s| *s != SlotState::Free),
        "{ID}: every slot is busy before the wait: {:?}",
        view.ui().states()
    );
}

fn latch_after(ui: Ui, delay: Duration) -> thread::JoinHandle<Instant> {
    thread::spawn(move || {
        thread::sleep(delay);
        let latched = Instant::now();
        assert!(ui.latch().is_some(), "the UI thread's latch shows a ready slot");
        latched
    })
}

struct Waited {
    wakeups: u64,
    allocations: u64,
    started: Instant,
    returned: Instant,
    latched: Instant,
    free_after: bool,
}

fn waited_on_a_busy_ring(
    view: &mut View,
    frame: &mut u64,
    wait: impl FnOnce(&mut View) -> (Result<(), String>, u64),
) -> Waited {
    draw_until_no_slot_is_free(view, frame);
    let latch = latch_after(view.ui(), BUSY_FOR);
    deep_gpu::alloc::core_thread();
    let started = Instant::now();
    deep_gpu::alloc::start();
    let (result, wakeups) = wait(view);
    let allocations = deep_gpu::alloc::stop();
    let returned = Instant::now();
    let latched = latch.join().expect("the latch thread ends");
    result.expect("the wait ends with a free slot, not an error");
    Waited {
        wakeups,
        allocations,
        started,
        returned,
        latched,
        free_after: view.ui().states().contains(&SlotState::Free),
    }
}

fn wait_free_problem(w: &Waited) -> Option<String> {
    let mut problems = Vec::new();
    if !w.free_after {
        problems.push("no slot was free when it returned".to_string());
    }
    if w.returned < w.latched {
        problems.push(format!(
            "it returned {:?} before the latch freed a slot",
            w.latched - w.returned
        ));
    }
    if w.wakeups == 0 || w.wakeups > MOST_WAKEUPS {
        problems.push(format!(
            "it woke {} times over {:?} of waiting; a Condvar signalled by the latch wakes 1 to {MOST_WAKEUPS} times",
            w.wakeups,
            w.returned - w.started
        ));
    }
    if w.allocations > 0 {
        problems.push(format!(
            "it made {} heap allocations while waiting; the criterion is 0",
            w.allocations
        ));
    }
    (!problems.is_empty()).then(|| format!("{ID}: waiting on a busy ring: {}", problems.join("; ")))
}

fn view_wait_free(view: &mut View) -> (Result<(), String>, u64) {
    let before = view.wait_free_wakeups();
    let mut waits = 0;
    let result = view.wait_free(&mut waits);
    (result, view.wait_free_wakeups() - before)
}

fn planted_sleep_poll_wait_free(view: &mut View) -> (Result<(), String>, u64) {
    let ui = view.ui();
    let mut wakeups = 0;
    while !ui.states().contains(&SlotState::Free) {
        thread::sleep(Duration::from_micros(50));
        wakeups += 1;
    }
    (Ok(()), wakeups)
}

#[test]
fn ac3_4d661536_wait_free_on_a_busy_ring_wakes_by_its_condvar_once_with_no_sleep_poll_and_no_heap_allocation() {
    let _turn = one_at_a_time();
    let mut view = two_slot_view_on_noop();
    let mut frame = 0;
    let warm = waited_on_a_busy_ring(&mut view, &mut frame, view_wait_free);
    assert!(warm.free_after, "{ID}: the first wait ends with a free slot");
    let waited = waited_on_a_busy_ring(&mut view, &mut frame, view_wait_free);
    if let Some(problem) = wait_free_problem(&waited) {
        panic!("{problem}");
    }
}

#[test]
fn ac3_4d661536_planted_50_us_sleep_loop_fails_the_wakeup_count_check() {
    let _turn = one_at_a_time();
    let mut view = two_slot_view_on_noop();
    let mut frame = 0;
    let _ = waited_on_a_busy_ring(&mut view, &mut frame, planted_sleep_poll_wait_free);
    let waited = waited_on_a_busy_ring(&mut view, &mut frame, planted_sleep_poll_wait_free);
    let problem = wait_free_problem(&waited);
    assert!(
        problem.as_deref().is_some_and(|p| p.contains("it woke")),
        "{ID}: a 50 us sleep loop fails the wakeup-count check; it woke {} times and allocated {} times",
        waited.wakeups,
        waited.allocations
    );
}
