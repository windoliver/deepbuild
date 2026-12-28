use std::time::{Duration, Instant};

use super::{Hold, Hub};

impl Hub<'_> {
    fn unsettled(&self, admitted: Instant, now: Instant) -> Option<Hold> {
        let fault = self.scenario.fault?;
        (now < admitted + Duration::from_millis(fault.ms)).then_some(fault.holds)
    }

    pub(super) fn settle(&self) -> Result<(), ()> {
        let admitted = Instant::now();
        let deadline = admitted + Duration::from_secs(2);
        loop {
            let now = Instant::now();
            if self.unsettled(admitted, now).is_none() {
                return Ok(());
            }
            if now >= deadline {
                return Err(());
            }
            std::thread::sleep(Duration::from_millis(1).min(deadline - now));
        }
    }
}
