#[allow(dead_code)]
#[path = "wait_count.rs"]
mod wait_count;

use wait_count::{read_frame_on, two_waits_problems, waits_through_poll_and_poll_until, RENDER_THREAD};

#[test]
fn ac3_a_planted_count_kept_in_poll_alone_misses_the_poll_until_wait_and_fails() {
    deep_gpu::wait::plant_counts_in_poll_alone();
    let made = read_frame_on(RENDER_THREAD, waits_through_poll_and_poll_until);
    assert_eq!(made.waits, 1, "the planted count sees the wait::poll wait alone");
    let problems = two_waits_problems(&made).join("\n");
    assert!(problems.contains("reads 1 waits"), "the check fails, naming the count: {problems:?}");
}
