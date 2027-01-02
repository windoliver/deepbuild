use std::time::Duration;

use super::{Clock, Session, FLICKS};

const SECOND: i64 = FLICKS as i64;

fn seconds(flicks: i64) -> f64 {
    flicks as f64 / SECOND as f64
}

fn run_for(clock: &Clock, session: &Session, ms: u64) -> f64 {
    let from = clock.now(session);
    std::thread::sleep(Duration::from_millis(ms));
    seconds(clock.now(session) - from)
}

#[test]
fn a_page_s_clock_runs_in_real_time_at_the_session_s_rate() {
    let mut clock = Clock::default();
    let playing = Session::default();
    let ran = run_for(&clock, &playing, 300);
    assert!(
        (0.29..0.8).contains(&ran),
        "300 ms apart read {ran} s apart"
    );
    let fast = Session {
        rate: Some(2.0),
        ..Default::default()
    };
    clock.steer(&playing, &fast);
    let ran = run_for(&clock, &fast, 300);
    assert!(
        (0.58..1.6).contains(&ran),
        "at twice the rate, 300 ms read {ran} s"
    );
}

#[test]
fn a_page_s_clock_holds_at_the_playhead_and_runs_on_from_it() {
    let mut clock = Clock::default();
    let playing = Session::default();
    let held = Session {
        playhead: Some(5 * SECOND),
        ..Default::default()
    };
    clock.steer(&playing, &held);
    assert_eq!(
        run_for(&clock, &held, 200),
        0.0,
        "a playhead holds the clock"
    );
    assert_eq!(clock.now(&held), 5 * SECOND);
    clock.steer(&held, &playing);
    let on = seconds(clock.now(&playing)) - 5.0;
    assert!(
        (0.0..0.5).contains(&on),
        "let go, it runs on from the playhead: {on} s past it"
    );
}

#[test]
fn a_page_s_clock_moves_up_to_a_later_entry_and_never_back() {
    let mut clock = Clock::default();
    let playing = Session::default();
    clock.take(7 * SECOND, &playing);
    let up = seconds(clock.now(&playing));
    assert!(
        (7.0..7.5).contains(&up),
        "a later entry moves the clock up to it: {up} s"
    );
    std::thread::sleep(Duration::from_millis(100));
    let before = clock.now(&playing);
    clock.take(SECOND, &playing);
    assert!(
        clock.now(&playing) >= before,
        "an earlier entry never moves it back"
    );
}
