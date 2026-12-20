use std::collections::BTreeSet;

use crate::created;

impl crate::Renderer {
    pub(crate) fn log_new(&mut self) {
        while self.logged < self.names.len() {
            let name = self.names[self.logged];
            let (mut items, set, target) = self.made_for.remove(name).unwrap_or_else(|| {
                (
                    Vec::new(),
                    name.trim_start_matches("scene3d.").to_string(),
                    "view".into(),
                )
            });
            let mut seen = BTreeSet::new();
            items.retain(|i| seen.insert(i.clone()));
            let samples = self.families.samples.to_le_bytes();
            let made = created::Created {
                key: created::key128(&[
                    name.as_bytes(),
                    set.as_bytes(),
                    target.as_bytes(),
                    &samples,
                ]),
                items,
                feature_set: set,
                target,
            };
            match self.lent {
                true => self.log.push_lent(made),
                false => self.log.push(made),
            }
            self.logged += 1;
        }
    }
}
