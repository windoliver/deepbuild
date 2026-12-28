use std::sync::Arc;

use deep_canvas::schedule::core_ops::{Datum, Edit, Edits};
use deep_canvas::schedule::{Canonical, Reused};

use crate::eval::Validity;
use crate::other_times::Moments;
use crate::program::{Planted, Program, State, TRANSFORM};

impl Program {
    pub fn reset(&self, state: &mut State) {
        state.t = 0;
        state.doc_t = 0;
        state.pass = 0;
        state.slots.copy_from_slice(&self.base);
        state.values.fill(0.0);
        state.iterations.fill(0);
        state.locals.fill(None);
        state.cameras.fill([0.0; 3]);
        state.valid_until = None;
        state.follow.fill(Default::default());
        state.reports.fill((0, f64::NAN));
        state.last.fill(None);
        state.previous.fill(None);
        state.degenerate.fill(false);
    }
}

#[derive(Debug)]
pub(crate) struct Evaluation(
    pub(crate) Arc<Program>,
    pub(crate) State,
    pub(crate) Moments,
);

impl Evaluation {
    pub(crate) fn of(program: &Arc<Program>, t: i64) -> Evaluation {
        let mut state = program.state();
        program.evaluate_local(t, Validity::Full, &mut state);
        Evaluation(program.clone(), state, Moments::default())
    }

    pub(crate) fn again(&mut self, program: &Arc<Program>, t: i64) {
        if Arc::ptr_eq(&self.0, program) {
            program.reset(&mut self.1);
        } else {
            *self = Evaluation(program.clone(), program.state(), Moments::default());
        }
        program.evaluate_local(t, Validity::Full, &mut self.1);
    }

    pub(crate) fn state(&self) -> &State {
        &self.1
    }
}

impl Canonical for Evaluation {
    fn encode(&self, out: &mut Vec<u8>) {
        let s = &self.1;
        (&s.t, &s.doc_t, &s.pass).encode(out);
        (&s.slots, &s.values, &s.valid_until).encode(out);
    }
}

#[derive(Default)]
pub(crate) struct Clocked {
    pub(crate) next: Reused<Option<i64>>,
}

#[derive(Default)]
pub(crate) struct Channeled {
    pub(crate) at: Reused<Edits>,
    pub(crate) fields: Reused<Edits>,
    latest: Option<i64>,
}

impl Channeled {
    pub(crate) fn rows_at(&mut self, planted: Planted, t: i64) -> i64 {
        self.latest = self.latest.max(Some(t));
        match planted {
            Planted::ChartKeepsRowsOnSeek => self.latest.unwrap_or(t),
            _ => t,
        }
    }
}

const AT: [(&str, usize); 3] = [("pos", 0), ("rot", 3), ("scale", 6)];

pub(crate) fn at_edits(transform: &[f64; TRANSFORM]) -> Edits {
    let set = |(name, from): (&str, usize)| Edit {
        add: false,
        path: vec![name.to_string()],
        value: Datum::Nums(transform[from..from + 3].to_vec()),
    };
    Edits(AT.map(set).to_vec())
}

pub(crate) fn at_into(old: &mut Edits, transform: &[f64; TRANSFORM]) {
    let fits = old.0.len() == AT.len()
        && old.0.iter().zip(AT).all(|(e, (name, _))| {
            !e.add
                && e.path.len() == 1
                && e.path[0] == name
                && matches!(&e.value, Datum::Nums(xs) if xs.len() == 3)
        });
    if !fits {
        *old = at_edits(transform);
        return;
    }
    for (e, (_, from)) in old.0.iter_mut().zip(AT) {
        if let Datum::Nums(xs) = &mut e.value {
            xs.copy_from_slice(&transform[from..from + 3]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const SECOND: i64 = 705_600_000;

    fn program() -> Arc<Program> {
        let doc = json!({
            "format": 1, "id": "d", "profile": "film", "size": [100, 100], "layers": {"main": {"writer": "a", "order": "a0"}},
            "transport": {"span": "10s", "frame_rate": [60, 1]},
            "items": {"a": {"id": "a", "kind": "rect@1", "layer": "main", "order": "a1", "params": {"box": [0, 0, 4, 4]}, "at": {"pos": [0, 0, 0]}}},
            "channels": {"slide": {"target": "items/a/at/pos/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "10s", "value": 100, "interp": "linear"}}}}
        });
        Arc::new(Program::compile(doc.as_object().unwrap()).unwrap())
    }

    fn fresh(program: &Program, t: i64) -> State {
        let mut state = program.state();
        program.evaluate_local(t, Validity::Full, &mut state);
        state
    }

    #[test]
    fn a_state_evaluated_again_at_another_time_equals_a_fresh_one() {
        let program = program();
        let mut kept = Evaluation::of(&program, 7 * SECOND);
        assert_eq!(*kept.state(), fresh(&program, 7 * SECOND));
        kept.again(&program, 2 * SECOND);
        assert_eq!(*kept.state(), fresh(&program, 2 * SECOND));
        assert_ne!(*kept.state(), fresh(&program, 7 * SECOND));
    }

    #[test]
    fn a_reset_state_is_the_state_a_program_starts_from() {
        let program = program();
        let mut state = fresh(&program, 5 * SECOND);
        assert_ne!(state, program.state());
        program.reset(&mut state);
        assert_eq!(state, program.state());
    }

    #[test]
    fn the_transform_edits_rewritten_in_place_equal_new_ones() {
        let one = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0];
        let two = [9.0, 8.0, 7.0, 6.0, 5.0, 4.0, 3.0, 2.0, 1.0];
        let mut edits = at_edits(&one);
        at_into(&mut edits, &two);
        assert_eq!(edits, at_edits(&two));
        let mut other = Edits::default();
        at_into(&mut other, &two);
        assert_eq!(other, at_edits(&two));
    }
}
