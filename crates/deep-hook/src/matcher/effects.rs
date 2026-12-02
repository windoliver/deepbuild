use super::forge::{force_pushes, gh, merges, opens_pr, posts_comment, pushes};
use super::{
    creates_cloud, deletes, deps, discards, dispatch, drops_stash, http, message, plain, secrets,
    starts_service, unknown_reach,
};
use crate::shell::Run;

pub(super) fn has_effect(run: &Run, class: &str) -> bool {
    match class {
        "cloud-resource" => creates_cloud(run),
        "dependency" => deps::added(run).is_some(),
        "service" => starts_service(run),
        "unknown-reach-delete" => unknown_reach(run),
        "discard-edits" => discards(run),
        "drop-stash" => drops_stash(run),
        "force-push" => force_pushes(run),
        "push" => pushes(run) || http::class_of(run) == Some("push"),
        "pr" => opens_pr(run),
        "close" => {
            gh(run, &[&["issue", "close"]])
                || run.is("glab") && plain(&run.words()).starts_with(&["issue", "close"])
                || http::class_of(run) == Some("close")
        }
        "commit" => message::commits(run).is_some_and(|wip| !wip),
        "wip-commit" => message::commits(run) == Some(true),
        "merge" => merges(run) || http::class_of(run) == Some("merge"),
        "dispatch" => dispatch(run).is_some(),
        "send" => {
            gh(
                run,
                &[
                    &["pr", "comment"],
                    &["issue", "comment"],
                    &["issue", "create"],
                    &["pr", "review"],
                ],
            ) || posts_comment(run)
                || http::class_of(run) == Some("send") && !merges(run)
        }
        "delete" => {
            gh(
                run,
                &[
                    &["repo", "delete"],
                    &["release", "delete"],
                    &["issue", "delete"],
                ],
            ) || http::class_of(run) == Some("delete")
                || deletes::deletes(run)
        }
        "prints-credential" => secrets::prints_credential(run),
        _ => false,
    }
}

pub(super) fn programs(class: &str) -> &'static [&'static str] {
    match class {
        "cloud-resource" => &[
            "aws",
            "gcloud",
            "az",
            "doctl",
            "eksctl",
            "gsutil",
            "terraform",
            "tofu",
            "pulumi",
            "cdk",
            "sam",
            "serverless",
            "sls",
        ],
        "dependency" => &[
            "npm", "pnpm", "bun", "yarn", "pip", "pip3", "gem", "brew", "uv", "cargo", "go",
        ],
        "service" => &[
            "docker",
            "podman",
            "docker-compose",
            "brew",
            "systemctl",
            "launchctl",
            "pm2",
        ],
        "unknown-reach-delete" | "unrestorable-delete" => {
            &["rm", "unlink", "shred", "srm", "find", "git", "rsync"]
        }
        "push" => &[
            "git", "jj", "sl", "gt", "git-town", "gh", "curl", "wget", "http", "https", "xh", "xhs",
        ],
        "pr" => &["gh", "glab", "gt", "git", "git-town", "sl"],
        "merge" => &[
            "gh", "glab", "gt", "git", "git-town", "curl", "wget", "http", "https", "xh", "xhs",
        ],
        "discard-edits" | "drop-stash" | "force-push" => &["git"],
        "commit" | "wip-commit" => &["git", "jj", "sl"],
        "close" => &["gh", "glab", "curl", "wget", "http", "https", "xh", "xhs"],
        "dispatch" => &["gh", "curl", "wget"],
        "send" => &["gh", "curl", "wget", "http", "https", "xh", "xhs"],
        "delete" => &[
            "gh",
            "curl",
            "wget",
            "http",
            "https",
            "xh",
            "xhs",
            "terraform",
            "tofu",
            "pulumi",
            "aws",
            "gcloud",
            "az",
            "kubectl",
            "helm",
            "psql",
            "mysql",
            "dropdb",
            "redis-cli",
        ],
        "prints-credential" => secrets::PRINT_PROGRAMS,
        "credential-send" => secrets::SEND_PROGRAMS,
        _ => &[],
    }
}
