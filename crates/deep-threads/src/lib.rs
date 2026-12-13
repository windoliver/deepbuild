use std::sync::atomic::{AtomicUsize, Ordering};

use deep_canvas::schedule::Pool;

fn plant() -> Option<String> {
    #[cfg(feature = "env-plants")]
    return std::env::var("DEEP_THREADS_PLANT").ok();
    #[cfg(not(feature = "env-plants"))]
    None
}

fn cores() -> usize {
    std::thread::available_parallelism().map_or(1, |n| n.get())
}

pub fn cap() -> Option<usize> {
    if plant().as_deref() == Some("ignores_core_cap") {
        return Some(cores());
    }
    std::env::var("DEEP_THREADS")
        .ok()?
        .parse()
        .ok()
        .filter(|n| *n > 0)
}

#[derive(Debug)]
pub struct Threads {
    threads: usize,
    finish_order: bool,
}

impl Threads {
    pub fn from_env() -> Threads {
        Threads {
            threads: cap().unwrap_or_else(cores),
            finish_order: plant().as_deref() == Some("completion_order_sum"),
        }
    }
}

impl Pool for Threads {
    fn performance_cores(&self) -> usize {
        self.threads
    }

    fn run(&self, threads: usize, count: usize, job: &(dyn Fn(usize, usize) + Sync)) {
        let next = AtomicUsize::new(0);
        let work = |thread: usize| loop {
            let k = next.fetch_add(1, Ordering::Relaxed);
            if k >= count {
                break;
            }
            job(k, thread);
        };
        std::thread::scope(|scope| {
            for thread in 1..threads.min(self.threads).min(count) {
                let work = &work;
                scope.spawn(move || work(thread));
            }
            work(0);
        });
    }

    fn finish_order(&self) -> bool {
        self.finish_order
    }
}
