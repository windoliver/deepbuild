use std::any::Any;
use std::panic::{catch_unwind, resume_unwind, AssertUnwindSafe};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, PoisonError};

type Task = Box<dyn FnOnce() + Send>;
type Ended<T> = Result<T, Box<dyn Any + Send>>;

const IDLE_MOST: usize = 64;

// cache: entries 64, bytes 1 KiB of senders and one thread's stack each
static IDLE: Mutex<Vec<Sender<Task>>> = Mutex::new(Vec::new());

fn hired() -> Sender<Task> {
    let idle = IDLE.lock().unwrap_or_else(PoisonError::into_inner).pop();
    idle.unwrap_or_else(|| {
        let (thread, tasks) = channel::<Task>();
        std::thread::spawn(move || tasks.into_iter().for_each(|task| task()));
        thread
    })
}

fn rested(crew: Vec<Sender<Task>>) {
    let mut idle = IDLE.lock().unwrap_or_else(PoisonError::into_inner);
    idle.extend(crew.into_iter().rev());
    idle.truncate(IDLE_MOST);
}

pub(crate) fn each<'a, T: Send + 'a>(jobs: Vec<Box<dyn FnOnce() -> T + Send + 'a>>) -> Vec<T> {
    let mut jobs = jobs.into_iter();
    let Some(own) = jobs.next() else {
        return Vec::new();
    };
    let crew: Vec<Sender<Task>> = jobs.as_slice().iter().map(|_| hired()).collect();
    let mut ended: Vec<Option<Ended<T>>> = (0..=crew.len()).map(|_| None).collect();
    let (end, ends) = channel::<(usize, Ended<T>)>();
    for ((at, job), thread) in (1..).zip(jobs).zip(&crew) {
        let end = end.clone();
        let task: Box<dyn FnOnce() + Send + 'a> = Box::new(move || {
            let _ = end.send((at, catch_unwind(AssertUnwindSafe(job))));
        });
        let task = unsafe { std::mem::transmute::<Box<dyn FnOnce() + Send + 'a>, Task>(task) };
        if let Err(unsent) = thread.send(task) {
            (unsent.0)();
        }
    }
    ended[0] = Some(catch_unwind(AssertUnwindSafe(own)));
    for (at, result) in ends.iter().take(crew.len()) {
        ended[at] = Some(result);
    }
    rested(crew);
    ended
        .into_iter()
        .map(|end| match end.expect("every job ended") {
            Ok(done) => done,
            Err(panic) => resume_unwind(panic),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::panic::{catch_unwind, AssertUnwindSafe};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    use super::each;

    type Job<'a> = Box<dyn FnOnce() -> usize + Send + 'a>;

    #[test]
    fn a_panic_reaches_the_caller_after_every_other_job_ended_and_the_next_jobs_answer_in_order() {
        for panics in 0..4_usize {
            let ended = AtomicUsize::new(0);
            let jobs = (0..4).map(|at| {
                let ended = &ended;
                Box::new(move || {
                    assert_ne!(at, panics, "planned");
                    std::thread::sleep(Duration::from_millis(20));
                    ended.fetch_add(1, Ordering::SeqCst);
                    at
                }) as Job<'_>
            });
            assert!(catch_unwind(AssertUnwindSafe(|| each(jobs.collect()))).is_err());
            assert_eq!(ended.load(Ordering::SeqCst), 3);
        }
        let jobs = (0..5_usize).map(|at| Box::new(move || at) as Job<'_>);
        assert_eq!(each(jobs.collect()), vec![0, 1, 2, 3, 4]);
    }
}
