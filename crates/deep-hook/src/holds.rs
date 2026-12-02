use deep_hook::matcher;

use super::Guard;

pub(crate) fn denials(matched: &[(&Guard, matcher::Hit)], covered: bool) -> Vec<String> {
    matched
        .iter()
        .filter(|(g, _)| g.fail_closed && !(covered && g.pattern == "effect:cloud-resource"))
        .map(|(guard, hit)| {
            let detail = hit
                .detail
                .as_deref()
                .map(|d| format!(" {d}"))
                .unwrap_or_default();
            format!(
                "DeepBuild blocked this: {} {}{detail} (guard {}, which holds while the hub doesn't answer)",
                guard.reason, guard.next_step, guard.name
            )
        })
        .collect()
}

pub(crate) fn late_denials(matched: &[(&Guard, matcher::Hit)]) -> Vec<String> {
    matched
        .iter()
        .filter(|(g, _)| g.blocks && !g.fail_closed && g.unread.is_none())
        .map(|(guard, _)| {
            format!(
                "DeepBuild blocked this: {} The hub was reached but didn't answer in time, so it couldn't rule on this call (guard {}, which holds while the hub is late). Retry it once the hub answers.",
                guard.reason, guard.name
            )
        })
        .collect()
}
