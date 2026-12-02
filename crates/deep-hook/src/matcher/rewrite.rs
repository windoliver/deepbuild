use std::collections::HashMap;
use std::fs;

use super::Call;

pub(super) fn keeps_most(call: &Call, share: &str) -> Option<String> {
    if share != "half" {
        return None;
    }
    let content = call.content.as_deref()?;
    let [path] = call.writes.as_slice() else {
        return None;
    };
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > 4 * 1024 * 1024 {
        return None;
    }
    let old = fs::read_to_string(path).ok()?;
    let before: Vec<&str> = old.lines().collect();
    if before.is_empty() {
        return None;
    }
    let mut left: HashMap<&str, usize> = HashMap::new();
    for line in content.lines() {
        *left.entry(line).or_default() += 1;
    }
    let kept = before
        .iter()
        .filter(|line| match left.get_mut(*line) {
            Some(n) if *n > 0 => {
                *n -= 1;
                true
            }
            _ => false,
        })
        .count();
    let changed = (before.len() - kept).max(content.lines().count().saturating_sub(kept));
    (changed * 2 < before.len()).then(|| {
        format!(
            "This Write replaces {} while changing {changed} of its {} lines: edit those lines instead.",
            path.display(),
            before.len()
        )
    })
}
