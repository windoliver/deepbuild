mod cow_common;

use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicI64, Ordering};

use cow_common::*;
use deep_logic::budget::cpu_ns;
use deep_logic::Planted;
use serde_json::Value;

struct LiveHeap;

static LIVE_HEAP_BYTES: AtomicI64 = AtomicI64::new(0);

unsafe impl GlobalAlloc for LiveHeap {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        LIVE_HEAP_BYTES.fetch_add(layout.size() as i64, Ordering::Relaxed);
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        LIVE_HEAP_BYTES.fetch_add(layout.size() as i64, Ordering::Relaxed);
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        LIVE_HEAP_BYTES.fetch_sub(layout.size() as i64, Ordering::Relaxed);
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        LIVE_HEAP_BYTES.fetch_add(new_size as i64 - layout.size() as i64, Ordering::Relaxed);
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static HEAP: LiveHeap = LiveHeap;

#[cfg(target_os = "macos")]
#[allow(deprecated)]
fn resident_bytes() -> i64 {
    let mut info: libc::mach_task_basic_info = unsafe { std::mem::zeroed() };
    let mut count = libc::MACH_TASK_BASIC_INFO_COUNT;
    let status = unsafe {
        libc::task_info(
            libc::mach_task_self(),
            libc::MACH_TASK_BASIC_INFO,
            &mut info as *mut _ as libc::task_info_t,
            &mut count,
        )
    };
    assert_eq!(status, libc::KERN_SUCCESS, "{ID}: task_info reads this process's resident size");
    info.resident_size as i64
}

#[cfg(not(target_os = "macos"))]
fn resident_bytes() -> i64 {
    let statm = std::fs::read_to_string("/proc/self/statm").unwrap_or_else(|e| panic!("{ID}: /proc/self/statm reads: {e}"));
    let pages: i64 = statm.split_whitespace().nth(1).and_then(|p| p.parse().ok()).unwrap_or_else(|| panic!("{ID}: statm holds a resident page count"));
    pages * unsafe { libc::sysconf(libc::_SC_PAGESIZE) } as i64
}

struct MemoryMark {
    heap: i64,
    resident: i64,
}

fn memory_mark() -> MemoryMark {
    MemoryMark { heap: LIVE_HEAP_BYTES.load(Ordering::Relaxed), resident: resident_bytes() }
}

fn growth_since(mark: &MemoryMark) -> (i64, i64) {
    let now = memory_mark();
    (now.heap - mark.heap, now.resident - mark.resident)
}

fn one_minute_load() -> f64 {
    let mut load = [0f64; 3];
    let n = unsafe { libc::getloadavg(load.as_mut_ptr(), 3) };
    if n < 1 {
        return f64::NAN;
    }
    load[0]
}

fn cores() -> usize {
    std::thread::available_parallelism().map_or(1, |n| n.get())
}

fn percentile(sorted: &[u64], p: f64) -> u64 {
    if sorted.is_empty() {
        return 0;
    }
    let at = ((p / 100.0) * (sorted.len() - 1) as f64).round() as usize;
    sorted[at]
}

fn cpu_ns_of_full_memory_copies(copies: usize) -> (u64, Vec<u64>) {
    let live: Vec<u8> = (0..MEMORY as usize).map(|i| (i.wrapping_mul(2_654_435_761) >> 13) as u8).collect();
    let mut each = Vec::with_capacity(copies);
    let started = cpu_ns();
    for _ in 0..copies {
        let t = cpu_ns();
        let copy = std::hint::black_box(&live).to_vec();
        std::hint::black_box(&copy);
        drop(copy);
        each.push(cpu_ns() - t);
    }
    let total = cpu_ns() - started;
    each.sort_unstable();
    (total, each)
}

fn checkpoint_list(ring: &serde_json::Map<String, Value>) -> Vec<Value> {
    ring.get(ITEM)
        .and_then(|r| r["checkpoints"].as_array())
        .cloned()
        .unwrap_or_else(|| panic!("{ID}: the ring lists item {ITEM}'s checkpoints: {ring:?}"))
}

fn assert_ring_holds_a_checkpoint_each_step_whole_every_eighth_and_only_written_pages_between(checkpoints: &[Value]) {
    let steps: Vec<i64> = checkpoints.iter().map(|c| c["step"].as_i64().unwrap_or(-1)).collect();
    assert_eq!(steps, (0..CHECKPOINTS).collect::<Vec<_>>(), "{ID}: the ring holds a checkpoint at each of the {CHECKPOINTS} steps 0..{LAST_CHECKPOINT}");
    for (n, c) in checkpoints.iter().enumerate() {
        let step = c["step"].as_i64().unwrap_or(-1);
        let whole = c["whole"].as_bool();
        if n % 8 == 0 {
            assert_eq!(whole, Some(true), "{ID}: checkpoint {n} (step {step}), the first or an eighth, holds the whole memory: {c}");
            continue;
        }
        assert_eq!(whole, Some(false), "{ID}: checkpoint {n} (step {step}) holds pages, not the whole memory: {c}");
        let pages: Vec<u32> = c["pages"].as_array().into_iter().flatten().filter_map(|p| p.as_u64()).map(|p| p as u32).collect();
        assert_eq!(pages, pages_written_by_step(step - 1), "{ID}: checkpoint {n} (step {step}) holds only the {PAGES_PER_STEP} pages step {} wrote", step - 1);
    }
}

#[test]
fn cow_checkpoints_of_a_16_mib_memory_writing_4_pages_a_step_over_1200_checkpoints_use_at_most_10_percent_of_the_memory_and_their_page_checkpoints_20_percent_of_the_cpu_of_full_copies_and_seek_to_identical_full_state_hashes() {
    let piece = sixteen_mib_piece(Planted::default());
    let full_copies_bytes = CHECKPOINTS * MEMORY as i64;

    let mut off = (0, 0);
    let off_mark = memory_mark();
    let straight = straight_run_without_ring(&piece, &mut || off = growth_since(&off_mark));

    let on_mark = memory_mark();
    let (ring_world, _ring_record) = ring_world_run_through_all_checkpoints(&piece, Planted::default());
    let on = growth_since(&on_mark);

    let ring = ring_world.ring();
    let checkpoints = checkpoint_list(&ring);
    assert_ring_holds_a_checkpoint_each_step_whole_every_eighth_and_only_written_pages_between(&checkpoints);

    let heap_ring = (on.0 - off.0).max(0);
    let resident_ring = (on.1 - off.1).max(0);
    let ring_bytes = heap_ring.max(resident_ring);
    let memory_percent = 100.0 * ring_bytes as f64 / full_copies_bytes as f64;
    eprintln!(
        "{ID}: memory: ring on heap +{} B resident +{} B; ring off heap +{} B resident +{} B; checkpoints hold {ring_bytes} B = {memory_percent:.2}% of {CHECKPOINTS} x 16 MiB = {full_copies_bytes} B (budget 10%); the ring reports {} B",
        on.0, on.1, off.0, off.1, ring[ITEM]["bytes"]
    );

    let mut page_ns: Vec<u64> = checkpoints.iter().filter(|c| c["whole"] == Value::Bool(false)).map(|c| c["ns"].as_u64().unwrap_or_else(|| panic!("{ID}: checkpoint reports its ns: {c}"))).collect();
    let mut whole_ns: Vec<u64> = checkpoints.iter().filter(|c| c["whole"] == Value::Bool(true)).filter_map(|c| c["ns"].as_u64()).collect();
    page_ns.sort_unstable();
    whole_ns.sort_unstable();
    let page_total: u64 = page_ns.iter().sum();
    let (copies_total, copy_ns) = cpu_ns_of_full_memory_copies(page_ns.len());
    let cpu_percent = 100.0 * page_total as f64 / copies_total.max(1) as f64;
    let load = one_minute_load();
    eprintln!(
        "{ID}: cpu: {} checkpoints of pages took {page_total} ns (p50 {} ns, p95 {} ns); {} whole checkpoints p50 {} ns, p95 {} ns; as many 16 MiB to_vec copies took {copies_total} ns (p50 {} ns, p95 {} ns); pages / copies = {cpu_percent:.2}% (budget 20%); 1-minute load {load:.2} on {} cores",
        page_ns.len(), percentile(&page_ns, 50.0), percentile(&page_ns, 95.0),
        whole_ns.len(), percentile(&whole_ns, 50.0), percentile(&whole_ns, 95.0),
        percentile(&copy_ns, 50.0), percentile(&copy_ns, 95.0), cores()
    );

    let problems = seek_and_continuation_mismatches(&ring_world, &straight);
    eprintln!("{ID}: seeks to {SEEKS:?} with {PROBE_STEPS}-step continuation probes against a straight run without a ring: {} mismatches", problems.len());
    assert!(problems.is_empty(), "{ID}: seeks and continuation probes give byte-identical full-state hashes to a straight run: {problems:#?}");

    assert!(memory_percent <= 10.0, "{ID}: CoW checkpoints hold {ring_bytes} B, {memory_percent:.2}% of {CHECKPOINTS} full 16 MiB copies ({full_copies_bytes} B); budget 10%");

    if cpu_percent > 20.0 && load > cores() as f64 {
        panic!("INCONCLUSIVE: {ID}: checkpoints of pages took {cpu_percent:.2}% of the CPU of {} full 16 MiB copies (budget 20%) while the 1-minute load {load:.2} exceeds the {} cores", page_ns.len(), cores());
    }
    assert!(cpu_percent <= 20.0, "{ID}: checkpoints of pages took {page_total} ns, {cpu_percent:.2}% of the {copies_total} ns of {} full 16 MiB copies; budget 20% (1-minute load {load:.2} on {} cores)", page_ns.len(), cores());
}
