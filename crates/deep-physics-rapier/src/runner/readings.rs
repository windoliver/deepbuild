use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_physics::occurrence::{self, Row};
use deep_canvas_physics::query;
use serde_json::{json, Value};

use super::{dims, probe, refused, Plan, Run, Stop, Trace, NO_TRACK};
use crate::source::KEPT;

const SPAN_S: i64 = 60;

enum Need {
    Step(u64),
    Rows(Value, u64),
    Span,
}

pub(super) struct Until {
    needs: Vec<Need>,
    seen: usize,
}

impl Need {
    fn of(probe: &Value, h: u64) -> Need {
        if let Some(output) = probe.get("output") {
            let at = &output["at"];
            return match (at.as_u64(), at.get("nth")) {
                (Some(t), _) => Need::Step(t.div_ceil(h)),
                (None, Some(nth)) if nth == "last" => Need::Span,
                (None, nth) => {
                    let n = nth.and_then(Value::as_u64).unwrap_or(1);
                    Need::Rows(at["filter"].clone(), n)
                }
            };
        }
        let p = &probe["occurrences"];
        match &p["measure"] {
            m if m == "first" || m.get("field").is_some() => Need::Rows(p["filter"].clone(), 1),
            _ => Need::Span,
        }
    }
}

impl Until {
    pub(super) fn read(&mut self, k: u64, rows: &[Row]) -> bool {
        let new = occurrence::listed(&rows[self.seen..]);
        self.seen = rows.len();
        self.needs.iter_mut().fold(true, |all, need| {
            all & match need {
                Need::Step(step) => k >= *step,
                Need::Rows(filter, left) => {
                    *left = left.saturating_sub(query::kept(&new, filter).len() as u64);
                    *left == 0
                }
                Need::Span => false,
            }
        })
    }
}

impl Run {
    pub(super) fn readings(&self, call: &Value) -> Option<Value> {
        let (world, probes) = (call.get("world")?, call.get("probes")?.as_array()?);
        let held = json!({KEPT: call.get("assets")});
        let world = &match crate::bound::expand(Some(&held), world) {
            Ok(world) => world,
            Err(e) => return Some(refused(&e)),
        };
        let built = self.build(world).and_then(dims::solid("physics.query"));
        let (w, mut b) = match built {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let h = occurrence::step_flicks(&w);
        let span = world.get("span").and_then(Value::as_i64);
        let plan = Plan {
            steps: (span.unwrap_or(SPAN_S * FLICKS_PER_SECOND) / h) as u64,
            scene: None,
            every: u64::MAX,
            guard: false,
            ftz_at: None,
            shift: None,
            track: &NO_TRACK,
        };
        let needs = probes.iter().map(|p| Need::of(p, h as u64)).collect();
        let mut t = Trace {
            until: Some(Until { needs, seen: 0 }),
            ..Trace::default()
        };
        if let Err(Stop::Refused(reply)) = self.run(&mut b, &w, &plan, &mut t) {
            return Some(reply);
        }
        let bake =
            json!({"positions": t.positions, "occurrences": occurrence::listed(&t.occurrences)});
        let columns = probe::Columns::of(&bake, h, plan.steps);
        let mut readings = Vec::new();
        for p in probes {
            let (kind, p) = p.as_object()?.iter().next()?;
            if kind != "output" && kind != "occurrences" {
                let what = format!("a reading is of an output or occurrences probe, not {kind}");
                return Some(probe::refused("probe", what));
            }
            readings.push(match columns.read(kind, p)? {
                Ok(r) => json!(r.value),
                Err(probe::Miss::Never(_)) => Value::Null,
                Err(probe::Miss::Refused(reply)) => return Some(reply),
            });
        }
        Some(json!({"ok": true, "readings": readings, "steps": t.step_hashes.len() - 1}))
    }
}
