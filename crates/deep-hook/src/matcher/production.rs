use super::{command_of, Call};
use crate::shell::{glob, Run};

const VALUED: &[&str] = &[
    "--context",
    "--kube-context",
    "-n",
    "--namespace",
    "--kubeconfig",
    "--cluster",
    "--user",
    "-s",
    "--server",
    "-f",
    "--filename",
    "-l",
    "--selector",
    "-o",
    "--output",
];
const KUBECTL_CHANGES: &[&str] = &[
    "apply",
    "create",
    "delete",
    "patch",
    "replace",
    "scale",
    "rollout",
    "set",
    "edit",
    "label",
    "annotate",
    "expose",
    "run",
    "drain",
    "cordon",
    "uncordon",
    "taint",
    "autoscale",
];
const HELM_CHANGES: &[&str] = &["install", "upgrade", "uninstall", "rollback", "delete"];

pub(super) fn known(rest: &str) -> bool {
    let mut words = rest.split_whitespace();
    words.next().is_some_and(|c| !c.starts_with("after:"))
        && words.all(|w| w.strip_prefix("after:").is_some_and(|l| !l.is_empty()))
}

pub(super) fn changes(call: &Call, rest: &str) -> Option<String> {
    let context = rest.split_whitespace().next()?;
    let run = call.runs.iter().find(|r| changes_context(r, context))?;
    Some(format!(
        "It changes the production environment {}: {}",
        context_of(run).unwrap_or(context),
        command_of(run)
    ))
}

fn changes_context(run: &Run, context: &str) -> bool {
    let changes = if run.is("kubectl") || run.is("oc") {
        KUBECTL_CHANGES
    } else if run.is("helm") {
        HELM_CHANGES
    } else {
        return false;
    };
    context_of(run).is_some_and(|c| glob(context.as_bytes(), c.as_bytes()))
        && verb(run).is_some_and(|v| changes.contains(&v))
}

fn context_of(run: &Run) -> Option<&str> {
    let words = run.words();
    words.iter().enumerate().find_map(|(k, w)| match *w {
        "--context" | "--kube-context" => words.get(k + 1).copied(),
        _ => w
            .strip_prefix("--context=")
            .or_else(|| w.strip_prefix("--kube-context=")),
    })
}

fn verb(run: &Run) -> Option<&str> {
    let words = run.words();
    let mut k = 0;
    while k < words.len() {
        let w = words[k];
        if VALUED.contains(&w) {
            k += 2;
            continue;
        }
        if !w.starts_with('-') {
            return Some(w);
        }
        k += 1;
    }
    None
}
