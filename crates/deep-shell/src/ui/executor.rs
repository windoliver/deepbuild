use std::cmp::Reverse;
use std::collections::{BinaryHeap, VecDeque};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Condvar, Mutex};
use std::task::{Context as Poll, Poll as Polled, Waker};
use std::time::{Duration, Instant};

use async_task::Runnable;

enum Clock {
    Real(Instant),
    Test(Duration),
}

struct Timer {
    due: Duration,
    seq: u64,
    waker: Waker,
}

impl PartialEq for Timer {
    fn eq(&self, o: &Timer) -> bool {
        (self.due, self.seq) == (o.due, o.seq)
    }
}

impl Eq for Timer {}

impl PartialOrd for Timer {
    fn partial_cmp(&self, o: &Timer) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}

impl Ord for Timer {
    fn cmp(&self, o: &Timer) -> std::cmp::Ordering {
        (self.due, self.seq).cmp(&(o.due, o.seq))
    }
}

type Wake = Arc<dyn Fn() + Send + Sync>;

struct State {
    foreground: VecDeque<Runnable>,
    background: VecDeque<Runnable>,
    timers: BinaryHeap<Reverse<Timer>>,
    clock: Clock,
    seq: u64,
    wake: Option<Wake>,
    stopped: bool,
}

struct Shared {
    state: Mutex<State>,
    work: Condvar,
}

#[derive(Clone)]
pub struct Dispatcher {
    shared: Arc<Shared>,
}

impl Dispatcher {
    fn with_clock(clock: Clock) -> Dispatcher {
        Dispatcher {
            shared: Arc::new(Shared {
                state: Mutex::new(State {
                    foreground: VecDeque::new(),
                    background: VecDeque::new(),
                    timers: BinaryHeap::new(),
                    clock,
                    seq: 0,
                    wake: None,
                    stopped: false,
                }),
                work: Condvar::new(),
            }),
        }
    }

    pub fn real(background_threads: usize) -> Dispatcher {
        let dispatcher = Dispatcher::with_clock(Clock::Real(Instant::now()));
        for index in 0..background_threads {
            let shared = dispatcher.shared.clone();
            std::thread::Builder::new()
                .name(format!("deep-shell background {index}"))
                .spawn(move || background_loop(shared))
                .expect("a background thread starts");
        }
        dispatcher
    }

    pub fn test() -> Dispatcher {
        Dispatcher::with_clock(Clock::Test(Duration::ZERO))
    }

    pub fn is_test(&self) -> bool {
        matches!(self.lock().clock, Clock::Test(_))
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.shared.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn set_wake(&self, wake: impl Fn() + Send + Sync + 'static) {
        self.lock().wake = Some(Arc::new(wake));
    }

    pub fn now(&self) -> Duration {
        match self.lock().clock {
            Clock::Real(start) => start.elapsed(),
            Clock::Test(at) => at,
        }
    }

    fn schedule_foreground(&self, runnable: Runnable) {
        let wake = {
            let mut state = self.lock();
            state.foreground.push_back(runnable);
            state.wake.clone()
        };
        if let Some(wake) = wake {
            wake();
        }
    }

    fn schedule_background(&self, runnable: Runnable) {
        let mut state = self.lock();
        if matches!(state.clock, Clock::Test(_)) {
            state.foreground.push_back(runnable);
        } else {
            state.background.push_back(runnable);
            self.shared.work.notify_one();
        }
    }

    fn add_timer(&self, due: Duration, waker: Waker) {
        let wake = {
            let mut state = self.lock();
            state.seq += 1;
            let seq = state.seq;
            let soonest = state.timers.peek().is_none_or(|t| due < t.0.due);
            state.timers.push(Reverse(Timer { due, seq, waker }));
            soonest.then(|| state.wake.clone()).flatten()
        };
        if let Some(wake) = wake {
            wake();
        }
    }

    fn fire_due_timers(&self) {
        let wakers: Vec<Waker> = {
            let mut state = self.lock();
            let now = match state.clock {
                Clock::Real(start) => start.elapsed(),
                Clock::Test(at) => at,
            };
            let mut due = Vec::new();
            while state.timers.peek().is_some_and(|t| t.0.due <= now) {
                due.push(state.timers.pop().expect("a timer").0.waker);
            }
            due
        };
        for waker in wakers {
            waker.wake();
        }
    }

    pub fn next_timer(&self) -> Option<Duration> {
        self.lock().timers.peek().map(|t| t.0.due)
    }

    pub fn run_foreground(&self) -> bool {
        self.fire_due_timers();
        let mut ran = false;
        loop {
            let next = self.lock().foreground.pop_front();
            match next {
                Some(runnable) => {
                    runnable.run();
                    ran = true;
                }
                None => return ran,
            }
        }
    }

    pub fn run_until_parked(&self) {
        while self.run_foreground() {}
    }

    pub fn advance_clock(&self, by: Duration) {
        let target = match &mut self.lock().clock {
            Clock::Test(at) => *at + by,
            Clock::Real(_) => panic!("advance_clock runs only under the test clock"),
        };
        loop {
            self.run_until_parked();
            let step = {
                let mut state = self.lock();
                let next = state
                    .timers
                    .peek()
                    .map(|t| t.0.due)
                    .filter(|due| *due <= target);
                if let Clock::Test(at) = &mut state.clock {
                    *at = next.unwrap_or(target).max(*at);
                }
                next
            };
            if step.is_none() {
                break;
            }
        }
        self.run_until_parked();
    }

    pub fn stop(&self) {
        self.lock().stopped = true;
        self.shared.work.notify_all();
    }
}

fn background_loop(shared: Arc<Shared>) {
    loop {
        let runnable = {
            let mut state = shared.state.lock().unwrap_or_else(|e| e.into_inner());
            loop {
                if state.stopped {
                    return;
                }
                if let Some(r) = state.background.pop_front() {
                    break r;
                }
                state = shared.work.wait(state).unwrap_or_else(|e| e.into_inner());
            }
        };
        runnable.run();
    }
}

#[must_use]
pub enum Task<T> {
    Ready(Option<T>),
    Spawned(async_task::Task<T>),
}

impl<T> Task<T> {
    pub fn ready(value: T) -> Task<T> {
        Task::Ready(Some(value))
    }

    pub fn detach(self) {
        if let Task::Spawned(task) = self {
            task.detach();
        }
    }
}

impl<T> Unpin for Task<T> {}

impl<T> Future for Task<T> {
    type Output = T;
    fn poll(self: Pin<&mut Self>, cx: &mut Poll<'_>) -> Polled<T> {
        match self.get_mut() {
            Task::Ready(value) => Polled::Ready(value.take().expect("a ready task is polled once")),
            Task::Spawned(task) => Pin::new(task).poll(cx),
        }
    }
}

#[derive(Clone)]
pub struct ForegroundExecutor {
    dispatcher: Dispatcher,
}

impl ForegroundExecutor {
    pub fn new(dispatcher: Dispatcher) -> Self {
        ForegroundExecutor { dispatcher }
    }

    pub fn spawn<T: 'static>(&self, future: impl Future<Output = T> + 'static) -> Task<T> {
        let dispatcher = self.dispatcher.clone();
        let (runnable, task) =
            async_task::spawn_local(future, move |r| dispatcher.schedule_foreground(r));
        runnable.schedule();
        Task::Spawned(task)
    }
}

#[derive(Clone)]
pub struct BackgroundExecutor {
    dispatcher: Dispatcher,
}

impl BackgroundExecutor {
    pub fn new(dispatcher: Dispatcher) -> Self {
        BackgroundExecutor { dispatcher }
    }

    pub fn spawn<T: Send + 'static>(
        &self,
        future: impl Future<Output = T> + Send + 'static,
    ) -> Task<T> {
        let dispatcher = self.dispatcher.clone();
        let (runnable, task) =
            async_task::spawn(future, move |r| dispatcher.schedule_background(r));
        runnable.schedule();
        Task::Spawned(task)
    }

    pub fn timer(&self, after: Duration) -> Task<()> {
        let due = self.dispatcher.now() + after;
        let dispatcher = self.dispatcher.clone();
        self.spawn(Sleep { due, dispatcher })
    }

    pub fn now(&self) -> Duration {
        self.dispatcher.now()
    }

    pub fn is_test(&self) -> bool {
        self.dispatcher.is_test()
    }

    pub fn run_until_parked(&self) {
        self.dispatcher.run_until_parked();
    }

    pub fn advance_clock(&self, by: Duration) {
        self.dispatcher.advance_clock(by);
    }

    pub fn block<T>(&self, future: impl Future<Output = T>) -> T {
        futures::executor::block_on(future)
    }
}

struct Sleep {
    due: Duration,
    dispatcher: Dispatcher,
}

impl Future for Sleep {
    type Output = ();
    fn poll(self: Pin<&mut Self>, cx: &mut Poll<'_>) -> Polled<()> {
        if self.dispatcher.now() >= self.due {
            return Polled::Ready(());
        }
        self.dispatcher.add_timer(self.due, cx.waker().clone());
        Polled::Pending
    }
}
