use super::{Live, Plan, Trace};
use crate::ragdoll::Ragdolls;
use crate::Rapier;
use deep_canvas_physics::backend::{Backend, Canonical};

pub(super) fn begin(r: &Ragdolls, b: &mut Rapier, plan: &Plan, t: &mut Trace, step: u64) {
    if t.ragdolls.is_empty() {
        let started = plan.track.entries.iter().filter(|e| e.kind == "start");
        t.ragdolls = r.first(started.map(|e| (e.step, e.target.clone())));
    }
    r.start(b, plan.track.by_step.get(&step), step);
}

impl Live {
    pub(super) fn start_ragdolls(&mut self) {
        let ragdolls = self.scene.as_ref().and_then(|s| s.ragdolls.as_ref());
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
