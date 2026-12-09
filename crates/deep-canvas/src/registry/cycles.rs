use std::collections::{BTreeMap, BTreeSet};

pub(super) fn cycle_among<'a>(
    stuck: &[&'a str],
    edges: &BTreeMap<&str, Vec<&'a str>>,
) -> Vec<&'a str> {
    fn walk<'a>(
        at: &'a str,
        stuck: &[&'a str],
        edges: &BTreeMap<&str, Vec<&'a str>>,
        stack: &mut Vec<&'a str>,
        done: &mut BTreeSet<&'a str>,
    ) -> Option<Vec<&'a str>> {
        if let Some(start) = stack.iter().position(|s| *s == at) {
            return Some(stack[start..].to_vec());
        }
        if done.contains(at) {
            return None;
        }
        stack.push(at);
        for to in edges.get(at).into_iter().flatten() {
            if stuck.contains(to) {
                if let Some(found) = walk(to, stuck, edges, stack, done) {
                    return Some(found);
                }
            }
        }
        stack.pop();
        done.insert(at);
        None
    }
    let mut done = BTreeSet::new();
    stuck
        .iter()
        .find_map(|start| walk(start, stuck, edges, &mut Vec::new(), &mut done))
        .expect("a node Kahn's order left behind lies on or behind a cycle")
}
