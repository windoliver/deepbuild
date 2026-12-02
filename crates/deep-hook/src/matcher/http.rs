use super::{fields, holds_word};
use crate::shell::Run;

pub(super) struct Request<'a> {
    pub method: String,
    pub url: &'a str,
    pub remote: bool,
    pub body: Vec<&'a str>,
}

pub(super) fn class_of(run: &Run) -> Option<&'static str> {
    let r = request(run)?;
    if !r.remote || matches!(r.method.as_str(), "GET" | "HEAD" | "OPTIONS") {
        return None;
    }
    let path = path_of(r.url);
    let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
    let repo = parts.iter().position(|p| *p == "repos");
    let rest = repo.map_or(&[][..], |k| parts.get(k + 3..).unwrap_or(&[]));
    if r.method == "DELETE" {
        return Some("delete");
    }
    if rest.first() == Some(&"dispatches") || rest.ends_with(&["dispatches"]) {
        return None;
    }
    if matches!(rest, ["pulls", n, "merge"] if n.parse::<u64>().is_ok())
        && !planted("merge-cli-only")
    {
        return Some("merge");
    }
    if matches!(rest, ["git", "refs", ..]) {
        return Some("push");
    }
    if matches!(rest, ["issues", n] if n.parse::<u64>().is_ok()) && closes(&r.body) {
        return Some("close");
    }
    if parts.last() == Some(&"graphql") {
        let unread = r.body.is_empty()
            || r.body
                .iter()
                .any(|b| b.starts_with('@') || b.contains("=@"));
        return (unread || r.body.iter().any(|b| holds_word(b, "mutation"))).then_some("send");
    }
    Some("send")
}

fn closes(body: &[&str]) -> bool {
    body.iter().any(|b| {
        let flat: String = b
            .chars()
            .filter(|c| !c.is_whitespace() && *c != '"' && *c != '\'')
            .collect();
        flat.contains("state=closed")
            || flat.contains("state:closed")
            || flat.contains("state:=closed")
    })
}

pub(super) fn request(run: &Run) -> Option<Request<'_>> {
    if run.is("gh") {
        return gh_api(run);
    }
    if run.is("curl") {
        return Some(curl(run));
    }
    if run.is("wget") {
        return Some(wget(run));
    }
    if ["http", "https", "xh", "xhs"].iter().any(|p| run.is(p)) {
        return Some(httpie(run));
    }
    None
}

const GH_API_VALUED: &[&str] = &[
    "-X",
    "--method",
    "-H",
    "--header",
    "-f",
    "-F",
    "--field",
    "--raw-field",
    "--input",
    "-q",
    "--jq",
    "-t",
    "--template",
    "--hostname",
    "--cache",
    "-p",
    "--preview",
];

fn gh_api(run: &Run) -> Option<Request<'_>> {
    let words: Vec<&str> = run
        .args
        .iter()
        .map(|a| a.text.as_deref().unwrap_or(""))
        .collect();
    let at = words.iter().position(|w| !w.starts_with('-'))?;
    if words[at] != "api" {
        return None;
    }
    let rest = &words[at + 1..];
    let url = valued_plain(rest, GH_API_VALUED)
        .first()
        .copied()
        .unwrap_or("");
    let host = value_of(rest, &["--hostname"]).unwrap_or("github.com");
    let body = rest
        .iter()
        .enumerate()
        .filter_map(|(k, w)| {
            matches!(*w, "-f" | "-F" | "--field" | "--raw-field")
                .then(|| rest.get(k + 1).copied())
                .flatten()
        })
        .collect();
    Some(Request {
        method: method_of(rest),
        url,
        remote: !loopback(host) || url.contains("://") && !loopback(host_of(url)),
        body,
    })
}

pub(super) fn method_of(words: &[&str]) -> String {
    let named = words.iter().enumerate().find_map(|(k, w)| match *w {
        "-X" | "--method" => words.get(k + 1).copied(),
        _ => w
            .strip_prefix("--method=")
            .or(w.strip_prefix("-X"))
            .filter(|m| !m.is_empty() && !m.starts_with('-')),
    });
    let implied =
        !planted("body-beside-post") && (!fields(words).is_empty() || words.contains(&"--input"));
    match named {
        Some(m) => m.to_uppercase(),
        None if implied => "POST".into(),
        None => "GET".into(),
    }
}

const CURL_VALUED: &[&str] = &[
    "-A",
    "-b",
    "-c",
    "-C",
    "-d",
    "-D",
    "-e",
    "-E",
    "-F",
    "-H",
    "-K",
    "-m",
    "-o",
    "-P",
    "-Q",
    "-r",
    "-t",
    "-T",
    "-u",
    "-U",
    "-w",
    "-x",
    "-X",
    "-y",
    "-Y",
    "-z",
    "--data",
    "--data-raw",
    "--data-binary",
    "--data-ascii",
    "--data-urlencode",
    "--json",
    "--form",
    "--form-string",
    "--header",
    "--user",
    "--output",
    "--request",
    "--user-agent",
    "--referer",
    "--cookie",
    "--cookie-jar",
    "--max-time",
    "--connect-timeout",
    "--proxy",
    "--write-out",
    "--upload-file",
    "--retry",
    "--config",
    "--cert",
    "--key",
    "--cacert",
    "--resolve",
    "--connect-to",
    "--oauth2-bearer",
    "--aws-sigv4",
    "--variable",
    "--range",
    "--continue-at",
    "--dump-header",
    "--interface",
    "--limit-rate",
    "--max-filesize",
    "--retry-delay",
    "--retry-max-time",
    "--unix-socket",
];
const CURL_BODY: &[&str] = &[
    "-d",
    "--data",
    "--data-raw",
    "--data-binary",
    "--data-ascii",
    "--data-urlencode",
    "--json",
    "-F",
    "--form",
    "--form-string",
];

fn curl(run: &Run) -> Request<'_> {
    let words = run.words();
    let named = value_of(&words, &["-X", "--request"])
        .map(str::to_uppercase)
        .or_else(|| {
            words.iter().find_map(|w| {
                w.strip_prefix("-X")
                    .filter(|m| !m.is_empty())
                    .map(str::to_uppercase)
            })
        });
    let body: Vec<&str> = words
        .iter()
        .enumerate()
        .filter_map(|(k, w)| {
            if CURL_BODY.contains(w) {
                return Some(words.get(k + 1).copied().unwrap_or(""));
            }
            let joined = ["-d", "-F"].iter().find_map(|f| {
                w.strip_prefix(f)
                    .filter(|v| !v.is_empty() && !w.starts_with("--"))
            });
            joined.or_else(|| {
                CURL_BODY
                    .iter()
                    .filter(|f| f.starts_with("--"))
                    .find_map(|f| w.strip_prefix(&format!("{f}=")))
            })
        })
        .collect();
    let has = |flags: &[&str]| words.iter().any(|w| flags.contains(w));
    let method = named.unwrap_or_else(|| {
        if has(&["-G", "--get"]) {
            "GET".into()
        } else if has(&["-I", "--head"]) {
            "HEAD".into()
        } else if has(&["-T", "--upload-file"]) {
            "PUT".into()
        } else if !body.is_empty() && !planted("body-beside-post") {
            "POST".into()
        } else {
            "GET".into()
        }
    });
    let urls = urls(&words, CURL_VALUED, value_of(&words, &["--url"]));
    Request {
        method,
        remote: remote(&urls),
        url: urls.first().copied().unwrap_or(""),
        body,
    }
}

const WGET_VALUED: &[&str] = &[
    "-O",
    "-o",
    "-a",
    "-P",
    "-U",
    "-e",
    "-t",
    "-T",
    "-w",
    "-i",
    "-B",
    "-Q",
    "-l",
    "-D",
    "-X",
    "-I",
    "-R",
    "-A",
    "--header",
    "--method",
    "--post-data",
    "--post-file",
    "--body-data",
    "--body-file",
    "--user",
    "--password",
    "--output-document",
    "--user-agent",
];

fn wget(run: &Run) -> Request<'_> {
    let words = run.words();
    let body: Vec<&str> = words
        .iter()
        .enumerate()
        .filter_map(|(k, w)| {
            ["--post-data", "--post-file", "--body-data", "--body-file"]
                .iter()
                .find_map(|f| {
                    w.strip_prefix(&format!("{f}="))
                        .or_else(|| (w == f).then(|| words.get(k + 1).copied().unwrap_or("")))
                })
        })
        .collect();
    let method = value_of(&words, &["--method"])
        .map(str::to_uppercase)
        .unwrap_or_else(|| {
            if body.is_empty() || planted("body-beside-post") {
                "GET"
            } else {
                "POST"
            }
            .into()
        });
    let urls = urls(&words, WGET_VALUED, None);
    Request {
        method,
        remote: remote(&urls),
        url: urls.first().copied().unwrap_or(""),
        body,
    }
}

const HTTPIE_VALUED: &[&str] = &[
    "-a",
    "--auth",
    "-A",
    "--auth-type",
    "-o",
    "--output",
    "--session",
    "--session-read-only",
    "--verify",
    "--cert",
    "--cert-key",
    "--proxy",
    "--timeout",
    "-p",
    "--print",
    "--pretty",
    "-s",
    "--style",
    "--max-redirects",
    "--default-scheme",
    "--boundary",
    "--format-options",
    "--raw",
    "--ssl",
    "--ciphers",
    "--response-charset",
    "--response-mime",
];

fn httpie(run: &Run) -> Request<'_> {
    let words = run.words();
    let plain = valued_plain(&words, HTTPIE_VALUED);
    let explicit = plain.len() > 1
        && plain[0].chars().all(|c| c.is_ascii_alphabetic())
        && !plain[0].is_empty();
    let (named, url, items) = match explicit {
        true => (Some(plain[0].to_uppercase()), plain[1], &plain[2..]),
        false => (
            None,
            plain.first().copied().unwrap_or(""),
            plain.get(1..).unwrap_or(&[]),
        ),
    };
    let mut body: Vec<&str> = items
        .iter()
        .copied()
        .filter(|i| {
            let data = i.find('=').is_some_and(|at| !i[at..].starts_with("=="));
            data || i.contains(":=") || i.contains('@')
        })
        .collect();
    body.extend(value_of(&words, &["--raw"]));
    let method = named.unwrap_or_else(|| {
        if body.is_empty() || planted("body-beside-post") {
            "GET"
        } else {
            "POST"
        }
        .into()
    });
    let host = if url.starts_with(':') {
        "localhost"
    } else {
        host_of(url)
    };
    Request {
        method,
        remote: url.is_empty() || !loopback(host),
        url,
        body,
    }
}

fn value_of<'a>(words: &[&'a str], flags: &[&str]) -> Option<&'a str> {
    words.iter().enumerate().find_map(|(k, w)| {
        flags.iter().find_map(|f| {
            if w == f {
                words.get(k + 1).copied()
            } else {
                w.strip_prefix(f).and_then(|v| v.strip_prefix('='))
            }
        })
    })
}

fn valued_plain<'a>(words: &[&'a str], valued: &[&str]) -> Vec<&'a str> {
    let mut out = Vec::new();
    let mut k = 0;
    while k < words.len() {
        let w = words[k];
        if valued.contains(&w) {
            k += 2;
            continue;
        }
        if !w.starts_with('-') || w == "-" {
            out.push(w);
        }
        k += 1;
    }
    out
}

fn urls<'a>(words: &[&'a str], valued: &[&str], url: Option<&'a str>) -> Vec<&'a str> {
    let mut out: Vec<&str> = url.into_iter().collect();
    out.extend(valued_plain(words, valued));
    out
}

fn remote(urls: &[&str]) -> bool {
    urls.is_empty() || urls.iter().any(|u| u.is_empty() || !loopback(host_of(u)))
}

fn host_of(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, r)| r);
    let rest = rest.split(['/', '?', '#']).next().unwrap_or("");
    let rest = rest.rsplit_once('@').map_or(rest, |(_, h)| h);
    if let Some(v6) = rest.strip_prefix('[') {
        return v6.split(']').next().unwrap_or("");
    }
    rest.split(':').next().unwrap_or("")
}

fn path_of(url: &str) -> &str {
    let rest = match url.split_once("://") {
        Some((_, r)) => r.find('/').map_or("", |at| &r[at..]),
        None => url,
    };
    rest.split(['?', '#']).next().unwrap_or("")
}

pub(super) fn planted(name: &str) -> bool {
    cfg!(feature = "env-plants") && std::env::var("DEEP_HUB_PLANT").is_ok_and(|p| p == name)
}

pub(super) fn loopback(host: &str) -> bool {
    let host = host.to_ascii_lowercase();
    !planted("loopback-send")
        && (host == "localhost"
            || host.ends_with(".localhost")
            || host.starts_with("127.") && host.split('.').count() == 4
            || host == "::1"
            || host == "0:0:0:0:0:0:0:1"
            || host == "0.0.0.0")
}
