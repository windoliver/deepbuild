use serde_json::{Map, Value};

use super::Program;
use crate::doc::Refused;
use crate::input::entries_of;

impl Program {
    pub(super) fn fill_switches(
        &mut self,
        controls: Option<&Map<String, Value>>,
    ) -> Result<(), Refused> {
        for p in 0..self.motion.placements.len() {
            let Some(switch) = &self.motion.placements[p].blending.switch else {
                continue;
            };
            if switch.array {
                if self.motion.placements[p].timing.start_on.is_some() {
                    return Err(Refused::new(
                        "bad_doc",
                        format!("placements/{}/switch/on", self.motion.placements[p].id),
                    ));
                }
                let (first, changes) =
                    crate::blend2::array_changes(&self.motion.arrays, &switch.control);
                let entered = if switch.restart {
                    let first = (first == switch.case).then_some(0);
                    let into = changes.iter().filter(|c| c.1 == switch.case).map(|c| c.0);
                    first.into_iter().chain(into).collect()
                } else {
                    Vec::new()
                };
                let placement = &mut self.motion.placements[p];
                placement.timing.runs = entered;
                if let Some(switch) = &mut placement.blending.switch {
                    switch.first = first;
                    switch.changes = changes;
                }
                continue;
            }
            let Some(first) = controls
                .and_then(|c| c.get(&switch.control)?.get("default"))
                .cloned()
            else {
                return Err(Refused::new(
                    "ref_unresolved",
                    format!("placements/{}/switch/control", self.motion.placements[p].id),
                ));
            };
            let entries = entries_of(&self.options.input, &switch.control);
            let placement = &self.motion.placements[p];
            let pass = placement
                .active_for(self.motion.clip(&placement.clip).map_or(1, |c| c.span))
                / i64::from(placement.count);
            let (sync, origin) = (switch.sync, placement.start);
            let mut held = first.clone();
            let mut changes: Vec<(i64, Value)> = Vec::new();
            for e in entries {
                if e.value != held {
                    held = e.value.clone();
                    let at = if sync {
                        origin + (e.t - origin + pass - 1).div_euclid(pass) * pass
                    } else {
                        e.t
                    };
                    changes.push((at, held.clone()));
                }
            }
            if let Some(switch) = &mut self.motion.placements[p].blending.switch {
                switch.first = first;
                switch.changes = changes;
            }
        }
        Ok(())
    }
}
