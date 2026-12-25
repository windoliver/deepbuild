//! #1183: a driver var that reads a logic item's output, `<logic ID>.<name>` (Logic `logic@1`:
//! "its own arrays, read as `<logic ID>.<name>`"), from the bake its host wrote into the
//! document's `arrays`, as the core's column view maps it at t (`deep_canvas::columns::map`): a
//! scalar f64 output, held from each step that changed it, or with `interpolate: linear` blended
//! through its step from the value before it, a step late. Folded once at compile, so a frame
//! reads it without allocating.

use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::interval::Iv;
use serde_json::Value;

/// A baked scalar output: the step length in flicks, whether it blends, and each step that wrote
/// it with the value written, in step order.
#[derive(Clone, Debug, PartialEq)]
pub struct Read {
    form: String,
    row: usize,
    every: i64,
    linear: bool,
    steps: Vec<(i64, f64)>,
}

impl Read {
    /// The bake's `column`, or `None` where it isn't one scalar f64.
    pub fn of(column: &Value) -> Option<Read> {
        if column.get("type")? != "f64" || column.get("count")?.as_u64() != Some(1) {
            return None;
        }
        Read::row(column, 0)
    }

    /// #1164: the driver var `var` from the document's baked `arrays`: `<logic>.<name>` reads a
    /// scalar f64 output as [`Read::of`] does, and `<logic>.<name>[i]` one element of an i32 or
    /// f64 output, held from each step that wrote it; `None` where neither is baked.
    pub fn of_var(arrays: &Value, var: &str) -> Option<Read> {
        let Some((name, index)) = var.strip_suffix(']').and_then(|v| v.split_once('[')) else {
            let read = Read::of(arrays.get(var)?)?;
            return Some(Read {
                form: var.to_string(),
                ..read
            });
        };
        let column = arrays.get(name)?;
        let row: usize = index.parse().ok()?;
        let count = column.get("count").map_or(Some(1), Value::as_u64)?;
        let ty = column.get("type")?;
        if !(ty == "i32" || ty == "f64") || row as u64 >= count {
            return None;
        }
        Some(Read {
            form: name.to_string(),
            ..Read::row(column, row)?
        })
    }

    /// Element `row` of `column`, from each step's runs that cover it.
    fn row(column: &Value, row: usize) -> Option<Read> {
        let mut steps = Vec::new();
        for s in column.get("steps")?.as_array()? {
            let step = s.get("step")?.as_i64()?;
            for run in s
                .get("values")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let start = run.get(0).and_then(Value::as_u64)? as usize;
                if let Some(v) = row.checked_sub(start).and_then(|j| run.get(1)?.get(j)) {
                    steps.push((step, v.as_f64()?));
                }
            }
        }
        steps.sort_by_key(|s| s.0);
        Some(Read {
            form: String::new(),
            row,
            every: column.get("every")?.as_i64()?.max(1),
            linear: column.get("linear").and_then(Value::as_bool) == Some(true),
            steps,
        })
    }

    /// Its value at document time `t` (flicks), read before 0 as at 0: 0 before its first write.
    pub fn at(&self, t: i64) -> f64 {
        let t = t.max(0);
        let k = t.div_euclid(self.every);
        let i = self.steps.partition_point(|s| s.0 <= k);
        let Some(&(step, v)) = i.checked_sub(1).map(|i| &self.steps[i]) else {
            return 0.0;
        };
        if !(self.linear && step == k && k > 0) {
            return v;
        }
        let before = i.checked_sub(2).map_or(0.0, |j| self.steps[j].1);
        before + (t - k * self.every) as f64 / self.every as f64 * (v - before)
    }

    pub(crate) fn form(&self) -> &str {
        &self.form
    }

    pub(crate) fn write(&mut self, t: i64, values: &[Value]) {
        let k = t.div_euclid(self.every);
        self.steps.truncate(self.steps.partition_point(|s| s.0 < k));
        let v = values.get(self.row).and_then(Value::as_f64);
        self.steps.push((k, v.unwrap_or(f64::NAN)));
    }

    pub fn integral(&self, from: i64, to: i64) -> f64 {
        let to = to.max(from);
        let held = (i128::from(to.min(0)) - i128::from(from)).max(0) as f64 * self.at(0);
        let (from, to) = (i128::from(from.max(0)), i128::from(to.max(0)));
        let every = i128::from(self.every);
        let part = |lo: i128, hi: i128, f_lo: f64, f_hi: f64| {
            let (x0, x1) = (lo.max(from), hi.min(to));
            if x1 <= x0 {
                return 0.0;
            }
            let at = |x: i128| f_lo + (f_hi - f_lo) * (x - lo) as f64 / (hi - lo) as f64;
            (at(x0) + at(x1)) / 2.0 * (x1 - x0) as f64
        };
        let mut sum = 0.0;
        let mut before = 0.0;
        for (i, &(step, v)) in self.steps.iter().enumerate() {
            let a = i128::from(step) * every;
            let end = self
                .steps
                .get(i + 1)
                .map_or(i128::MAX / 2, |s| i128::from(s.0) * every);
            let ramp = if self.linear && step > 0 {
                a + every
            } else {
                a
            };
            sum += part(a, ramp, before, v) + part(ramp, end, v, v);
            before = v;
        }
        held + sum
    }

    /// #204: its step, in flicks.
    pub fn every(&self) -> i64 {
        self.every
    }

    /// Every value it takes: the hull of 0 and what it wrote.
    pub(crate) fn bound(&self) -> Iv {
        let unwritten = match self.steps.first() {
            Some(&(deep_canvas::columns::HELD_ALWAYS, held)) => held,
            _ => 0.0,
        };
        self.steps.iter().fold(Iv::point(unwritten), |b, s| {
            Iv::new(b.lo.min(s.1), b.hi.max(s.1))
        })
    }

    pub(crate) fn bound_in(&self, time: Iv, span: f64) -> Iv {
        if time.is_empty() || time.lo <= 0.0 && time.hi >= span {
            return self.bound();
        }
        let flicks = FLICKS_PER_SECOND as f64;
        let from = ((time.lo * flicks).floor() - 1.0) as i64;
        let to = ((time.hi * flicks).ceil() + 1.0) as i64;
        let blend = i64::from(self.linear);
        let first = from.div_euclid(self.every) + 1 - blend;
        let last = to.div_euclid(self.every) - blend;
        let i = self.steps.partition_point(|s| s.0 < first);
        (self.steps[i..].iter())
            .take_while(|s| s.0 <= last)
            .fold(Iv::point(self.at(from)), |b, s| b.hull(Iv::point(s.1)))
            .hull(Iv::point(self.at(to)))
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn column(linear: bool) -> Value {
        json!({"type": "f64", "count": 1, "every": 100, "linear": linear, "steps": [
            {"step": 0, "changed": [[0, 1]], "values": [[0, [8.8146e-9]]]},
            {"step": 3, "changed": [[0, 1]], "values": [[0, [-8.8146e-9]]]},
            {"step": 5, "changed": [[0, 1]], "values": [[0, [2.0]]]}
        ]})
    }

    #[test]
    fn a_frame_reads_the_output_as_the_column_view_maps_it() {
        for linear in [false, true] {
            let c = column(linear);
            let read = Read::of(&c).expect("one scalar f64");
            for t in (0..800).step_by(7) {
                let mapped = deep_canvas::columns::map(&c, &c, t, None, false).expect("a column");
                assert_eq!(read.at(t), mapped.values[0], "linear {linear} at {t}");
            }
        }
    }

    #[test]
    fn the_integral_sums_the_value_the_frames_read() {
        for linear in [false, true] {
            let read = Read::of(&column(linear)).expect("one scalar f64");
            for (from, to) in [(0, 800), (37, 512), (250, 260), (-40, 90)] {
                let summed: f64 = match linear {
                    true => (from..to).map(|t| read.at(t) + read.at(t + 1)).sum::<f64>() / 2.0,
                    false => (from..to).map(|t| read.at(t)).sum(),
                };
                let got = read.integral(from, to);
                assert!(
                    (got - summed).abs() < 1e-9,
                    "linear {linear} over {from}..{to}: {got} vs {summed}"
                );
            }
        }
    }

    #[test]
    fn only_one_scalar_f64_is_read_and_its_bound_holds_every_value() {
        assert!(Read::of(&json!({"type": "vec3", "count": 1, "every": 1, "steps": []})).is_none());
        assert!(Read::of(&json!({"type": "f64", "count": 4, "every": 1, "steps": []})).is_none());
        let b = Read::of(&column(false)).expect("a column").bound();
        assert_eq!((b.lo, b.hi), (-8.8146e-9, 2.0));
    }

    #[test]
    fn an_element_of_an_i32_output_is_read_from_the_step_that_wrote_it() {
        let arrays = json!({"rules.board": {"type": "i32", "count": 9, "every": 10, "linear": false,
            "steps": [{"step": 0, "changed": [[0, 9]], "values": [[0, [0, 0, 0, 0, 0, 0, 0, 0, 0]]]},
                      {"step": 3, "changed": [[4, 5]], "values": [[4, [2]]]},
                      {"step": 6, "changed": [[0, 1]], "values": [[0, [1]]]}]}});
        let four = Read::of_var(&arrays, "rules.board[4]").expect("an element");
        assert_eq!([four.at(29), four.at(30), four.at(70)], [0.0, 2.0, 2.0]);
        let zero = Read::of_var(&arrays, "rules.board[0]").expect("an element");
        assert_eq!([zero.at(59), zero.at(60)], [0.0, 1.0]);
        assert!(
            Read::of_var(&arrays, "rules.board[9]").is_none(),
            "past the end"
        );
        assert!(
            Read::of_var(&arrays, "rules.board").is_none(),
            "not a scalar f64"
        );
    }
}
