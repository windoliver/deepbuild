use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

use deep_canvas_cells::recording::{convert, Recording};

struct Counting;
static LIVE: AtomicUsize = AtomicUsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        let now = LIVE.fetch_add(l.size(), Relaxed) + l.size();
        PEAK.fetch_max(now, Relaxed);
        System.alloc(l)
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        LIVE.fetch_sub(l.size(), Relaxed);
        System.dealloc(p, l)
    }
}

#[global_allocator]
static A: Counting = Counting;

const FLICKS: i64 = 705_600_000;

fn word(n: usize) -> String {
    const S: [&str; 10] = ["ka", "lo", "mi", "nu", "pe", "ra", "si", "tu", "vo", "ze"];
    n.to_string()
        .bytes()
        .map(|d| S[(d - b'0') as usize])
        .collect()
}

fn code_film() -> Recording {
    let chunks = (1..600 * 4)
        .map(|k| {
            let text = match k % 40 {
                0 => format!("\x1b[1;32mpassed {}\x1b[0m\r\n", word(k)),
                _ => format!("test_{} \x1b[32mPASSED\x1b[0m\r\n", word(k)),
            };
            (k as i64 * FLICKS / 4, text.into_bytes())
        })
        .collect();
    Recording {
        cols: 80,
        rows: 24,
        chunks,
    }
}

const MB: usize = 1_000_000;

#[test]
fn a_ten_minute_recording_converts_and_is_kept_in_tens_of_megabytes() {
    let r = code_film();
    let start = LIVE.load(Relaxed);
    PEAK.store(start, Relaxed);
    let mut held = Some(convert(&r));
    let reply = serde_json::to_string(&held).expect("a reply");
    drop(held.take());
    let worker_peak = PEAK.load(Relaxed) - start;

    let start = LIVE.load(Relaxed);
    PEAK.store(start, Relaxed);
    held = Some(serde_json::from_str(&reply).expect("a conversion"));
    let (read_peak, kept) = (PEAK.load(Relaxed) - start, LIVE.load(Relaxed) - start);
    eprintln!(
        "worker peak {} MB, reply {} MB, read peak {} MB, kept {} MB",
        worker_peak / MB,
        reply.len() / MB,
        read_peak / MB,
        kept / MB
    );
    assert_eq!(serde_json::to_string(&held).expect("a reply"), reply);
    assert!(
        worker_peak < 60 * MB,
        "the worker peaks at {} MB",
        worker_peak / MB
    );
    assert!(
        read_peak < 60 * MB,
        "reading the reply peaks at {} MB",
        read_peak / MB
    );
    assert!(kept < 30 * MB, "the kept copy holds {} MB", kept / MB);
}
