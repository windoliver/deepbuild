use std::fmt;
use std::ops::Deref;
use std::sync::{Arc, Condvar, Mutex, OnceLock};

pub const THREAD: &str = "deep-gpu pipelines";

static MAKING: Mutex<usize> = Mutex::new(0);
static MADE: Condvar = Condvar::new();

pub struct Later<T>(Arc<OnceLock<Result<T, String>>>);

impl<T> Later<T> {
    pub fn ready(value: T) -> Later<T> {
        Later(Arc::new(OnceLock::from(Ok(value))))
    }

    pub fn wait(&self) -> &T {
        match self.0.wait() {
            Ok(value) => value,
            Err(panicked) => panic!("{THREAD}: {panicked}"),
        }
    }
}

impl<T> Clone for Later<T> {
    fn clone(&self) -> Later<T> {
        Later(self.0.clone())
    }
}

impl<T> Deref for Later<T> {
    type Target = T;
    fn deref(&self) -> &T {
        self.wait()
    }
}

impl<T: fmt::Debug> fmt::Debug for Later<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_tuple("Later").field(&self.0.get()).finish()
    }
}

fn making() -> std::sync::MutexGuard<'static, usize> {
    MAKING.lock().unwrap_or_else(|e| e.into_inner())
}

#[cfg(not(target_arch = "wasm32"))]
struct Making;

#[cfg(not(target_arch = "wasm32"))]
impl Drop for Making {
    fn drop(&mut self) {
        *making() -= 1;
        MADE.notify_all();
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub trait Lane: Send + Sync + 'static {}

#[cfg(not(target_arch = "wasm32"))]
impl<T: Send + Sync + 'static> Lane for T {}

#[cfg(target_arch = "wasm32")]
pub trait Lane {}

#[cfg(target_arch = "wasm32")]
impl<T> Lane for T {}

#[cfg(not(target_arch = "wasm32"))]
pub fn later<T: Lane>(make: impl FnOnce() -> T + Send + 'static) -> Later<T> {
    let cell = Arc::new(OnceLock::new());
    let filled = cell.clone();
    *making() += 1;
    let making = Making;
    std::thread::Builder::new()
        .name(THREAD.into())
        .spawn(move || {
            let _making = making;
            let filled = filled;
            let made = std::panic::catch_unwind(std::panic::AssertUnwindSafe(make));
            let _ = filled.set(made.map_err(|p| {
                p.downcast_ref::<&str>()
                    .map(|s| s.to_string())
                    .or_else(|| p.downcast_ref::<String>().cloned())
                    .unwrap_or_default()
            }));
        })
        .expect("spawn a pipelines thread");
    Later(cell)
}

#[cfg(target_arch = "wasm32")]
pub fn later<T>(make: impl FnOnce() -> T) -> Later<T> {
    Later::ready(make())
}

#[cfg(not(target_arch = "wasm32"))]
pub fn beside<A: Send, B>(a: impl FnOnce() -> A + Send, b: impl FnOnce() -> B) -> (A, B) {
    std::thread::scope(|s| {
        let a = std::thread::Builder::new()
            .name(THREAD.into())
            .spawn_scoped(s, a)
            .expect("spawn a pipelines thread");
        let b = b();
        let a = a.join().unwrap_or_else(|p| std::panic::resume_unwind(p));
        (a, b)
    })
}

#[cfg(target_arch = "wasm32")]
pub fn beside<A, B>(a: impl FnOnce() -> A, b: impl FnOnce() -> B) -> (A, B) {
    (a(), b())
}

pub fn settle() {
    let mut left = making();
    while *left > 0 {
        left = MADE.wait(left).unwrap_or_else(|e| e.into_inner());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_later_value_is_made_on_a_pipelines_thread_and_settle_waits_for_it() {
        let gate = Arc::new(Mutex::new(()));
        let held = gate.lock().unwrap();
        let opened = gate.clone();
        let made = later(move || {
            drop(opened.lock());
            std::thread::current().name().map(str::to_string)
        });
        assert!(made.0.get().is_none(), "made before its gate opened");
        drop(held);
        settle();
        assert!(made.0.get().is_some(), "settle returned before it was made");
        assert_eq!(made.as_deref(), Some(THREAD));
    }

    struct LetGoAt(Arc<Mutex<()>>);

    impl Drop for LetGoAt {
        fn drop(&mut self) {
            drop(self.0.lock());
        }
    }

    #[test]
    fn settle_waits_until_a_value_nobody_kept_is_let_go() {
        let [made, gone] = [(); 2].map(|_| Arc::new(Mutex::new(())));
        let (making, held) = (made.lock().unwrap(), gone.lock().unwrap());
        let (opened, value) = (made.clone(), LetGoAt(gone.clone()));
        drop(later(move || {
            drop(opened.lock());
            value
        }));
        drop(making);
        let (tx, settled) = std::sync::mpsc::channel();
        let settling = std::thread::spawn(move || {
            settle();
            tx.send(()).unwrap();
        });
        assert!(
            settled
                .recv_timeout(std::time::Duration::from_millis(300))
                .is_err(),
            "settle returned before the value was let go"
        );
        drop(held);
        settled
            .recv_timeout(std::time::Duration::from_secs(30))
            .unwrap();
        settling.join().unwrap();
    }

    #[test]
    fn a_device_is_let_go_only_once_the_pipelines_made_beside_it_are_made() {
        let gpu = crate::device::Gpu::open(crate::device::Backend::Noop).expect("the noop device");
        let device = gpu.device();
        drop(gpu);
        let gate = Arc::new(Mutex::new(()));
        let held = gate.lock().unwrap();
        let opened = gate.clone();
        let made = later(move || drop(opened.lock()));
        let (tx, let_go) = std::sync::mpsc::channel();
        let dropping = std::thread::spawn(move || {
            drop(device);
            tx.send(()).unwrap();
        });
        assert!(
            let_go
                .recv_timeout(std::time::Duration::from_millis(300))
                .is_err(),
            "the device was let go while a pipeline was still being made beside it"
        );
        drop(held);
        let_go
            .recv_timeout(std::time::Duration::from_secs(30))
            .expect("the device is let go once the pipeline is made");
        dropping.join().unwrap();
        assert!(made.0.get().is_some());
    }

    #[test]
    fn a_panic_while_making_reaches_whoever_reads_it() {
        let made: Later<u32> = later(|| panic!("no pipeline"));
        let read = std::panic::catch_unwind(|| *made);
        let message = read.expect_err("a read of a panicked make panics");
        let message = message
            .downcast_ref::<String>()
            .cloned()
            .unwrap_or_default();
        assert!(message.contains("no pipeline"), "{message}");
    }
}
