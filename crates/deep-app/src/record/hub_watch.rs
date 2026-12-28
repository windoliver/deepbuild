use super::{RETRY, SHOW_AFTER, SHOW_FOR, SLOWLY, SLOW_AFTER};

#[derive(Debug, Default)]
pub struct HubWatch {
    down: Option<(u64, u64)>,
    shown: Option<(u64, u64)>,
}

impl HubWatch {
    pub fn tick(&mut self, now: u64, read: impl FnOnce() -> bool) {
        if self.down.is_some_and(|(_, next)| now < next) {
            return;
        }
        let answered = read();
        let first_miss = crate::plain::planted("down-at-first-miss");
        self.down = (!answered).then(|| {
            let since = self.down.map_or(now, |(since, _)| since);
            let wait = match now - since {
                gone if gone < SHOW_AFTER => 0,
                gone if gone < SLOW_AFTER => RETRY,
                _ => SLOWLY,
            };
            (since, now + wait)
        });
        match self.down {
            Some((since, _))
                if (first_miss || now - since >= SHOW_AFTER) && self.shown.is_none() =>
            {
                self.shown = Some((now, since));
            }
            None if self.shown.is_some_and(|(at, _)| now >= at + SHOW_FOR) => self.shown = None,
            _ => {}
        }
    }

    pub fn down(&self) -> bool {
        self.shown.is_some()
    }

    pub fn since(&self) -> Option<u64> {
        self.shown.map(|(_, since)| since)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn watched(gone: std::ops::Range<u64>, until: u64) -> Vec<(u64, bool)> {
        let mut watch = HubWatch::default();
        (0..=until)
            .step_by(250)
            .map(|now| {
                watch.tick(now, || !gone.contains(&now));
                (now, watch.down())
            })
            .collect()
    }

    #[test]
    fn a_hub_down_for_200_ms_never_reads_as_not_answering() {
        assert!(watched(1_000..1_200, 5_000).iter().all(|(_, down)| !down));
    }

    #[test]
    fn a_hub_down_for_a_second_says_so_within_2_s_and_for_at_least_400_ms() {
        let said = watched(1_000..2_000, 6_000);
        let first = said.iter().find(|(_, down)| *down).map(|(t, _)| *t);
        assert!(
            first.is_some_and(|t| (1_400..3_000).contains(&t)),
            "{said:?}"
        );
        let shown: Vec<u64> = said.iter().filter(|(_, d)| *d).map(|(t, _)| *t).collect();
        assert!(shown.last().unwrap() - shown[0] >= SHOW_FOR, "{said:?}");
        assert!(!said.last().unwrap().1, "it clears once the hub answers");
    }

    #[test]
    fn the_first_missed_reply_says_nothing() {
        let mut watch = HubWatch::default();
        watch.tick(0, || false);
        assert!(!watch.down());
        watch.tick(250, || false);
        assert!(!watch.down());
        watch.tick(500, || false);
        assert_eq!((watch.down(), watch.since()), (true, Some(0)));
    }
}
