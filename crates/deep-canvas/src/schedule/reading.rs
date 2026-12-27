use serde_json::Value;

use super::{Loaded, Node, Scheduler, Session, REDUCED_MOTION};

impl Session {
    pub fn reduces_motion(&self) -> bool {
        self.view[REDUCED_MOTION].as_bool().unwrap_or(false)
    }

    pub fn frame_reading(
        &mut self,
        s: &mut Scheduler<'_>,
        t: i64,
        view: &[Value; 6],
        arrays: &[&str],
    ) -> usize {
        let needed = needed_ops(s, arrays);
        self.frame_ops(s, t, view, Some(&needed))
    }

    pub fn frame_leaving(
        &mut self,
        s: &mut Scheduler<'_>,
        t: i64,
        view: &[Value; 6],
        unread: &[&str],
    ) -> usize {
        let mut needed = vec![true; s.sealed.ops.len()];
        for op in unread.iter().filter_map(|array| s.writer.get(*array)) {
            needed[*op] = false;
        }
        self.frame_ops(s, t, view, Some(&needed))
    }

    pub(super) fn frame_ops(
        &mut self,
        s: &mut Scheduler<'_>,
        t: i64,
        view: &[Value; 6],
        needed: Option<&[bool]>,
    ) -> usize {
        self.sync_hash(s);
        self.report.ran = 0;
        self.report.issues.clear();
        self.report.access.clear();
        self.report.steps.clear();
        if self.loaded.is_none() {
            return 0;
        }
        if let Some(issue) = &self.frozen {
            self.report.issues.push(issue.clone());
            return 0;
        }
        let mut stamp = 0;
        if t != self.t {
            stamp = self.bump();
            self.t = t;
            self.t_at = stamp;
        }
        for (k, v) in view.iter().enumerate() {
            if *v != self.view[k] {
                if stamp == 0 {
                    stamp = self.bump();
                }
                self.view[k] = v.clone();
                self.view_at[k] = stamp;
            }
        }
        self.run_frame(s, needed);
        self.report.ran
    }
}

fn needed_ops(s: &Scheduler<'_>, arrays: &[&str]) -> Vec<bool> {
    let mut needed = vec![false; s.sealed.ops.len()];
    let mut names: Vec<&str> = arrays.to_vec();
    while let Some(name) = names.pop() {
        let folded = s.sealed.contributions.get(name).into_iter().flatten();
        for array in std::iter::once(name).chain(folded.map(String::as_str)) {
            let Some(&op) = s.writer.get(array) else {
                continue;
            };
            if !needed[op] {
                needed[op] = true;
                names.extend(s.sealed.ops[op].op.reads.iter().map(String::as_str));
            }
        }
    }
    needed
}

impl Loaded {
    pub(super) fn nodes_of(&self, item: Option<usize>) -> Box<dyn Iterator<Item = &Node> + '_> {
        match item {
            Some(i) => Box::new(self.item_nodes.get(i).map(|n| &self.nodes[n])),
            None => Box::new(self.nodes.iter()),
        }
    }
}
