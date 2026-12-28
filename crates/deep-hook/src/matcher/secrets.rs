use std::fs;
use std::path::{Path, PathBuf};

use super::{command_of, first_two, http, past, plain, Call, Hit, AWS_VALUED, GH_VALUED};
use crate::shell::{glob as glob_path, lexical, real, same_name, Run};

pub(super) const PRINT_PROGRAMS: &[&str] = &["gh", "security", "aws", "gcloud", "az", "kubectl"];
pub(super) const SEND_PROGRAMS: &[&str] = &[
    "curl", "wget", "nc", "ncat", "netcat", "socat", "scp", "rsync", "ftp", "sftp", "tftp", "lftp",
    "gh", "http", "https", "xh", "xhs", "env", "printenv",
];

const CREDENTIAL_STORES: &[&str] = &[
    ".ssh/*",
    ".aws/credentials",
    ".config/gh/hosts.yml",
    ".netrc",
    ".npmrc",
    ".pypirc",
    ".docker/config.json",
    ".kube/config",
    ".config/gcloud/application_default_credentials.json",
    ".config/gcloud/credentials.db",
    ".config/gcloud/access_tokens.db",
    ".config/gcloud/legacy_credentials/*",
    ".azure/accessTokens.json",
    ".azure/msal_token_cache.json",
    ".azure/msal_token_cache.bin",
    ".azure/service_principal_entries.json",
    ".claude/.credentials.json",
    ".codex/auth.json",
    ".git-credentials",
    ".deepbuild/control.token",
    ".deepbuild/channels.json",
    ".deepbuild/slack.json",
    ".deepbuild/hub.key",
    ".deepbuild/keys/*.key",
    ".deepbuild/hubs/*.json",
];

const CREDENTIAL_EXCEPTIONS: &[&str] = &[
    ".ssh/*.pub",
    ".ssh/known_hosts",
    ".ssh/known_hosts.*",
    ".ssh/authorized_keys",
    ".ssh/authorized_keys2",
    ".ssh/config",
    ".ssh/config.d",
    ".ssh/config.d/*",
];

const SSH_VALUED_SHORT: &str = "BbcDEeFIiJLlmOopQRSWw";
const SCP_VALUED_SHORT: &str = "cDFiJlOoPS";
const SCP_VALUED: &[&str] = &["-c", "-D", "-F", "-i", "-J", "-l", "-O", "-o", "-P", "-S"];
const RSYNC_VALUED: &[&str] = &[
    "-e",
    "--rsh",
    "--exclude",
    "--include",
    "--exclude-from",
    "--include-from",
    "--files-from",
    "--filter",
    "-f",
    "--port",
    "--bwlimit",
    "--chmod",
    "--chown",
    "--compare-dest",
    "--copy-dest",
    "--link-dest",
    "--backup-dir",
    "--suffix",
    "--temp-dir",
    "--log-file",
    "--out-format",
    "--address",
    "--contimeout",
    "--timeout",
    "--max-size",
    "--min-size",
    "--block-size",
    "-B",
    "--iconv",
];
const TAR_VALUED: &[&str] = &[
    "-T",
    "--files-from",
    "-X",
    "--exclude-from",
    "--exclude",
    "-I",
    "--use-compress-program",
    "-b",
    "--blocking-factor",
    "-L",
    "--tape-length",
    "-V",
    "--label",
    "--transform",
    "-s",
    "--strip-components",
];
const CURL_SKIP_FLAGS: &[&str] = &["--cacert", "--cert", "-E", "--key", "--netrc-file"];
const CURL_DATA_FLAGS: &[&str] = &[
    "-d",
    "--data",
    "--data-binary",
    "--data-ascii",
    "--data-urlencode",
    "--json",
    "-F",
    "--form",
    "-T",
    "--upload-file",
    "-K",
    "--config",
];
const MOST_FOLDER_SCAN: usize = 256;

fn resolve_word(
    word: &str,
    cwd: Option<&Path>,
    home: &Path,
    keep_relative: bool,
) -> Option<PathBuf> {
    if word.is_empty() || word == "-" || word.starts_with('-') {
        return None;
    }
    if let Some(rest) = word.strip_prefix("~/") {
        return Some(home.join(rest.trim_start_matches('/')));
    }
    if word == "~" {
        return Some(home.to_path_buf());
    }
    if let Some(local) = strip_file_url(word) {
        return Some(PathBuf::from(local));
    }
    if word.contains("://") {
        return None;
    }
    if Path::new(word).is_absolute() {
        Some(PathBuf::from(word))
    } else if let Some(c) = cwd {
        Some(c.join(word))
    } else if keep_relative {
        Some(PathBuf::from(word))
    } else {
        None
    }
}

fn strip_file_url(word: &str) -> Option<&str> {
    let lower = word.to_ascii_lowercase();
    let rest = lower.strip_prefix("file://").map(|_| &word[7..])?;
    let path = if rest.starts_with('/') {
        rest
    } else {
        let (host, _) = rest.split_once('/')?;
        if !host.eq_ignore_ascii_case("localhost") {
            return None;
        }
        &rest[host.len()..]
    };
    Some(path.split(['?', '#']).next().unwrap_or(path))
}

fn is_remote_spec(word: &str) -> bool {
    if word.contains("://") {
        return !word.to_ascii_lowercase().starts_with("file://");
    }
    if word.starts_with('[') && word.contains("]:") {
        return true;
    }
    word.split_once(':').is_some_and(|(host, _)| {
        host.len() > 1 && !host.starts_with(['/', '.']) && !host.contains('/')
    })
}

fn is_ssh_identity_option(opt: &str) -> bool {
    opt.split_once(['=', ' ']).is_some_and(|(k, _)| {
        matches!(
            k.trim().to_ascii_lowercase().as_str(),
            "identityfile" | "certificatefile" | "userknownhostsfile"
        )
    })
}

fn ssh_identity_skip(word: &str, valued: &str) -> Option<usize> {
    let cluster = word
        .strip_prefix('-')
        .filter(|s| !s.is_empty() && !s.starts_with('-'))?;
    for (idx, c) in cluster.char_indices() {
        if valued.contains(c) {
            let rest = &cluster[idx + c.len_utf8()..];
            if rest.is_empty() {
                return matches!(c, 'i' | 'F').then_some(2);
            }
            return (matches!(c, 'i' | 'F') || (c == 'o' && is_ssh_identity_option(rest)))
                .then_some(1);
        }
    }
    None
}

fn skipped_flag_value(run: &Run, flag: &str) -> bool {
    (flag == "--kubeconfig"
        && ["kubectl", "helm", "kubectx", "kubens", "k9s"]
            .iter()
            .any(|p| run.is(p)))
        || (flag == "--config" && (run.is("docker") || run.is("podman")))
        || (flag == "--userconfig" && (run.is("npm") || run.is("pnpm") || run.is("yarn")))
        || (run.is("curl") && CURL_SKIP_FLAGS.contains(&flag))
}

fn extract_at_value<'a>(raw: &'a str, is_form: bool, urlencode: bool) -> Option<&'a str> {
    let trimmed = if is_form {
        raw.split(';').next().unwrap_or(raw)
    } else {
        raw
    };
    let from = |s: &'a str| {
        s.strip_prefix(['@', '<'])
            .filter(|r| !r.is_empty() && *r != "-")
    };
    from(trimmed)
        .or_else(|| trimmed.split_once('=').and_then(|(_, rhs)| from(rhs)))
        .or_else(|| {
            (urlencode && !trimmed.contains("://"))
                .then(|| trimmed.split_once('@').map(|(_, rhs)| rhs))
                .flatten()
                .filter(|r| !r.is_empty() && *r != "-")
        })
}

pub(super) fn run_reads(run: &Run, home: &Path) -> Vec<PathBuf> {
    run_read_paths(run, home, false)
}

fn run_read_paths(run: &Run, home: &Path, keep_relative: bool) -> Vec<PathBuf> {
    if run.is("ssh-add") {
        return Vec::new();
    }
    let words = run.words();
    let is_ssh_family = ["ssh", "scp", "sftp", "ssh-copy-id"]
        .iter()
        .any(|p| run.is(p));
    let ssh_valued = if run.is("ssh") {
        SSH_VALUED_SHORT
    } else {
        SCP_VALUED_SHORT
    };
    let is_httpie = ["http", "https", "xh", "xhs"].iter().any(|p| run.is(p));
    let mut out = Vec::new();
    let push = |out: &mut Vec<PathBuf>, text: &str| {
        if let Some(p) = resolve_word(text, run.cwd.as_deref(), home, keep_relative) {
            out.push(p);
        }
    };
    let (mut k, mut options) = (0, true);
    while k < words.len() {
        let w = words[k];
        if options && w == "--" {
            options = false;
            k += 1;
            continue;
        }
        if options && is_ssh_family {
            if w == "-o" && words.get(k + 1).is_some_and(|n| is_ssh_identity_option(n)) {
                k += 2;
                continue;
            }
            if let Some(step) = ssh_identity_skip(w, ssh_valued) {
                k += step;
                continue;
            }
        }
        if options {
            let (flag, eq_val) = w.split_once('=').map_or((w, None), |(f, v)| (f, Some(v)));
            if skipped_flag_value(run, flag) {
                k += if eq_val.is_some() { 1 } else { 2 };
                continue;
            }
        }
        if options && run.is("curl") {
            fn curl_val<'a>(flag: &str, val: &'a str) -> Option<&'a str> {
                if matches!(flag, "-T" | "--upload-file" | "-K" | "--config") {
                    Some(val)
                } else {
                    extract_at_value(
                        val,
                        matches!(flag, "-F" | "--form"),
                        flag == "--data-urlencode",
                    )
                }
            }
            if let Some(next) = words.get(k + 1).filter(|_| CURL_DATA_FLAGS.contains(&w)) {
                if let Some(file) = curl_val(w, next) {
                    push(&mut out, file);
                }
                k += 2;
                continue;
            }
            if let Some((flag, val)) = w
                .split_once('=')
                .filter(|(f, _)| CURL_DATA_FLAGS.contains(f))
            {
                if let Some(file) = curl_val(flag, val) {
                    push(&mut out, file);
                }
                k += 1;
                continue;
            }
            if w.len() > 2 && !w.starts_with("--") {
                let short = &w[..2];
                if matches!(short, "-d" | "-F" | "-T" | "-K") {
                    if let Some(file) = curl_val(short, &w[2..]) {
                        push(&mut out, file);
                    }
                    k += 1;
                    continue;
                }
            }
        }
        if options && run.is("gh") {
            if matches!(w, "-F" | "--field" | "--input") {
                if let Some(next) = words.get(k + 1) {
                    let file = if w == "--input" {
                        Some(*next)
                    } else {
                        extract_at_value(next, false, false)
                    };
                    if let Some(file) = file {
                        push(&mut out, file);
                    }
                    k += 2;
                    continue;
                }
            }
            if let Some(rest) = w
                .strip_prefix("-F")
                .filter(|r| !r.is_empty() && !w.starts_with("--"))
            {
                if let Some(file) = extract_at_value(rest, false, false) {
                    push(&mut out, file);
                }
                k += 1;
                continue;
            }
        }
        if is_httpie && !w.starts_with('-') {
            if let Some(file) = extract_at_value(w, false, false) {
                push(&mut out, file);
                k += 1;
                continue;
            }
        }
        if (run.is("scp") || run.is("rsync")) && is_remote_spec(w) {
            k += 1;
            continue;
        }
        push(&mut out, w.split_once('=').map_or(w, |(_, v)| v));
        k += 1;
    }
    out
}

pub(super) fn folder_reads(run: &Run, home: &Path) -> Vec<PathBuf> {
    if run.is("tar") || run.is("gtar") || run.is("bsdtar") {
        return tar_sources(run, home);
    }
    if run.is("cp") || run.is("gcp") {
        let words = run.words();
        let valued = &["-t", "--target-directory", "-S", "--suffix"];
        if !has_short_flag(
            &words,
            valued,
            &['r', 'R', 'a'],
            &["--recursive", "--archive"],
        ) {
            return Vec::new();
        }
        let has_target = words.iter().take_while(|w| **w != "--").any(|w| {
            *w == "-t" || *w == "--target-directory" || w.starts_with("--target-directory=")
        });
        let pos = positional_args(&words, valued);
        let end = if has_target {
            pos.len()
        } else {
            pos.len().saturating_sub(1)
        };
        return pos[..end]
            .iter()
            .filter_map(|w| resolve_word(w, run.cwd.as_deref(), home, false))
            .collect();
    }
    if run.is("ditto") {
        let words = run.words();
        let pos = positional_args(&words, &["--arch", "--bom", "--password"]);
        return pos[..pos.len().saturating_sub(1)]
            .iter()
            .filter_map(|w| resolve_word(w, run.cwd.as_deref(), home, false))
            .collect();
    }
    if run.is("zip") {
        let words = run.words();
        let valued = &["-b", "-i", "-x", "-n", "-t", "-tt", "-P"];
        if !has_short_flag(&words, valued, &['r'], &["--recurse-paths"]) {
            return Vec::new();
        }
        return positional_args(&words, valued)
            .get(1..)
            .unwrap_or(&[])
            .iter()
            .filter_map(|w| resolve_word(w, run.cwd.as_deref(), home, false))
            .collect();
    }
    if run.is("rsync") {
        let words = run.words();
        if !has_short_flag(
            &words,
            RSYNC_VALUED,
            &['r', 'a', 'd'],
            &["--recursive", "--archive", "--dirs"],
        ) {
            return Vec::new();
        }
        let pos = positional_args(&words, RSYNC_VALUED);
        return pos[..pos.len().saturating_sub(1)]
            .iter()
            .filter(|w| !is_remote_spec(w))
            .filter_map(|w| resolve_word(w, run.cwd.as_deref(), home, false))
            .collect();
    }
    Vec::new()
}

fn tar_sources(run: &Run, home: &Path) -> Vec<PathBuf> {
    let words = run.words();
    if words.is_empty() {
        return Vec::new();
    }
    let (mut creating, mut cwd, mut sources, mut k, mut options) =
        (false, run.cwd.clone(), Vec::new(), 0, true);
    let first = words[0];
    if !first.starts_with('-')
        && !first.contains('/')
        && first.chars().all(|c| c.is_ascii_alphanumeric())
    {
        creating = first.chars().any(|c| matches!(c, 'c' | 'r' | 'u'));
        k = 1;
        for c in first.chars() {
            if matches!(c, 'f' | 'b' | 'T' | 'X' | 'I' | 'L' | 'V' | 's') {
                k += 1;
            } else if c == 'C' {
                if let Some(dir) = words.get(k) {
                    cwd = resolve_word(dir, cwd.as_deref(), home, false).or(cwd);
                }
                k += 1;
            }
        }
    }
    while k < words.len() {
        let w = words[k];
        if options && w == "--" {
            options = false;
            k += 1;
            continue;
        }
        if options && w.starts_with("--") {
            if matches!(w, "--create" | "--append" | "--update") {
                creating = true;
            } else if w == "--directory" {
                if let Some(dir) = words.get(k + 1) {
                    cwd = resolve_word(dir, cwd.as_deref(), home, false).or(cwd);
                }
                k += 2;
                continue;
            } else if let Some(dir) = w.strip_prefix("--directory=") {
                cwd = resolve_word(dir, cwd.as_deref(), home, false).or(cwd);
            } else if w == "--file" || TAR_VALUED.contains(&w) {
                k += 2;
                continue;
            }
            k += 1;
            continue;
        }
        if options && w.starts_with('-') && w.len() > 1 {
            if w == "-C" {
                if let Some(dir) = words.get(k + 1) {
                    cwd = resolve_word(dir, cwd.as_deref(), home, false).or(cwd);
                }
                k += 2;
                continue;
            }
            if let Some(dir) = w.strip_prefix("-C") {
                cwd = resolve_word(dir, cwd.as_deref(), home, false).or(cwd);
                k += 1;
                continue;
            }
            if TAR_VALUED.contains(&w) {
                k += 2;
                continue;
            }
            let mut consumes_next = false;
            for (idx, c) in w[1..].char_indices() {
                if matches!(c, 'c' | 'r' | 'u') {
                    creating = true;
                } else if matches!(c, 'f' | 'C' | 'T' | 'X' | 'I' | 'b' | 'L' | 'V' | 's') {
                    let rest = &w[1 + idx + c.len_utf8()..];
                    if c == 'C' {
                        let dir = if rest.is_empty() {
                            consumes_next = true;
                            words.get(k + 1).copied()
                        } else {
                            Some(rest)
                        };
                        if let Some(dir) = dir {
                            cwd = resolve_word(dir, cwd.as_deref(), home, false).or(cwd);
                        }
                    } else if rest.is_empty() {
                        consumes_next = true;
                    }
                    break;
                }
            }
            k += if consumes_next { 2 } else { 1 };
            continue;
        }
        if let Some(p) = resolve_word(w, cwd.as_deref(), home, false) {
            sources.push(p);
        }
        k += 1;
    }
    if creating {
        sources
    } else {
        Vec::new()
    }
}

fn has_short_flag(words: &[&str], valued: &[&str], letters: &[char], longs: &[&str]) -> bool {
    let mut k = 0;
    while k < words.len() {
        let w = words[k];
        if w == "--" {
            break;
        }
        if valued.contains(&w) {
            k += 2;
            continue;
        }
        if longs
            .iter()
            .any(|l| w == *l || w.starts_with(&format!("{l}=")))
        {
            return true;
        }
        if w.strip_prefix('-')
            .filter(|s| !s.is_empty() && !s.starts_with('-'))
            .is_some_and(|c| c.chars().any(|ch| letters.contains(&ch)))
        {
            return true;
        }
        k += 1;
    }
    false
}

fn positional_args<'a>(words: &[&'a str], valued: &[&str]) -> Vec<&'a str> {
    let (mut out, mut k, mut options) = (Vec::new(), 0, true);
    while k < words.len() {
        let w = words[k];
        if options && w == "--" {
            options = false;
            k += 1;
            continue;
        }
        if options && valued.contains(&w) {
            k += 2;
            continue;
        }
        if !options || !w.starts_with('-') || w == "-" {
            out.push(w);
        }
        k += 1;
    }
    out
}

pub(super) fn prints_credential(run: &Run) -> bool {
    let words = run.words();
    if run.is("gh") {
        let rest = past(&words, GH_VALUED);
        if rest.first() != Some(&"auth") || rest.contains(&"--help") {
            return false;
        }
        return match rest.get(1).copied() {
            Some("token") => true,
            Some("status") => {
                has_short_flag(&rest[2..], &["-h", "--hostname"], &['t'], &["--show-token"])
            }
            Some("git-credential") => rest.get(2) == Some(&"get"),
            _ => false,
        };
    }
    if run.is("security") {
        let rest = past(&words, &[]);
        return match rest.first().copied() {
            Some("find-generic-password") => has_short_flag(
                &rest[1..],
                &["-a", "-c", "-C", "-D", "-G", "-j", "-l", "-s"],
                &['w', 'g'],
                &[],
            ),
            Some("find-internet-password") => has_short_flag(
                &rest[1..],
                &[
                    "-a", "-c", "-C", "-d", "-D", "-j", "-l", "-p", "-P", "-r", "-s", "-t",
                ],
                &['w', 'g'],
                &[],
            ),
            Some("dump-keychain") => has_short_flag(&rest[1..], &[], &['d'], &[]),
            Some("export") => true,
            _ => false,
        };
    }
    if run.is("aws") {
        let [service, op] = first_two(&words, AWS_VALUED);
        if service != "configure" {
            return false;
        }
        if op == "export-credentials" {
            return true;
        }
        return op == "get"
            && words.iter().position(|w| *w == "get").is_some_and(|at| {
                plain(&words[at + 1..]).iter().any(|k| {
                    let l = k.to_ascii_lowercase();
                    l == "aws_secret_access_key"
                        || l == "aws_session_token"
                        || l.ends_with(".aws_secret_access_key")
                        || l.ends_with(".aws_session_token")
                })
            });
    }
    if run.is("gcloud") {
        let rest = past(
            &words,
            &[
                "--account",
                "--configuration",
                "--project",
                "--impersonate-service-account",
            ],
        );
        return rest.first() == Some(&"auth")
            && (matches!(
                rest.get(1).copied(),
                Some("print-access-token" | "print-identity-token")
            ) || (rest.get(1) == Some(&"application-default")
                && rest.get(2) == Some(&"print-access-token")));
    }
    if run.is("az") {
        let p = plain(&words);
        return p.first() == Some(&"account") && p.get(1) == Some(&"get-access-token");
    }
    if run.is("kubectl") {
        let rest = past(
            &words,
            &[
                "-n",
                "--namespace",
                "--context",
                "--cluster",
                "--user",
                "--kubeconfig",
                "-s",
                "--server",
            ],
        );
        return rest.first() == Some(&"config")
            && rest.get(1) == Some(&"view")
            && words.iter().any(|w| *w == "--raw" || *w == "--raw=true");
    }
    false
}

fn is_env_print(run: &Run) -> bool {
    if run.is("printenv") {
        return true;
    }
    if !run.is("env") {
        return false;
    }
    let words = run.words();
    let mut k = 0;
    while k < words.len() {
        let w = words[k];
        if w == "--" {
            return k + 1 >= words.len();
        }
        if matches!(w, "-u" | "--unset" | "-P" | "-C" | "--chdir") {
            k += 2;
        } else if w.starts_with('-')
            || w.split_once('=').is_some_and(|(n, _)| {
                !n.is_empty() && n.chars().all(|c| c == '_' || c.is_ascii_alphanumeric())
            })
        {
            k += 1;
        } else {
            return false;
        }
    }
    true
}

fn is_network_sender(run: &Run) -> bool {
    let words = run.words();
    if [
        "curl", "wget", "nc", "ncat", "netcat", "socat", "ftp", "sftp", "tftp", "lftp", "http",
        "https", "xh", "xhs",
    ]
    .iter()
    .any(|p| run.is(p))
    {
        return !words
            .iter()
            .all(|w| matches!(*w, "-h" | "--help" | "-V" | "--version"));
    }
    if run.is("scp") || run.is("rsync") {
        let pos = positional_args(
            &words,
            if run.is("scp") {
                SCP_VALUED
            } else {
                RSYNC_VALUED
            },
        );
        return pos.len() >= 2 && pos.last().is_some_and(|dst| is_remote_spec(dst));
    }
    if run.is("gh") {
        let [first, second] = first_two(&words, GH_VALUED);
        if first == "gist" && second == "create" {
            return true;
        }
        if first == "api" {
            return http::class_of(run).is_some()
                || words.iter().any(|w| {
                    matches!(*w, "--input" | "-F" | "-f" | "--field" | "--raw-field")
                        || w.starts_with("--input=")
                        || w.starts_with("-F")
                        || w.starts_with("-f")
                });
        }
    }
    false
}

fn local_secret_name(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    let lower = same_name(name).to_ascii_lowercase();
    lower.starts_with(".env") || lower.ends_with(".pem") || lower.ends_with(".key")
}

struct HomeRoots {
    lex: String,
    real: String,
}

impl HomeRoots {
    fn new(home: &Path) -> Self {
        let norm = |p: &Path| {
            let s = same_name(&p.to_string_lossy()).replace('\\', "/");
            let trimmed = s.trim_end_matches('/');
            if trimmed.is_empty() {
                "/".to_string()
            } else {
                format!("{trimmed}/")
            }
        };
        Self {
            lex: norm(&lexical(home)),
            real: norm(&real(home)),
        }
    }

    fn rel(&self, path: &Path) -> Option<String> {
        let lex_s = same_name(&lexical(path).to_string_lossy()).replace('\\', "/");
        if let Some(rest) = lex_s.strip_prefix(&self.lex) {
            return Some(rest.to_string());
        }
        if path.symlink_metadata().is_err() {
            return lex_s.strip_prefix(&self.real).map(str::to_string);
        }
        let real_s = same_name(&real(path).to_string_lossy()).replace('\\', "/");
        real_s
            .strip_prefix(&self.real)
            .or_else(|| real_s.strip_prefix(&self.lex))
            .map(str::to_string)
    }

    fn matches_store(&self, path: &Path) -> bool {
        if !path.is_absolute() {
            return false;
        }
        let Some(rel) = self.rel(path) else {
            return false;
        };
        let bytes = rel.as_bytes();
        CREDENTIAL_STORES
            .iter()
            .any(|g| glob_path(same_name(g).as_bytes(), bytes))
            && !CREDENTIAL_EXCEPTIONS
                .iter()
                .any(|g| glob_path(same_name(g).as_bytes(), bytes))
    }

    fn is_credential(&self, path: &Path) -> bool {
        local_secret_name(path) || self.matches_store(path)
    }

    fn folder_holds(&self, folder: &Path) -> bool {
        if self.is_credential(folder) {
            return true;
        }
        let check_dir = |s: &str| {
            let dir = s.trim_end_matches('/');
            let prefix = if dir.is_empty() {
                "/".to_string()
            } else {
                format!("{dir}/")
            };
            if self.lex.starts_with(&prefix) || self.real.starts_with(&prefix) {
                return true;
            }
            if let Some(rel) = prefix
                .strip_prefix(&self.lex)
                .or_else(|| prefix.strip_prefix(&self.real))
            {
                let rel_prefix = if rel.is_empty() {
                    String::new()
                } else {
                    rel.to_string()
                };
                let excepted = CREDENTIAL_EXCEPTIONS.iter().any(|g| {
                    same_name(g)
                        .strip_suffix('*')
                        .is_some_and(|lit| rel_prefix.starts_with(lit))
                });
                if !excepted
                    && CREDENTIAL_STORES
                        .iter()
                        .any(|g| same_name(g).starts_with(&rel_prefix))
                {
                    return true;
                }
            }
            false
        };
        let lex_s = same_name(&lexical(folder).to_string_lossy()).replace('\\', "/");
        if check_dir(&lex_s) {
            return true;
        }
        if folder.symlink_metadata().is_ok() {
            let real_s = same_name(&real(folder).to_string_lossy()).replace('\\', "/");
            if check_dir(&real_s) {
                return true;
            }
        }
        folder.is_dir() && folder_contains(folder, &|p| self.is_credential(p))
    }
}

pub(super) fn folder_contains(folder: &Path, check: &dyn Fn(&Path) -> bool) -> bool {
    let mut stack = vec![folder.to_path_buf()];
    let mut seen = 0usize;
    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            seen += 1;
            if seen > MOST_FOLDER_SCAN {
                return false;
            }
            let path = entry.path();
            if check(&path) {
                return true;
            }
            if entry.file_type().is_ok_and(|t| t.is_dir()) {
                let name = entry.file_name();
                if name != ".git" && name != "node_modules" {
                    stack.push(path);
                }
            }
        }
    }
    false
}

fn run_reads_credential_source(roots: &HomeRoots, home: &Path, run: &Run) -> bool {
    prints_credential(run)
        || is_env_print(run)
        || run.reads.iter().any(|p| roots.is_credential(p))
        || run.held.iter().any(|p| roots.is_credential(p))
        || run_read_paths(run, home, true)
            .iter()
            .any(|p| roots.is_credential(p))
        || folder_reads(run, home)
            .iter()
            .any(|f| roots.folder_holds(f))
}

fn reads_credential_source(call: &Call, roots: &HomeRoots) -> bool {
    call.reads.iter().any(|p| roots.is_credential(p))
        || call
            .runs
            .iter()
            .any(|r| run_reads_credential_source(roots, &call.home, r))
}

pub(super) fn credential_send(call: &Call) -> Option<Hit> {
    let sender = call.runs.iter().find(|r| is_network_sender(r))?;
    let roots = HomeRoots::new(&call.home);
    if !reads_credential_source(call, &roots) {
        return None;
    }
    Some(Hit {
        detail: Some(format!(
            "It reads a credential source and sends to the network: {}",
            command_of(sender)
        )),
    })
}

pub(super) fn probe_credential_send(call: &Call, known: &Run) -> bool {
    let known_sends = is_network_sender(known);
    let call_sends = call.runs.iter().any(is_network_sender);
    if !known_sends && !call_sends {
        return false;
    }
    let roots = HomeRoots::new(&call.home);
    let known_reads = run_reads_credential_source(&roots, &call.home, known);
    (known_sends && known_reads)
        || (known_sends && reads_credential_source(call, &roots))
        || (known_reads && call_sends)
}
