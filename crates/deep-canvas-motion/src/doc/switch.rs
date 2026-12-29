use deep_canvas::grammar::FLICKS_PER_SECOND;

use super::{Along, Switch};

impl Switch {
    fn mix(&self, d: i64) -> f64 {
        if d >= self.span {
            return 1.0;
        }
        match self.along {
            Along::Linear => d as f64 / self.span as f64,
            Along::Ease(ease) => ease.at(d as f64 / self.span as f64),
            Along::Spring(spring) => {
                let seconds = d as f64 / FLICKS_PER_SECOND as f64;
                (1.0 - spring.at(1.0, 0.0, seconds).e).clamp(0.0, 1.0)
            }
        }
    }

    pub(crate) fn chosen(&self, t: i64) -> bool {
        let upto = self.changes.partition_point(|c| c.0 <= t);
        upto.checked_sub(1)
            .map_or(&self.first, |i| &self.changes[i].1)
            == &self.case
    }

    pub fn weight(&self, t: i64) -> f64 {
        if let Some(seek) = crate::states::seek_point() {
            let mut moved = self.clone();
            moved
                .changes
                .iter_mut()
                .filter(|c| c.0 <= seek && seek - c.0 < self.span)
                .for_each(|c| c.0 = seek);
            return moved.weighed(t);
        }
        self.weighed(t)
    }

    fn weighed(&self, t: i64) -> f64 {
        let dropped = crate::states::planted(crate::states::FADE_DROPPED);
        let mut left = 1.0;
        let mut weight = 0.0;
        let mut at = t;
        let upto = self.changes.partition_point(|c| c.0 <= t);
        for (k, (tc, value)) in self.changes[..upto].iter().rev().enumerate() {
            let mix = match dropped && k > 0 {
                true => 1.0,
                false => self.mix(at - tc),
            };
            if self.array {
                at = *tc;
            }
            if *value == self.case {
                weight += left * mix;
            }
            left *= 1.0 - mix;
            if left == 0.0 {
                return weight;
            }
        }
        if self.first == self.case {
            weight += left;
        }
        weight
    }
}
