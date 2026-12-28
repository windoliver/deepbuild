use super::{Live, Plan, Trace};
use crate::ragdoll::Ragdolls;
use crate::Rapier;
use deep_canvas_physics::backend::{Backend, Canonical};

fn of<'a>(plan: &Plan<'a>) -> Option<&'a Ragdolls> {
    plan.scene?.ragdolls.as_deref()
}

pub(super) fn begin(b: &mut Rapier, plan: &Plan, t: &mut Trace, step: u64) {
    b.limp = plan.scene.and_then(|s| s.ragdolls.clone());
    let Some(r) = of(plan) else { return };
    if t.ragdolls.is_empty() {
        let started = plan.track.entries.iter().filter(|e| e.kind == "start");
        t.ragdolls = r.first(started.map(|e| (e.step, e.target.clone())));
    }
    start(b, plan, step);
}

pub(super) fn start(b: &mut Rapier, plan: &Plan, step: u64) {
    if let Some(r) = of(plan) {
        r.start(b, plan.track.by_step.get(&step), step);
    }
}

pub(super) fn taken(
    b: &Rapier,
    c: &[Canonical],
    plan: &Plan,
    t: &mut Trace,
    step: u64,
) -> Option<Vec<Canonical>> {
    let r = of(plan)?;
    r.take(b, c, step, &mut t.ragdolls);
    Some([c, &r.marks(b)].concat())
}

impl Live {
    pub(super) fn start_ragdolls(&mut self) {
        let ragdolls = self.scene.as_ref().and_then(|s| s.ragdolls.as_ref());
        self.b.limp = ragdolls.cloned();
        if let Some(r) = ragdolls {
            r.start(&mut self.b, self.track.by_step.get(&self.steps), self.steps);
        }
    }

    pub(super) fn marked(&self) -> Vec<Canonical> {
        let mut c = self.b.canonical();
        if let Some(r) = self.scene.as_ref().and_then(|s| s.ragdolls.as_ref()) {
            c.extend(r.marks(&self.b));
        }
        c
    }
}
