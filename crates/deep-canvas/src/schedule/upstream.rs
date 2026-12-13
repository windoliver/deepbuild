use serde_json::Value;

use super::{Loaded, Scheduler, Session};

impl Session {
    pub fn frame_for(
        &mut self,
        s: &mut Scheduler<'_>,
        t: i64,
        view: &[Value; 6],
        arrays: &[&str],
    ) -> usize {
        let made = self.loaded.as_ref().map(|l| l.made_from(s, arrays));
        self.frame_only(s, t, view, Some(made.as_deref().unwrap_or_default()))
    }
}

impl Loaded {
    fn made_from(&self, s: &Scheduler<'_>, arrays: &[&str]) -> Vec<bool> {
        let index = |name: &str| {
            self.array_names
                .binary_search_by(|n| n.as_str().cmp(name))
                .ok()
        };
        let mut needed = vec![false; self.array_names.len()];
        for &name in arrays {
            let folded = s.sealed.contributions.get(name).into_iter().flatten();
            for a in std::iter::once(name)
                .chain(folded.map(String::as_str))
                .filter_map(index)
            {
                needed[a] = true;
            }
        }
        let mut made = vec![false; self.groups.len()];
        for (g, group) in self.groups.iter().enumerate().rev() {
            if self.writes_at[group.op].iter().any(|&a| needed[a]) {
                made[g] = true;
                for &a in &group.arrays {
                    needed[a] = true;
                }
            }
        }
        made
    }
}
