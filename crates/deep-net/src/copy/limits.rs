use std::collections::VecDeque;

use deep_relay::wire::{self, Limits};

use super::{seen_by, Copy, Planted, Scoped, Stepper};
use crate::kind::FLICKS;
use crate::message::Message;

pub(super) struct Kept {
    pub(super) limits: Limits,
    sent_at: VecDeque<i64>,
    pub(super) cut: bool,
}

impl Kept {
    pub(super) fn new() -> Kept {
        Kept {
            limits: wire::SHIPPED,
            sent_at: VecDeque::new(),
            cut: false,
        }
    }

    pub(super) fn holds(&self, frame_bytes: usize) -> bool {
        frame_bytes as u64 <= self.limits.frame_bytes
    }

    pub(super) fn frames_left(&mut self, now: i64) -> usize {
        while self.sent_at.front().is_some_and(|t| *t <= now - FLICKS) {
            self.sent_at.pop_front();
        }
        (self.limits.frames_per_s as usize).saturating_sub(self.sent_at.len())
    }

    pub(super) fn sent(&mut self, now: i64) {
        self.sent_at.push_back(now);
    }
}

pub(crate) fn alone(message_bytes: usize) -> usize {
    wire::HEADER + 2 + message_bytes
}

impl<S: Stepper> Copy<S> {
    pub fn keep_to(&mut self, limits: Limits) {
        self.kept.limits = limits;
    }

    pub fn ended(&self) -> Option<crate::prompt::State> {
        let (end, detail) = self.end.as_ref()?;
        Some(crate::prompt::ended(end.name(), detail, self.me))
    }

    pub(super) fn moved_to_next(&self, made: &mut Vec<Scoped>, m: &mut Message) -> Vec<Scoped> {
        let mut later = Vec::new();
        if self.planted == Planted::SendsEntriesTogether {
            return later;
        }
        while made.len() > 1 && !self.kept.holds(alone(m.encode().len())) {
            later.extend(made.pop());
            m.entries = seen_by(made, self.me);
        }
        later.reverse();
        later
    }

    pub(super) fn paced(&mut self, frames: &mut Vec<Vec<u8>>) -> Vec<Vec<u8>> {
        let now = self.now;
        let go = self.kept.frames_left(now).min(frames.len());
        (0..go).for_each(|_| self.kept.sent(now));
        frames.drain(..go).collect()
    }
}

#[cfg(test)]
mod tests {
    use deep_relay::wire::Frame;
    use serde_json::{json, Value};

    use super::super::tests::cfg;
    use super::*;
    use crate::card::Card;
    use crate::copy::Defect;

    struct Quiet;

    impl Stepper for Quiet {
        fn enter(&mut self, _: &Value) -> Result<(), Value> {
            Ok(())
        }
        fn run(&mut self, _: i64, _: i64) -> Result<(), Value> {
            Ok(())
        }
        fn hash(&mut self) -> u64 {
            0
        }
        fn step_hash(&mut self) -> u64 {
            0
        }
        fn fields(&mut self) -> Vec<(String, String, u64)> {
            Vec::new()
        }
        fn again(&self) -> Result<Self, Value> {
            Ok(Quiet)
        }
        fn plant(&mut self, _: &Defect) -> Result<(), Value> {
            Ok(())
        }
        fn back(&mut self, _: i64, _: i64) -> Result<(), Value> {
            Ok(())
        }
    }

    fn copies(window: i64, limits: Limits, planted: Planted) -> [Copy<Quiet>; 2] {
        let mut cfg = cfg(2, 1);
        cfg.window = window;
        cfg.controls = json!({"first": {"kind": "text"}, "second": {"kind": "text"}});
        [1, 2].map(|me| {
            let planted = if me == 1 { planted } else { Planted::None };
            let mut copy = Copy::new(
                cfg.clone(),
                Card::default(),
                me,
                2,
                [7; 16],
                Quiet,
                planted,
                0,
            );
            copy.keep_to(limits);
            copy
        })
    }

    fn small() -> Limits {
        Limits {
            frames_per_s: 240,
            frame_bytes: 4096,
        }
    }

    fn played(a: &mut Copy<Quiet>, b: &mut Copy<Quiet>, steps: i64) -> Vec<Frame> {
        let step = a.cfg.step();
        let mut sent = Vec::new();
        for k in 0..steps {
            let (fa, fb) = (a.tick(k * step), b.tick(k * step));
            if let Some(f) = fa {
                b.receive(&f, k * step);
                sent.push(Frame::decode(&f).unwrap());
            }
            if let Some(f) = fb {
                a.receive(&f, k * step);
            }
        }
        sent
    }

    fn landed(copy: &Copy<Quiet>, control: &str) -> Vec<i64> {
        let track = copy.record()["track"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let on = track.iter().filter(|e| e["control"] == control);
        on.map(|e| e["t"].as_i64().unwrap() / copy.cfg.step())
            .collect()
    }

    fn both_notes(copy: &mut Copy<Quiet>) {
        let note = |salt: &str| json!(salt.repeat(3000));
        copy.script([
            (3, "first".to_string(), note("a"), None),
            (3, "second".to_string(), note("b"), None),
        ]);
    }

    #[test]
    fn an_entry_that_would_make_its_message_pass_frame_bytes_takes_the_next_steps_message() {
        let [mut a, mut b] = copies(0, wire::SHIPPED, Planted::None);
        both_notes(&mut a);
        played(&mut a, &mut b, 12);
        for copy in [&a, &b] {
            assert_eq!(
                (landed(copy, "first"), landed(copy, "second")),
                (vec![5], vec![5])
            );
        }
        let [mut a, mut b] = copies(0, small(), Planted::None);
        both_notes(&mut a);
        let frames = played(&mut a, &mut b, 12);
        for copy in [&a, &b] {
            assert_eq!(
                (landed(copy, "first"), landed(copy, "second")),
                (vec![5], vec![6])
            );
        }
        let largest = frames.iter().map(|f| f.encode().len()).max().unwrap();
        assert!((3000..=4096).contains(&largest), "{largest}");
    }

    #[test]
    fn the_planted_copy_sends_both_entries_in_one_message_past_frame_bytes() {
        let [mut a, mut b] = copies(0, small(), Planted::SendsEntriesTogether);
        both_notes(&mut a);
        let frames = played(&mut a, &mut b, 12);
        let over: Vec<&Frame> = frames.iter().filter(|f| f.encode().len() > 4096).collect();
        assert!(!over.is_empty());
        let carries = |f: &Frame| (f.first as usize..f.first as usize + f.steps.len()).contains(&5);
        assert!(over.iter().all(|f| carries(f) && f.encode().len() > 6000));
    }

    #[test]
    fn a_frame_cut_at_frame_bytes_holds_the_oldest_messages_and_the_next_frame_the_rest() {
        let [mut a, _] = copies(8, small(), Planted::None);
        let note = |k: i64| (k, "first".to_string(), json!("n".repeat(900)), None);
        a.script((0..40).map(note));
        let step = a.cfg.step();
        let frames: Vec<Frame> = (0..40)
            .filter_map(|k| a.tick(k * step))
            .map(|f| Frame::decode(&f).unwrap())
            .collect();
        let spans: Vec<(u32, usize)> = frames.iter().map(|f| (f.first, f.steps.len())).collect();
        assert!(frames.iter().all(|f| f.encode().len() <= 4096), "{spans:?}");
        let mut carried = 0;
        let mut wrapped = false;
        for (at, (first, count)) in spans.iter().enumerate() {
            assert!(*first <= carried, "frame {at} leaves a gap: {spans:?}");
            let cut_before = at > 0 && spans[at - 1].0 + (spans[at - 1].1 as u32) < carried;
            wrapped |= *first == 0 && carried > *count as u32 && !cut_before;
            carried = carried.max(first + *count as u32);
        }
        assert!(carried >= 10, "{spans:?}");
        assert!(
            wrapped,
            "once the newest went out, the oldest repeat: {spans:?}"
        );
        let resumed = spans
            .windows(2)
            .filter(|w| w[1].0 == w[0].0 + w[0].1 as u32 && w[1].0 > 0);
        assert!(
            resumed.count() >= 2,
            "a cut frame's rest goes next: {spans:?}"
        );
    }

    #[test]
    fn a_copy_sends_at_most_frames_per_s_in_any_second_and_still_every_message() {
        let slow = Limits {
            frames_per_s: 5,
            frame_bytes: 65_536,
        };
        let [mut a, mut b] = copies(8, slow, Planted::None);
        let step = a.cfg.step();
        let mut sent_at = Vec::new();
        let mut carried = 0;
        for k in 0..80 {
            let now = k * step;
            if let Some(f) = a.tick(now) {
                sent_at.push(now);
                let frame = Frame::decode(&f).unwrap();
                assert!(frame.first <= carried, "a gap before step {}", frame.first);
                carried = carried.max(frame.first + frame.steps.len() as u32);
                b.receive(&f, now);
            }
            if let Some(f) = b.tick(now) {
                a.receive(&f, now);
            }
        }
        assert!(sent_at.len() >= 15, "{sent_at:?}");
        for (at, now) in sent_at.iter().enumerate() {
            let within = sent_at[..=at].iter().filter(|t| **t > now - FLICKS).count();
            assert!(within <= 5, "{within} frames in the second up to {now}");
        }
        let ran = a.ran();
        assert!(ran >= 40 && b.ran() >= 40, "{ran} {}", b.ran());
        for k in 80..100 {
            let frame = a.tick(k * step).map(|f| Frame::decode(&f).unwrap());
            let end = frame.map_or(0, |f| f.first + f.steps.len() as u32);
            carried = carried.max(end);
        }
        assert!(i64::from(carried) >= ran, "{carried} of {ran}");
    }
}
