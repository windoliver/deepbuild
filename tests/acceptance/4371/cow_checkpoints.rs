mod cow_common;

use cow_common::*;
use deep_logic::budget::cpu_ns;
use deep_logic::Planted;

#[global_allocator]
static HEAP: LiveHeap = LiveHeap;

fn load_one_minute() -> f64 {
    std::process::Command::new("sysctl")
        .args(["-n", "vm.loadavg"])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .or_else(|| std::fs::read_to_string("/proc/loadavg").ok())
        .and_then(|t| t.split_whitespace().find_map(|w| w.parse::<f64>().ok()))
        .unwrap_or(f64::INFINITY)
}

fn full_memory_copies_cpu_ns() -> u64 {
    let memory = vec![7u8; MEMORY_BYTES as usize];
    let started = cpu_ns();
    let mut kept = 0u64;
    for k in 0..CHECKPOINTS {
        let copy = memory.to_vec();
        kept = kept.wrapping_add(u64::from(copy[(k as usize * 4099) % copy.len()]));
        drop(std::hint::black_box(copy));
    }
    std::hint::black_box(kept);
    cpu_ns() - started
}

#[test]
fn ac4_cow_checkpoints_of_a_16_mib_piece_over_1200_checkpoints_use_a_tenth_of_full_copies_memory_and_a_fifth_of_their_cpu() {
    suite_disk_cache_dir();
    let piece = piece_of_16_mib_writing_4_pages_a_step();
    let straight = straight_hashes(&piece, &probe_targets());

    let (heap_before_bare, resident_before_bare) = (live_heap_bytes(), resident_bytes());
    let mut bare_rec = quiet_record();
    let mut bare = world_of(&piece, false, Planted::default(), &mut bare_rec);
    let bare_started = cpu_ns();
    bare.run(CHECKPOINTS, &mut bare_rec, &mut |_, _| {});
    let bare_cpu = cpu_ns() - bare_started;
    let (bare_heap, bare_resident) = (live_heap_bytes() - heap_before_bare, resident_bytes() - resident_before_bare);
    drop((bare, bare_rec));

    let (heap_before, resident_before) = (live_heap_bytes(), resident_bytes());
    let mut rec = quiet_record();
    let mut world = world_of(&piece, true, Planted::default(), &mut rec);
    let started = cpu_ns();
    world.run(CHECKPOINTS, &mut rec, &mut |_, _| {});
    let stored_cpu = cpu_ns() - started;
    let (stored_heap, stored_resident) = (live_heap_bytes() - heap_before, resident_bytes() - resident_before);

    let held = world.checkpoint_steps();
    assert!(
        held.len() as i64 >= CHECKPOINTS && (0..CHECKPOINTS).all(|k| held.contains(&k)),
        "{ID}: the ring holds a checkpoint at each of steps 0 to {}: it holds {}",
        CHECKPOINTS - 1,
        held.len()
    );

    let full_memory = CHECKPOINTS as u64 * MEMORY_BYTES;
    let heap = (stored_heap - bare_heap).max(0) as u64;
    let resident = (stored_resident - bare_resident).max(0) as u64;
    let cow_memory = heap.max(resident);
    eprintln!(
        "{ID}: {CHECKPOINTS} checkpoints hold {cow_memory} bytes, the larger of {heap} bytes of heap and {resident} bytes of resident growth ({:.2}% of {full_memory}, {CHECKPOINTS} full copies of {MEMORY_BYTES} bytes)",
        100.0 * cow_memory as f64 / full_memory as f64
    );
    assert!(
        cow_memory * 10 <= full_memory,
        "{ID}: {CHECKPOINTS} checkpoints of a 16 MiB memory writing 4 pages a step hold {cow_memory} bytes, {:.2}% of the {full_memory} bytes {CHECKPOINTS} full-memory copies hold, past 10%",
        100.0 * cow_memory as f64 / full_memory as f64
    );

    let problems = seek_and_continuation_problems(&mut world, &straight);
    assert!(problems.is_empty(), "{ID}: each seek and its continuation probe hold the straight run's full-state hashes: {problems:?}");

    let checkpoint_cpu = stored_cpu.saturating_sub(bare_cpu);
    let full_cpu = full_memory_copies_cpu_ns();
    let (load, cores) = (load_one_minute(), std::thread::available_parallelism().map_or(1, |n| n.get()) as f64);
    let reading = format!(
        "{CHECKPOINTS} checkpoints took {checkpoint_cpu} ns of CPU ({stored_cpu} ns with the ring, {bare_cpu} ns without), {:.2}% of the {full_cpu} ns {CHECKPOINTS} full-memory copies took; budget 20% (one-minute load {load:.2} on {cores} cores)",
        100.0 * checkpoint_cpu as f64 / full_cpu as f64
    );
    eprintln!("{ID}: {reading}");
    if checkpoint_cpu * 5 > full_cpu {
        if load > cores {
            panic!("INCONCLUSIVE: {ID}: {reading}");
        }
        panic!("{ID}: {reading}");
    }
}
