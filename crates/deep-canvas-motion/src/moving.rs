use std::collections::BTreeSet;

use crate::eval::{Counts, Validity};
use crate::program::{Program, State, TRANSFORM};

impl Program {
    pub fn moving_or_turned(&self, state: &State) -> BTreeSet<String> {
        let motion = &self.motion;
        let places = |field: &[String]| field.first().is_some_and(|f| f == "at");
        let mut owners: BTreeSet<&str> = BTreeSet::new();
        for c in &motion.channels {
            if places(&c.target.field) {
                owners.insert(&c.target.owner);
            }
        }
        for d in &motion.drivers {
            if places(&d.target.field) {
                owners.insert(&d.target.owner);
            }
        }
        for k in &motion.constraints {
            owners.insert(&k.owner);
        }
        for p in &motion.placements {
            if let Some(clip) = motion.clip(&p.clip) {
                for b in &p.bindings {
                    let mut slot = clip.channels.iter().filter(|ch| ch.target.owner == b.slot);
                    if slot.any(|ch| places(&ch.target.field)) {
                        owners.insert(&b.item);
                    }
                }
            }
        }
        let changes = state.valid_until == Some(state.t + 1);
        let mut moved: BTreeSet<&str> = owners
            .into_iter()
            .filter(|owner| changes && self.moves_by(state, owner))
            .collect();
        for (i, id) in self.items.iter().enumerate() {
            let rot = &state.slots[i * TRANSFORM + 3..i * TRANSFORM + 6];
            if rot.iter().any(|r| *r != 0.0) {
                moved.insert(id);
            }
        }
        if moved.is_empty() {
            return BTreeSet::new();
        }
        let parent_of = |id: &str| {
            (motion.parents.iter())
                .find(|(child, _)| child == id)
                .map(|(_, parent)| parent.as_str())
        };
        self.items
            .iter()
            .filter(|id| {
                std::iter::successors(Some(id.as_str()), |id| parent_of(id))
                    .take(motion.parents.len() + 1)
                    .any(|id| moved.contains(id))
            })
            .cloned()
            .collect()
    }

    fn moves_by(&self, state: &State, owner: &str) -> bool {
        let motion = &self.motion;
        let places = |field: &[String]| field.first().is_some_and(|f| f == "at");
        let mut read: BTreeSet<&str> = BTreeSet::new();
        for d in &motion.drivers {
            if d.target.owner == owner && places(&d.target.field) {
                read.extend(d.vars.iter().map(|(_, v)| v.owner.as_str()));
            }
        }
        for k in &motion.constraints {
            if k.owner == owner {
                read.extend(k.kind.reads());
            }
        }
        let counted = |o: &str, field: &[String]| (o == owner && places(field)) || read.contains(o);
        let channels: Vec<bool> = (motion.channels.iter())
            .map(|c| counted(&c.target.owner, &c.target.field))
            .collect();
        let placements: Vec<bool> = (motion.placements.iter())
            .map(|p| {
                let clip = motion.clip(&p.clip);
                p.bindings.iter().any(|b| {
                    clip.is_some_and(|c| {
                        (c.channels.iter())
                            .filter(|ch| ch.target.owner == b.slot)
                            .any(|ch| counted(&b.item, &ch.target.field))
                    })
                })
            })
            .collect();
        let drivers = |o: &str| o == owner || read.contains(o);
        let counts = Counts {
            channels: Some(&channels),
            placements: Some(&placements),
            drivers: Some(&drivers),
        };
        self.next_written(state.t, state.doc_t, Validity::Full, counts) == Some(state.t + 1)
    }
}
