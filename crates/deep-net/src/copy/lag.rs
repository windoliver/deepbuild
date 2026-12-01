use std::collections::VecDeque;

use serde_json::{json, Value};

use super::{Copy, Stepper};
use crate::kind::FLICKS;

pub(super) struct Lags {
    arrived: Vec<VecDeque<(i64, i64)>>,
}

impl Lags {
    pub(super) fn new(players: u8) -> Lags {
        Lags {
            arrived: vec![VecDeque::new(); players as usize],
        }
    }

    pub(super) fn heard(&mut self, player: usize, step: i64, now: i64) {
        let heard = &mut self.arrived[player];
        while heard.front().is_some_and(|(_, at)| *at <= now - FLICKS) {
            heard.pop_front();
        }
        heard.push_back((step, now));
    }

    fn median(&self, player: usize, now: i64, delay: i64, ran_at: &[i64]) -> Option<i64> {
        let ran = |step: i64| ran_at.get(usize::try_from(step - delay).ok()?).copied();
        let mut lags: Vec<i64> = (self.arrived[player].iter())
            .filter(|(_, at)| *at > now - FLICKS)
            .filter_map(|(step, at)| Some(at - ran(*step)?))
            .collect();
        lags.sort_unstable();
        let mid = lags.len() / 2;
        let median = match lags.len() % 2 {
            _ if lags.is_empty() => return None,
            1 => lags[mid],
            _ => (lags[mid - 1] + lags[mid]) / 2,
        };
        Some(median.max(0))
    }
}

fn ms(flicks: i64) -> f64 {
    (flicks as f64 * 10_000.0 / FLICKS as f64).round() / 10.0
}

impl<S: Stepper> Copy<S> {
    pub fn lags_ms(&self, now: i64) -> Vec<(u8, f64)> {
        (0..self.players)
            .filter(|p| *p + 1 != self.me)
            .filter_map(|p| {
                let lag = self
                    .lags
                    .median(p as usize, now, self.cfg.delay, &self.ran_at)?;
                Some((p + 1, ms(lag)))
            })
            .collect()
    }

    pub fn last_lags_ms(&self) -> Vec<(u8, f64)> {
        self.lags_ms(self.now)
    }

    pub fn overlay(&self, now: i64) -> Value {
        let rows = self.lags_ms(now).into_iter();
        json!(rows
            .map(|(player, lag)| json!({"player": player, "lag": lag}))
            .collect::<Vec<_>>())
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::tests::{cfg, Word};
    use super::super::Planted;
    use super::*;
    use crate::card::Card;

    fn pair() -> [Copy<Word>; 2] {
        [1, 2].map(|me| {
            let (card, word) = (Card::default(), Word::default());
            Copy::new(cfg(2, 1), card, me, 2, [7; 16], word, Planted::None, 0)
        })
    }

    #[test]
    fn a_peers_lag_is_the_median_over_the_last_second_of_how_late_its_messages_came() {
        let [mut a, mut b] = pair();
        let step = a.cfg.step();
        let late = FLICKS * 3 / 100;
        for k in 0..60 {
            let now = k * step;
            let (from_a, from_b) = (a.tick(now), b.tick(now));
            if let Some(f) = from_b {
                a.receive(&f, now);
            }
            if let Some(f) = from_a {
                b.receive(&f, now + if k < 5 { 0 } else { late });
            }
        }
        let now = 60 * step;
        assert_eq!(b.lags_ms(now), vec![(1, 30.0)]);
        assert_eq!(a.lags_ms(now), vec![(2, 0.0)]);
        assert_eq!(b.last_lags_ms(), vec![(1, 30.0)]);
        assert_eq!(b.overlay(now), json!([{"player": 1, "lag": 30.0}]));
        assert_eq!(b.report()["overlay"], json!([{"player": 1, "lag": 30.0}]));
        assert_eq!(b.lags_ms(now + 2 * FLICKS), Vec::new());
        assert!(!b.record().to_string().contains("lag"));
    }

    #[test]
    fn a_message_that_came_before_its_step_ran_is_0_ms_late() {
        let mut lags = Lags::new(2);
        let step = FLICKS / 20;
        let behind = FLICKS / 100;
        let ran_at: Vec<i64> = (0..10).map(|k| k * step + behind).collect();
        for k in 2..10 {
            lags.heard(1, k, (k - 2) * step);
        }
        assert_eq!(lags.median(1, 10 * step, 2, &ran_at), Some(0));
    }

    #[test]
    fn only_the_planted_copy_puts_its_lag_readings_into_its_messages() {
        for (planted, sends) in [(Planted::None, false), (Planted::SendsLag, true)] {
            let (card, word) = (Card::default(), Word::default());
            let mut a = Copy::new(cfg(2, 1), card, 1, 2, [7; 16], word, planted, 0);
            let frame = a.tick(0).unwrap();
            let messages = crate::message::read_frame(&frame);
            assert!(!messages.is_empty());
            assert_eq!(messages.iter().any(|m| m.get("lag").is_some()), sends);
        }
    }
}
