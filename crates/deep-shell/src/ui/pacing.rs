// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::time::{Duration, Instant};

const WINDOW: Duration = Duration::from_millis(100);
const INPUTS_PER_SECOND: u128 = 60;
const SUSTAIN: Duration = Duration::from_secs(1);

pub(crate) const INACTIVE_FRAME_INTERVAL: Duration = Duration::from_micros(33_333);

#[derive(Default)]
pub(crate) struct InputRate {
    times: Vec<Instant>,
    sustain_until: Option<Instant>,
}

impl InputRate {
    pub(crate) fn record(&mut self, now: Instant) {
        self.times.push(now);
        self.times.retain(|&t| now.duration_since(t) <= WINDOW);
        if self.times.len() as u128 >= INPUTS_PER_SECOND * WINDOW.as_millis() / 1000 {
            self.sustain_until = Some(now + SUSTAIN);
        }
    }

    pub(crate) fn is_high(&self, now: Instant) -> bool {
        self.sustain_until.is_some_and(|until| now < until)
    }
}

pub(crate) fn frame_interval(
    display: Duration,
    active: bool,
    high_rate_input: bool,
    inactive: Option<Duration>,
) -> Duration {
    match inactive {
        Some(inactive) if !active && !high_rate_input => display.max(inactive),
        _ => display,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_inactive_window_without_sustained_input_draws_at_most_every_inactive_interval() {
        let display = Duration::from_micros(16_667);
        assert_eq!(
            frame_interval(display, false, false, Some(INACTIVE_FRAME_INTERVAL)),
            INACTIVE_FRAME_INTERVAL
        );
        assert_eq!(
            frame_interval(display, true, false, Some(INACTIVE_FRAME_INTERVAL)),
            display
        );
        assert_eq!(
            frame_interval(display, false, true, Some(INACTIVE_FRAME_INTERVAL)),
            display
        );
        assert_eq!(frame_interval(display, false, false, None), display);
    }

    #[test]
    fn six_inputs_in_100_ms_count_as_high_rate_for_a_second() {
        let start = Instant::now();
        let mut rate = InputRate::default();
        for k in 0..5 {
            rate.record(start + Duration::from_millis(k * 10));
        }
        assert!(!rate.is_high(start + Duration::from_millis(50)));
        rate.record(start + Duration::from_millis(50));
        assert!(rate.is_high(start + Duration::from_millis(60)));
        assert!(rate.is_high(start + Duration::from_millis(1_040)));
        assert!(!rate.is_high(start + Duration::from_millis(1_060)));
    }
}
