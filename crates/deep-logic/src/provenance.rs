use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Map, Value};
use wasmparser::{Parser, Payload};

pub const KIND: &str = "logic.provenance";
const HOSTS: [(&str, &str, &str, &str); 2] = [
    ("macos-arm64", "macos", "aarch64", "macOS arm64"),
    ("linux-x86_64", "linux", "x86_64", "Linux x86_64"),
];
const SECTIONS: [&str; 14] = [
    "custom",
    "type",
    "import",
    "function",
    "table",
    "memory",
    "global",
    "export",
    "start",
    "element",
    "code",
    "data",
    "data_count",
    "tag",
];

fn deepbuild() -> Option<PathBuf> {
    Some(Path::new(&std::env::var_os("HOME")?).join(".deepbuild"))
}

fn sha256(bytes: &[u8]) -> String {
    deep_canvas::canon::sha256_hex(bytes)
}

fn git(
    repo: &str,
    args: &[&str],
    env: &[(&str, &Path)],
    input: Option<&[u8]>,
) -> Result<Vec<u8>, String> {
    let mut c = Command::new("git");
    c.arg("-C")
        .arg(repo)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (k, v) in env {
        c.env(k, v);
    }
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    if let (Some(bytes), Some(mut stdin)) = (input, child.stdin.take()) {
        std::io::Write::write_all(&mut stdin, bytes).map_err(|e| e.to_string())?;
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    match out.status.success() {
        true => Ok(out.stdout),
        false => Err(format!(
            "git {}: {}",
            args.join(" "),
            String::from_utf8_lossy(&out.stderr).trim()
        )),
    }
}

fn tree(repo: &str, commit: &str, paths: &[&str]) -> Result<String, String> {
    let mut args = vec!["ls-tree", "-r", "-z", commit, "--"];
    args.extend(paths);
    let listed = git(repo, &args, &[], None)?;
    let objects = git(
        repo,
        &[
            "rev-parse",
            "--path-format=absolute",
            "--git-path",
            "objects",
        ],
        &[],
        None,
    )?;
    let objects = PathBuf::from(String::from_utf8_lossy(&objects).trim());
    let dir = std::env::temp_dir().join(format!(
        "deep-provenance-{}-{}",
        std::process::id(),
        sha256(&listed)
    ));
    std::fs::create_dir_all(dir.join("objects")).map_err(|e| e.to_string())?;
    let (index, own) = (dir.join("index"), dir.join("objects"));
    let env = [
        ("GIT_INDEX_FILE", index.as_path()),
        ("GIT_OBJECT_DIRECTORY", own.as_path()),
        ("GIT_ALTERNATE_OBJECT_DIRECTORIES", objects.as_path()),
    ];
    let written = git(
        repo,
        &["update-index", "--add", "-z", "--index-info"],
        &env,
        Some(&listed),
    )
    .and_then(|_| git(repo, &["write-tree"], &env, None));
    let _ = std::fs::remove_dir_all(&dir);
    Ok(String::from_utf8_lossy(&written?).trim().to_string())
}

pub fn build_key(source: &Value, repo: &str, commit: &str) -> Result<String, String> {
    let build = &source["build"];
    let paths: Vec<&str> = source["paths"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let lockfile = build["lockfile"]
        .as_str()
        .ok_or("source.build.lockfile is a repo path")?;
    if paths.is_empty()
        || !build["toolchain"].is_string()
        || !build["target"].is_string()
        || !build["command"].is_array()
    {
        return Err("source is {paths: [repo path], build: {toolchain: name@version, lockfile, target, command: [arg]}}".into());
    }
    let lock = git(
        repo,
        &["cat-file", "blob", &format!("{commit}:{lockfile}")],
        &[],
        None,
    )?;
    let keyed = json!({"command": build["command"], "lockfile": sha256(&lock), "target": build["target"],
        "toolchain": build["toolchain"], "tree": tree(repo, commit, &paths)?});
    Ok(sha256(keyed.to_string().as_bytes()))
}

fn stored() -> Vec<(String, Value)> {
    let Some(dir) = deepbuild().map(|d| d.join("rebuilds")) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for key in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = key.file_name().to_string_lossy().to_string();
        let mut files: Vec<PathBuf> = std::fs::read_dir(key.path())
            .into_iter()
            .flatten()
            .flatten()
            .map(|f| f.path())
            .collect();
        files.sort();
        for f in files
            .iter()
            .filter(|f| f.extension().is_some_and(|e| e == "json"))
        {
            if let Some(r) = std::fs::read(f)
                .ok()
                .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            {
                out.push((name.clone(), r));
            }
        }
    }
    out
}

pub fn receipts_of(program: &str) -> Vec<Value> {
    stored()
        .into_iter()
        .map(|(_, r)| r)
        .filter(|r| r["module"] == program)
        .collect()
}

fn section_names(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    Parser::new(0)
        .parse_all(bytes)
        .map_while(Result::ok)
        .filter_map(|p| {
            let (id, range) = p.as_section()?;
            let name = match &p {
                Payload::CustomSection(c) => c.name().to_string(),
                _ => SECTIONS
                    .get(usize::from(id))
                    .map_or_else(|| id.to_string(), |s| s.to_string()),
            };
            Some((
                name,
                bytes
                    .get(range.start as usize..range.end as usize)?
                    .to_vec(),
            ))
        })
        .collect()
}

fn first_differing(a: &str, b: &str) -> Value {
    let module = |sha: &str| {
        deepbuild().and_then(|d| {
            std::fs::read(
                d.join("rebuilds")
                    .join("modules")
                    .join(format!("{sha}.wasm")),
            )
            .ok()
        })
    };
    let (Some(a), Some(b)) = (module(a), module(b)) else {
        return Value::Null;
    };
    let (a, b) = (section_names(&a), section_names(&b));
    (0..a.len().max(b.len()))
        .find(|&i| a.get(i) != b.get(i))
        .and_then(|i| a.get(i).or(b.get(i)))
        .map_or(Value::Null, |(name, _)| json!(name))
}

fn configured() -> Vec<String> {
    let file = deepbuild().map(|d| d.join("rebuild-hosts.json"));
    let read = file
        .and_then(|f| std::fs::read(f).ok())
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok());
    read.and_then(|v| v["hosts"].as_array().cloned())
        .into_iter()
        .flatten()
        .filter_map(|h| h.as_str().map(str::to_string))
        .collect()
}

struct Judged {
    rank: usize,
    verdict: &'static str,
    failure: Option<Value>,
    ask: Option<String>,
    differs: Option<Value>,
}

fn judged(verdict: &'static str) -> Judged {
    let rank = ["PASS", "INVALID", "BLOCKED", "INCONCLUSIVE", "FAIL"]
        .iter()
        .position(|v| *v == verdict)
        .unwrap_or(0);
    Judged {
        rank,
        verdict,
        failure: None,
        ask: None,
        differs: None,
    }
}

fn blocked(ask: String) -> Judged {
    Judged {
        ask: Some(ask),
        ..judged("BLOCKED")
    }
}

struct Program<'a> {
    key: String,
    item: String,
    role: &'static str,
    named: &'a Value,
    source: &'a Value,
}

fn listed<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    v[key].as_array().into_iter().flatten()
}

fn logic_items(piece: &Value) -> impl Iterator<Item = (&String, &Value)> {
    piece["items"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, i)| i["kind"].as_str().is_some_and(|k| k.starts_with("logic@")))
}

fn provider<'a>(packs: &[&'a Value], gen: &str) -> Option<&'a Value> {
    let (pack, name) = gen.split_once('.')?;
    packs
        .iter()
        .filter(|p| p["name"] == pack)
        .find_map(|p| p["providers"].get(name))
}

fn programs<'a>(piece: &'a Value, call: &'a Value) -> Vec<Program<'a>> {
    let packs: Vec<&Value> = listed(piece, "packs")
        .chain(listed(call, "packs"))
        .collect();
    let mut found: Vec<(String, &'static str, &Value, &Value)> = Vec::new();
    for (id, i) in logic_items(piece) {
        let params = &i["params"];
        let mut add = |role, named: &'a Value, v: &'a Value| {
            found.push((id.clone(), role, named, &v["source"]))
        };
        add("logic", &params["program"], params);
        listed(params, "links").for_each(|l| add("library", &l["asset"], l));
        listed(&params["saves"], "migrate").for_each(|m| add("migration", &m["by"], m));
        let gens = listed(params, "assets")
            .chain(std::iter::once(&params["pages"]["init"]))
            .filter_map(|a| a["gen"].as_str());
        for p in gens.filter_map(|g| provider(&packs, g)) {
            add("provider", &p["program"], p);
            listed(p, "links").for_each(|l| add("library", &l["asset"], l));
        }
    }
    listed(&call["playtest"], "bots")
        .filter(|b| b["logic"].is_object())
        .for_each(|b| {
            found.push((
                "bot".into(),
                "bot",
                &b["logic"]["program"],
                &b["logic"]["source"],
            ))
        });
    let mut seen: Vec<(String, &str)> = Vec::new();
    found
        .into_iter()
        .map(|(item, role, named, source)| {
            let n = seen
                .iter()
                .filter(|(i, r)| *i == item && *r == role)
                .count();
            seen.push((item.clone(), role));
            let key = match (role, n) {
                ("logic", 0) => item.clone(),
                _ => format!("{item}/{role}/{n}"),
            };
            Program {
                key,
                item,
                role,
                named,
                source,
            }
        })
        .collect()
}

fn item(
    p: &Program,
    read: &Value,
    commit: &str,
    hosts: &[String],
    refusals: &mut Vec<Value>,
    passes_sourceless: bool,
) -> Judged {
    let (id, role) = (p.item.as_str(), p.role);
    if p.source.is_null() {
        return match passes_sourceless {
            true => judged("PASS"),
            false => blocked(format!("{id}'s {role} program declares no source: give it source: {{paths, build: {{toolchain, lockfile, target, command}}}}, so logic.provenance can rebuild it")),
        };
    }
    let Some(key) = read["build_key"].as_str() else {
        return blocked(format!(
            "{id}'s {role} build key can't be read at {commit}: {}",
            read["error"].as_str().unwrap_or("no reading")
        ));
    };
    refusals.extend(
        read["old_keys"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|k| json!({"rule": "old_key", "item": id, "role": role, "build_key": k})),
    );
    let under: Vec<&Value> = read["receipts"].as_array().into_iter().flatten().collect();
    let ask_rebuild = |what: String| {
        blocked(format!(
            "{what}: run node scripts/rebuild.mjs on {id}'s {role} program at {commit}"
        ))
    };
    if under.is_empty() {
        return ask_rebuild(format!(
            "no runner has rebuilt {id}'s {role} program under its build key {key}"
        ));
    }
    let modules = modules_of(&under);
    if modules.len() > 1 {
        let differs =
            json!({"item": id, "role": role, "section": read["section"], "modules": modules});
        return Judged {
            differs: Some(differs),
            ..judged("INCONCLUSIVE")
        };
    }
    let (named, rebuilt) = (
        p.named.as_str().unwrap_or_default(),
        modules.first().copied().unwrap_or_default(),
    );
    if named != rebuilt {
        return Judged {
            failure: Some(
                json!({"rule": "hash_mismatch", "item": id, "role": role, "named": named, "rebuilt": rebuilt}),
            ),
            ..judged("FAIL")
        };
    }
    let other = HOSTS
        .iter()
        .filter(|(h, ..)| !hosts.iter().any(|c| c == h))
        .map(|h| h.3)
        .collect::<Vec<_>>();
    if !other.is_empty() {
        return blocked(format!("logic.provenance rebuilds on two hosts and {} isn't configured: add it to ~/.deepbuild/rebuild-hosts.json, then run node scripts/rebuild.mjs", other.join(" and ")));
    }
    let unbuilt = HOSTS.iter().find(|(_, os, arch, _)| {
        !under
            .iter()
            .any(|r| r["host"]["os"] == *os && r["host"]["arch"] == *arch)
    });
    match unbuilt {
        Some(h) => ask_rebuild(format!(
            "{} hasn't rebuilt {id}'s {role} program under its build key {key}",
            h.3
        )),
        None => judged("PASS"),
    }
}

fn modules_of<'a>(receipts: &[&'a Value]) -> Vec<&'a str> {
    let mut modules: Vec<&str> = receipts
        .iter()
        .filter_map(|r| r["module"].as_str())
        .collect();
    modules.sort();
    modules.dedup();
    modules
}

fn read_programs(programs: &[Program], repo: &str, commit: &str) -> Value {
    let store = stored();
    let items: Map<String, Value> = programs
        .iter()
        .filter(|p| !p.source.is_null())
        .map(|p| {
            let read = match build_key(p.source, repo, commit) {
                Err(e) => json!({"error": e}),
                Ok(key) => {
                    let mut old: Vec<&str> = store
                        .iter()
                        .filter(|(k, r)| {
                            *k != key
                                && r["item"] == p.item.as_str()
                                && r["role"] == p.role
                                && r["commit"] == commit
                        })
                        .map(|(k, _)| k.as_str())
                        .collect();
                    old.sort();
                    old.dedup();
                    let under: Vec<&Value> = store.iter().filter(|(k, _)| *k == key).map(|(_, r)| r).collect();
                    let modules = modules_of(&under);
                    let section = match modules[..] {
                        [a, b, ..] => first_differing(a, b),
                        _ => Value::Null,
                    };
                    json!({"build_key": key, "receipts": under, "old_keys": old, "section": section})
                }
            };
            (p.key.clone(), read)
        })
        .collect();
    json!({"commit": commit, "hosts": configured(), "items": items})
}

fn judge_programs(
    programs: &[Program],
    carried: &Value,
    readings: &Value,
    passes_sourceless: bool,
) -> Value {
    let mut refusals: Vec<Value> = carried.as_array().into_iter().flatten()
        .map(|r| json!({"rule": "carried_receipt", "build_key": r["build_key"], "what": "a receipt the claim carries is never evidence: only the runner job writes one"}))
        .collect();
    let commit = readings["commit"].as_str().unwrap_or_default();
    let hosts: Vec<String> = readings["hosts"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|h| h.as_str().map(str::to_string))
        .collect();
    let judged: Vec<Judged> = programs
        .iter()
        .map(|p| {
            item(
                p,
                &readings["items"][p.key.as_str()],
                commit,
                &hosts,
                &mut refusals,
                passes_sourceless,
            )
        })
        .collect();
    let worst = judged
        .iter()
        .map(|j| (j.rank, j.verdict))
        .max()
        .unwrap_or((2, "BLOCKED"));
    let verdict = match (worst.1, refusals.is_empty()) {
        ("PASS", false) => "INVALID",
        (v, _) => v,
    };
    let asks: Vec<&str> = judged.iter().filter_map(|j| j.ask.as_deref()).collect();
    let ask = match (judged.is_empty(), asks.is_empty()) {
        (true, _) => json!("the piece names no program for logic.provenance to rebuild"),
        (_, true) => Value::Null,
        _ => json!(asks.join("; ")),
    };
    json!({"ok": true, "kind": KIND, "verdict": verdict, "failures": judged.iter().filter_map(|j| j.failure.clone()).collect::<Vec<_>>(),
        "refusals": refusals, "ask": ask, "differs": judged.iter().find_map(|j| j.differs.clone())})
}

pub fn readings(piece: &Value, repo: &str, commit: &str) -> Value {
    read_programs(&programs(piece, &Value::Null), repo, commit)
}

pub fn judge(piece: &Value, carried: &Value, readings: &Value, passes_sourceless: bool) -> Value {
    judge_programs(
        &programs(piece, &Value::Null),
        carried,
        readings,
        passes_sourceless,
    )
}

pub fn provenance(line: &Value, passes_sourceless: bool) -> Value {
    let claim = &line["claim"];
    let (Some(repo), Some(commit)) = (claim["repo"].as_str(), claim["commit"].as_str()) else {
        return json!({"ok": false, "code": "bad_input", "what": "claim is {repo, commit, receipts?}"});
    };
    let programs = programs(&line["piece"], line);
    judge_programs(
        &programs,
        &claim["receipts"],
        &read_programs(&programs, repo, commit),
        passes_sourceless,
    )
}
