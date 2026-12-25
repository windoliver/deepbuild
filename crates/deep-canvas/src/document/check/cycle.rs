use std::collections::BTreeMap;

pub(super) fn has_cycle(start: &str, parents: &BTreeMap<String, String>) -> bool {
    let mut at = start;
    for _ in 0..=parents.len() {
        match parents.get(at) {
            Some(next) if next == start => return true,
            Some(next) => at = next,
            None => return false,
        }
    }
    false
}
