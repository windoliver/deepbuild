// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::time::Duration;

#[derive(Default)]
pub struct FrameCap {
    ticks_since_passed: Option<u32>,
}

impl FrameCap {
    pub fn holds(
        &mut self,
        cap: Option<Duration>,
        refresh: Option<Duration>,
        urgent: bool,
    ) -> bool {
        let ticks = self
            .ticks_since_passed
            .map_or(u32::MAX, |ticks| ticks.saturating_add(1));
        let every = cap
            .zip(refresh)
            .map_or(1, |(cap, refresh)| hertz(refresh).div_ceil(hertz(cap)));
        let held = !urgent && ticks < every;
        self.ticks_since_passed = Some(if held { ticks } else { 0 });
        held
    }
}

fn hertz(interval: Duration) -> u32 {
    ((1.0 / interval.as_secs_f64()).round() as u32).max(1)
}
