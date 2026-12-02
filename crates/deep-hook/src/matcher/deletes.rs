use std::net::IpAddr;

use super::http::method_of as api_method;
use super::{fields, first_two, holds_word, past, plain, AWS_VALUED, PULUMI_VALUED};
use crate::shell::Run;

pub(super) fn deletes(run: &Run) -> bool {
    destroys_stack(run)
        || deletes_cloud(run)
        || deletes_cluster(run)
        || drops_data(run)
        || deletes_over_http(run)
}

fn destroys_stack(run: &Run) -> bool {
    let words = run.words();
    let plain = plain(&words);
    if run.is("terraform") || run.is("tofu") {
        return plain.first() == Some(&"destroy")
            || (plain.first() == Some(&"apply") && words.contains(&"-destroy"));
    }
    run.is("pulumi") && first_two(&words, PULUMI_VALUED)[0] == "destroy"
}

fn deletes_cloud(run: &Run) -> bool {
    let words = run.words();
    if run.is("aws") {
        let [service, op] = first_two(&words, AWS_VALUED);
        return op.starts_with("delete-")
            || (service == "s3" && (op == "rb" || (op == "rm" && words.contains(&"--recursive"))));
    }
    (run.is("gcloud") || run.is("az")) && plain(&words).contains(&"delete")
}

const KUBECTL_VALUED: &[&str] = &[
    "-n",
    "--namespace",
    "--context",
    "--cluster",
    "--user",
    "--kubeconfig",
    "-s",
    "--server",
    "--token",
    "--as",
    "--as-group",
    "--request-timeout",
    "-v",
    "-l",
    "--selector",
    "-f",
    "--filename",
    "-k",
    "--kustomize",
    "--field-selector",
    "-o",
    "--output",
    "--grace-period",
    "--timeout",
];
const HELM_VALUED: &[&str] = &["-n", "--namespace", "--kube-context", "--kubeconfig"];

fn deletes_cluster(run: &Run) -> bool {
    let words = run.words();
    if run.is("helm") {
        let rest = past(&words, HELM_VALUED);
        return matches!(
            rest.first(),
            Some(&"uninstall" | &"delete" | &"del" | &"un")
        );
    }
    if !run.is("kubectl") {
        return false;
    }
    let rest = past(&words, KUBECTL_VALUED);
    if rest.first() != Some(&"delete") {
        return false;
    }
    let (mut named, mut wide, mut k) = (Vec::new(), false, 1);
    while k < rest.len() {
        let w = rest[k];
        let reaching = [
            "--all",
            "-A",
            "--all-namespaces",
            "-l",
            "--selector",
            "--field-selector",
            "-f",
            "--filename",
            "-k",
            "--kustomize",
        ];
        wide |= reaching
            .iter()
            .any(|r| w == *r || w.starts_with(&format!("{r}=")));
        if KUBECTL_VALUED.contains(&w) {
            k += 2;
            continue;
        }
        if !w.starts_with('-') {
            named.push(w);
        }
        k += 1;
    }
    wide || !replaced(&named)
}

fn replaced(named: &[&str]) -> bool {
    let kind = |k: &str| {
        matches!(
            k.split('.').next(),
            Some("pod" | "pods" | "po" | "job" | "jobs")
        )
    };
    match named {
        [] => false,
        [first, names @ ..] if !first.contains('/') => {
            kind(first)
                && !names.is_empty()
                && names.iter().all(|n| !n.is_empty() && !n.contains('/'))
        }
        all => all.iter().all(|n| {
            n.split_once('/')
                .is_some_and(|(k, n)| kind(k) && !n.is_empty())
        }),
    }
}

fn drops_data(run: &Run) -> bool {
    let words = run.words();
    if run.is("dropdb") {
        return !refused_by_dropdb(&words) && !local(run, &["-h", "--host"]);
    }
    if run.is("redis-cli") {
        return words.iter().any(|w| w.eq_ignore_ascii_case("flushall"))
            && !local(run, &["-h", "-s"]);
    }
    let (texts, hosts): (&[&str], &[&str]) = if run.is("psql") {
        (&["-c", "--command"], &["-h", "--host"])
    } else if run.is("mysql") {
        (&["-e", "--execute"], &["-h", "--host", "-S", "--socket"])
    } else {
        return false;
    };
    values(&words, texts).iter().any(|sql| drops(sql)) && !local(run, hosts)
}

const DROPDB_LONG: &[&str] = &[
    "echo",
    "force",
    "interactive",
    "version",
    "if-exists",
    "help",
    "host",
    "port",
    "username",
    "no-password",
    "password",
    "maintenance-db",
];

fn refused_by_dropdb(words: &[&str]) -> bool {
    let mut k = 0;
    while k < words.len() {
        let w = words[k];
        k += 1;
        if w == "--" {
            return false;
        }
        if let Some(long) = w.strip_prefix("--") {
            let name = long.split('=').next().unwrap_or(long);
            if !DROPDB_LONG.iter().any(|known| known.starts_with(name)) {
                return true;
            }
            let valued = ["host", "port", "username", "maintenance-db"]
                .iter()
                .any(|known| known.starts_with(name));
            if valued && !long.contains('=') {
                k += 1;
            }
        } else if let Some(short) = w.strip_prefix('-').filter(|s| !s.is_empty()) {
            for (at, flag) in short.char_indices() {
                if "hpU".contains(flag) {
                    if at + 1 == short.len() {
                        k += 1;
                    }
                    break;
                }
                if !"efiVwW?".contains(flag) {
                    return true;
                }
            }
        }
    }
    false
}

fn drops(sql: &str) -> bool {
    sql.split(';').any(|s| {
        holds_word(s, "drop")
            || holds_word(s, "truncate")
            || (holds_word(s, "delete") && !holds_word(s, "where"))
    })
}

fn deletes_over_http(run: &Run) -> bool {
    let words = run.words();
    if run.is("gh") {
        if plain(&words).first() != Some(&"api") {
            return false;
        }
        let method = api_method(&words);
        let body: Vec<String> = fields(&words).into_iter().map(|(_, v)| v).collect();
        return method == "DELETE"
            || (method == "POST" && body.iter().any(|b| names_delete_mutation(b)));
    }
    let (method, data): (&[&str], &[&str]) = if run.is("curl") {
        (
            &["-X", "--request"],
            &[
                "-d",
                "--data",
                "--data-raw",
                "--data-binary",
                "--data-urlencode",
                "--json",
            ],
        )
    } else if run.is("wget") {
        (&["--method"], &["--post-data", "--body-data"])
    } else {
        return false;
    };
    let body = values(&words, data);
    let method = values(&words, method)
        .last()
        .map(|m| m.to_uppercase())
        .unwrap_or_else(|| {
            if body.is_empty() {
                "GET".into()
            } else {
                "POST".into()
            }
        });
    (method == "DELETE" || (method == "POST" && body.iter().any(|b| names_delete_mutation(b))))
        && !local(run, &["-x", "--proxy"])
}

fn names_delete_mutation(body: &str) -> bool {
    holds_word(body, "mutation")
        && body
            .to_ascii_lowercase()
            .match_indices("delete")
            .any(|(at, _)| {
                let before = body[..at].chars().next_back();
                let after = body[at + "delete".len()..].chars().next();
                !before.is_some_and(|c| c.is_alphanumeric() || c == '_')
                    && after
                        .is_none_or(|c| c.is_ascii_uppercase() || c == '_' || !c.is_alphanumeric())
            })
}

fn values(words: &[&str], flags: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    for (k, w) in words.iter().enumerate() {
        for f in flags {
            if w == f {
                out.extend(words.get(k + 1).map(|v| v.to_string()));
            } else if let Some(v) = w.strip_prefix(&format!("{f}=")) {
                out.push(v.to_string());
            } else if let Some(v) = w
                .strip_prefix(f)
                .filter(|v| !f.starts_with("--") && !v.is_empty())
            {
                out.push(v.to_string());
            }
        }
    }
    out
}

fn local(run: &Run, flags: &[&str]) -> bool {
    let words = run.words();
    let unknown = run.args.iter().enumerate().any(|(k, a)| {
        a.text.is_none()
            && k.checked_sub(1)
                .and_then(|p| run.args[p].text.as_deref())
                .is_none_or(|p| !p.starts_with('-') || flags.contains(&p))
    });
    let mut hosts = values(&words, flags);
    for w in &words {
        if w.contains("://") {
            hosts.push(host_of(w).to_string());
        }
        hosts.extend(
            w.split_whitespace()
                .filter_map(|t| t.strip_prefix("host="))
                .map(str::to_string),
        );
    }
    !unknown && !hosts.is_empty() && hosts.iter().all(|h| loopback(h))
}

fn host_of(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, r)| r);
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    let authority = authority.rsplit_once('@').map_or(authority, |(_, h)| h);
    match authority.strip_prefix('[') {
        Some(v6) => v6.split(']').next().unwrap_or(""),
        None => authority.split(':').next().unwrap_or(""),
    }
}

fn loopback(host: &str) -> bool {
    if cfg!(feature = "plant-delete-ignores-host") {
        return false;
    }
    let host = host.to_ascii_lowercase();
    host == "localhost"
        || host.ends_with(".localhost")
        || host.starts_with('/')
        || host.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback())
}
