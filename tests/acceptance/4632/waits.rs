#[path = "wait_count.rs"]
mod wait_count;

use wait_count::{
    read_frame_on, two_waits_problems, waits_on_nothing, waits_once,
    waits_through_poll_and_poll_until, RENDER_THREAD, UI_THREAD,
};

#[test]
fn ac3_a_frame_that_waits_on_the_device_twice_reads_2_waits() {
    let made = read_frame_on(RENDER_THREAD, waits_through_poll_and_poll_until);
    assert_eq!(two_waits_problems(&made), Vec::<String>::new());
    assert_eq!(made.ui_waits, 0, "neither wait was made on the UI thread");
}

#[test]
fn ac3_a_frame_that_waits_on_nothing_reads_0_waits() {
    let made = read_frame_on(RENDER_THREAD, waits_on_nothing);
    assert_eq!(made.waits, 0, "a frame that only submits waits on nothing");
    assert_eq!(made.ui_waits, 0, "and on nothing on the UI thread");
}

#[test]
fn ac3_a_wait_made_on_the_ui_thread_is_counted_apart() {
    let ui = read_frame_on(UI_THREAD, waits_once);
    assert_eq!(ui.ui_waits, 1, "one wait on the thread named {UI_THREAD:?} reads 1 UI-thread wait");
    let off = read_frame_on(RENDER_THREAD, waits_through_poll_and_poll_until);
    assert_eq!(off.ui_waits, 0, "two waits off the UI thread read 0 UI-thread waits");
}
