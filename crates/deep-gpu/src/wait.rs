use std::cell::OnceCell;
use std::fmt;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

pub const POLL_LIMIT: Duration = Duration::from_secs(1700);
pub const CALL_LIMIT: Duration = Duration::from_secs(1700);
pub const POOL_LIMIT: Duration = Duration::from_secs(30);
pub const WAIT_FREE_LIMIT: Duration = Duration::from_secs(10);
pub const WAIT_FREE_RETRIES: u32 = 5;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Expired {
    pub wait: String,
    pub thread: String,
    pub limit: Duration,
}

impl fmt::Display for Expired {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "the wait `{}` on the thread `{}` passed its limit of {:?}",
            self.wait, self.thread, self.limit
        )
    }
}

impl std::error::Error for Expired {}

impl From<Expired> for String {
    fn from(expired: Expired) -> String {
        expired.to_string()
    }
}

static FIRST_EXPIRED: OnceLock<Expired> = OnceLock::new();
const EXPIRED_KEPT: usize = 64;
// cache: entries 64, bytes 64 expired waits' lines
static EXPIRED: Mutex<Vec<String>> = Mutex::new(Vec::new());
static POLLS_NEVER_FINISH: AtomicBool = AtomicBool::new(false);
static SLOTS_NEVER_FREE: AtomicBool = AtomicBool::new(false);
static COUNTS_IN_POLL_ALONE: AtomicBool = AtomicBool::new(false);

pub fn plant_counts_in_poll_alone() {
    COUNTS_IN_POLL_ALONE.store(true, Ordering::Relaxed);
}

pub fn plant_polls_never_finish() {
    POLLS_NEVER_FINISH.store(true, Ordering::Relaxed);
}

pub fn plant_slots_never_free() {
    SLOTS_NEVER_FREE.store(true, Ordering::Relaxed);
}

pub fn slots_never_free() -> bool {
    SLOTS_NEVER_FREE.load(Ordering::Relaxed)
}

pub fn first_expired() -> Option<Expired> {
    FIRST_EXPIRED.get().cloned()
}

pub fn take_expired() -> Vec<String> {
    std::mem::take(&mut *held(&EXPIRED))
}

pub fn expire(wait: &str, limit: Duration) -> Expired {
    let expired = Expired {
        wait: wait.to_string(),
        thread: thread::current().name().unwrap_or("unnamed").to_string(),
        limit,
    };
    eprintln!("{expired}");
    let mut held = held(&EXPIRED);
    if held.len() == EXPIRED_KEPT {
        held.remove(0);
    }
    held.push(expired.to_string());
    drop(held);
    FIRST_EXPIRED.get_or_init(|| expired.clone());
    expired
}

pub fn poll(device: &wgpu::Device, wait: &str) -> Result<(), Expired> {
    poll_for(device, None, wait)
}

pub fn poll_until(
    device: &wgpu::Device,
    sent: wgpu::SubmissionIndex,
    wait: &str,
) -> Result<(), Expired> {
    poll_for(device, Some(sent), wait)
}

fn poll_for(
    device: &wgpu::Device,
    submission_index: Option<wgpu::SubmissionIndex>,
    wait: &str,
) -> Result<(), Expired> {
    if let Some(first) = first_expired() {
        return Err(first);
    }
    if submission_index.is_none() || !COUNTS_IN_POLL_ALONE.load(Ordering::Relaxed) {
        crate::counted::count_wait(device);
    }
    if POLLS_NEVER_FINISH.load(Ordering::Relaxed) {
        thread::sleep(POLL_LIMIT);
        return Err(expire(wait, POLL_LIMIT));
    }
    let bounded = wgpu::PollType::Wait {
        submission_index,
        timeout: Some(POLL_LIMIT),
    };
    match device.poll(bounded) {
        Err(wgpu::PollError::Timeout) => Err(expire(wait, POLL_LIMIT)),
        _ => Ok(()),
    }
}

thread_local! {
    static FINISHED: OnceCell<Arc<Mutex<Instant>>> = const { OnceCell::new() };
}

pub fn submission_finished() {
    FINISHED.with(|finished| {
        if let Some(last) = finished.get() {
            *held(last) = Instant::now();
        }
    });
}

type Work<S> = Box<dyn FnOnce(&mut S) + Send>;

pub struct Render<S> {
    work: mpsc::Sender<Work<S>>,
    thread: String,
    dead: Arc<Mutex<Option<String>>>,
    finished: Arc<Mutex<Instant>>,
    running: Option<thread::JoinHandle<()>>,
}

fn held<T>(lock: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(|e| e.into_inner())
}

fn said(panic: &(dyn std::any::Any + Send)) -> &str {
    panic
        .downcast_ref::<String>()
        .map(String::as_str)
        .or_else(|| panic.downcast_ref::<&str>().copied())
        .unwrap_or("no message")
}

impl<S: 'static> Render<S> {
    pub fn start(
        thread: &str,
        state: impl FnOnce() -> S + Send + 'static,
    ) -> std::io::Result<Render<S>> {
        let (work, queued) = mpsc::channel::<Work<S>>();
        let dead = Arc::new(Mutex::new(None));
        let died = dead.clone();
        let finished = Arc::new(Mutex::new(Instant::now()));
        let last = finished.clone();
        let running = thread::Builder::new()
            .name(thread.to_string())
            .spawn(move || {
                let _ = FINISHED.with(|finished| finished.set(last));
                let mut state = state();
                for work in queued {
                    work(&mut state);
                    if held(&died).is_some() {
                        break;
                    }
                }
            })?;
        Ok(Render {
            work,
            thread: thread.to_string(),
            dead,
            finished,
            running: Some(running),
        })
    }

    pub fn dead(&self) -> Option<String> {
        held(&self.dead).clone()
    }

    pub fn send<R: Send + 'static>(
        &self,
        call: &str,
        f: impl FnOnce(&mut S) -> R + Send + 'static,
    ) -> Result<mpsc::Receiver<Result<R, String>>, String> {
        if let Some(why) = self.dead() {
            return Err(why);
        }
        let (answer, answered) = mpsc::channel();
        let dead = self.dead.clone();
        let named = format!("the call `{call}` on the thread `{}`", self.thread);
        let sent = self.work.send(Box::new(move |state| {
            let ran = catch_unwind(AssertUnwindSafe(|| run_apart(f, state))).map_err(|panic| {
                let why = format!("{named} panicked: {}", said(panic.as_ref()));
                held(&dead).get_or_insert(why).clone()
            });
            let _ = answer.send(ran);
        }));
        match sent {
            Ok(()) => Ok(answered),
            Err(_) => Err(self.ended(call)),
        }
    }

    pub fn call<R: Send + 'static>(
        &self,
        call: &str,
        f: impl FnOnce(&mut S) -> R + Send + 'static,
    ) -> Result<R, String> {
        let answered = self.send(call, f)?;
        self.answer(call, &answered)
    }

    pub fn answer<R>(
        &self,
        call: &str,
        answered: &mpsc::Receiver<Result<R, String>>,
    ) -> Result<R, String> {
        self.answer_within(CALL_LIMIT, call, answered)
    }

    pub fn answer_within<R>(
        &self,
        limit: Duration,
        call: &str,
        answered: &mpsc::Receiver<Result<R, String>>,
    ) -> Result<R, String> {
        let mut from = Instant::now();
        loop {
            match answered.recv_timeout(limit.saturating_sub(from.elapsed())) {
                Ok(ran) => return ran,
                Err(mpsc::RecvTimeoutError::Disconnected) => return Err(self.ended(call)),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
            let finished = *held(&self.finished);
            if finished <= from {
                let why = format!(
                    "the call `{call}` on the thread `{}` passed its limit of {limit:?}",
                    self.thread
                );
                return Err(held(&self.dead).get_or_insert(why).clone());
            }
            from = finished;
        }
    }

    fn ended(&self, call: &str) -> String {
        let why = format!("the call `{call}` found the thread `{}` ended", self.thread);
        held(&self.dead).get_or_insert(why).clone()
    }
}

impl<S> Drop for Render<S> {
    fn drop(&mut self) {
        drop(std::mem::replace(&mut self.work, mpsc::channel().0));
        if held(&self.dead).is_none() && first_expired().is_none() {
            if let Some(running) = self.running.take() {
                let _ = running.join();
            }
        }
    }
}

#[inline(never)]
fn run_apart<S, R>(f: impl FnOnce(&mut S) -> R, state: &mut S) -> R {
    f(state)
}
