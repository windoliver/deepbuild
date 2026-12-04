//! Issue #1425: `@deepbuild/panel`, the one module a panel imports, so a panel never names the toolkit under it.
//!
//! The names it serves are the checked-in catalog's (`panel-catalog.json`): the module's core (a view, an element, the
//! layout helpers, the dock, DeepBuild's canvas), the toolkit components on the catalog, and the data the app serves.
//! gpui-shell resolves the module: a panel's bare `@deepbuild/panel` is a file under its own root, which [`serve`]
//! writes there before each load, re-exporting each name from the toolkit module the catalog says serves it.
//!
//! [`check`] runs at pack check (`panel@1`) and again at load. It refuses a panel that imports a toolkit module, naming
//! the file and line, or names any module some way the check can't read (`docs/adr/0009`); one that uses a name off the
//! catalog, naming the closest name on it; and one that uses a component whose script runs per frame, naming it.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// The specifier a panel imports.
pub const MODULE: &str = "@deepbuild/panel";

/// The toolkit's modules, which a panel never imports.
const TOOLKIT: [&str; 6] = [
    "gpui-kit",
    "gpui",
    "gpui-base",
    "gpui-shell",
    "gpui-component",
    "gpui-fps",
];

/// Where [`serve`] writes the module, under a panel's root: where gpui-shell resolves the bare specifier.
const SERVED: &str = "@deepbuild/panel.js";

/// The entry `mount_page` writes beside a panel's `main.js`; DeepBuild's, not the panel's.
pub(crate) const PAGE_ENTRY: &str = ".deepbuild-page.js";

/// The catalog's `from` for a component DeepBuild writes itself (#1470's menu), and its source.
const MENU_MODULE: &str = "deepbuild-menu";
const MENU: &str = include_str!("../panel-menu.js");

/// The elements a script builds from, which DeepBuild serves itself (#3233) so that one given a focus handle is a
/// tab stop, and their source.
const REACHED: [&str; 3] = ["div", "h_flex", "v_flex"];
const REACH: &str = include_str!("../panel-reach.js");

const SIGNAL_MODULE: &str = "deepbuild-signal";
const SIGNAL: &str = include_str!("../panel-signal.js");

/// The most scripts, and the most folders, the check reads in a panel.
const MAX_SCRIPTS: usize = 256;

struct Catalog {
    /// Each name a panel may import, with the module that serves it (`deepbuild` for the app's data).
    offered: BTreeMap<String, String>,
    /// Each toolkit name not offered, with its reason and, for one whose script runs per frame, the module serving it.
    not_offered: BTreeMap<String, (String, Option<String>)>,
}

fn catalog() -> &'static Catalog {
    static CATALOG: OnceLock<Catalog> = OnceLock::new();
    CATALOG.get_or_init(|| {
        let value: serde_json::Value = serde_json::from_str(include_str!("../panel-catalog.json"))
            .expect("the panel catalog is valid JSON");
        let text = |entry: &serde_json::Value, key: &str| entry[key].as_str().map(str::to_owned);
        let mut offered = BTreeMap::new();
        for entry in value["core"]
            .as_array()
            .into_iter()
            .chain(value["components"].as_array())
            .flatten()
        {
            let name = text(entry, "name").expect("a catalog name");
            offered.insert(name, text(entry, "from").expect("the module serving it"));
        }
        for name in data() {
            offered.insert(name.to_owned(), "deepbuild".to_owned());
        }
        let not_offered = value["not_offered"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|entry| {
                let per_frame = entry["per_frame"].as_bool() == Some(true);
                (
                    text(entry, "name").expect("a not_offered name"),
                    (
                        text(entry, "reason").unwrap_or_default(),
                        per_frame.then(|| text(entry, "from").expect("the module serving it")),
                    ),
                )
            })
            .collect();
        Catalog {
            offered,
            not_offered,
        }
    })
}

/// The data DeepBuild's `deepbuild` host module serves a panel, as plain values.
fn data() -> Vec<&'static str> {
    #[allow(unused_mut)]
    let mut names = vec!["needs_you", "sessions"];
    // #337's recorded quotes left the shipped module with the spike (#1454).
    #[cfg(feature = "spike")]
    names.push("quotes");
    #[cfg(feature = "panel-check")]
    names.extend(["rebuild_count", "fold"]);
    names
}

use crate::plain::planted;

/// The module's source: each name on the catalog re-exported from the toolkit module that serves it. A panel that
/// imports the module whole gets those names and no others. Only #1425's planted pack check, which lets a component
/// whose script runs per frame through, is served those components too.
fn source() -> &'static str {
    static SOURCE: OnceLock<String> = OnceLock::new();
    static PLANTED: OnceLock<String> = OnceLock::new();
    static RELEASE_PLANTED: OnceLock<String> = OnceLock::new();
    if planted("menu-release-always") {
        RELEASE_PLANTED.get_or_init(|| write_source(false, true))
    } else if planted("panel-per-frame-unchecked") {
        PLANTED.get_or_init(|| write_source(true, false))
    } else {
        SOURCE.get_or_init(|| write_source(false, false))
    }
}

fn write_source(per_frame: bool, release_always: bool) -> String {
    let catalog = catalog();
    let mut by_module: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let per_frame = catalog
        .not_offered
        .iter()
        .filter(|_| per_frame)
        .filter_map(|(name, (_, from))| Some((name, from.as_ref()?)));
    for (name, from) in catalog.offered.iter().chain(per_frame) {
        // DeepBuild's own components are written out below, not re-exported.
        if from == MENU_MODULE || from == SIGNAL_MODULE || REACHED.contains(&name.as_str()) {
            continue;
        }
        by_module.entry(from).or_default().push(name);
    }
    let mut source = String::from(
        "// Written by DeepBuild each time it loads this panel (#1425): @deepbuild/panel, the one module a panel imports.\n", // copy-exception: script source
    );
    for (module, names) in by_module {
        source.push_str(&format!(
            "export {{ {} }} from \"{module}\";\n", // copy-exception: script source
            names.join(", ")
        ));
    }
    source.push_str(&MENU.replace(
        "const RELEASE_ALWAYS = false;", // copy-exception: script source
        &format!("const RELEASE_ALWAYS = {release_always};"), // copy-exception: script source
    ));
    source.push_str(SIGNAL);
    source.push_str(REACH);
    source
}

/// Writes the module under `dir`, where gpui-shell resolves `@deepbuild/panel`, unless it's there already.
pub fn serve(dir: &Path) -> std::io::Result<()> {
    let path = dir.join(SERVED);
    let folder = path.parent().expect("the module's folder");
    if std::fs::symlink_metadata(folder).is_ok_and(|meta| meta.is_symlink()) {
        std::fs::remove_file(folder)?;
    }
    let source = source();
    if std::fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_file())
        && std::fs::read_to_string(&path).is_ok_and(|text| text == source)
    {
        return Ok(());
    }
    std::fs::create_dir_all(folder)?;
    let written = folder.join(format!(".panel.js.{}", std::process::id()));
    match std::fs::remove_file(&written) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error),
        _ => {}
    }
    std::io::Write::write_all(
        &mut std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&written)?,
        source.as_bytes(),
    )?;
    std::fs::rename(written, path)
}

/// Checks a panel's scripts: `Err` names the file and line of the first import no panel may make, and why.
pub fn check(dir: &Path) -> Result<(), String> {
    let per_frame_checked = !planted("panel-per-frame-unchecked");
    for path in scripts(dir)? {
        let file = path
            .strip_prefix(dir)
            .unwrap_or(&path)
            .display()
            .to_string();
        let source = std::fs::read_to_string(&path).map_err(|error| format!("{file}: {error}"))?;
        for import in imports(&source) {
            let at = format!("{file}:{}", import.line);
            let specifier = match &import.specifier {
                Ok(specifier) => specifier.as_str(),
                Err(Unread::Spelled) => {
                    return Err(format!(
                        "{at} names the module it imports some other way than one plain string, so the check can't read it; a panel imports only \"{MODULE}\" and its own files, each named by one plain string"
                    ));
                }
                Err(Unread::Character) => {
                    return Err(format!(
                        "{at} has code the check can't read for certain: a character past ASCII, a `\\` or a control character outside a string or comment, or a string no quote closes; a panel's imports are read only from plain code"
                    ));
                }
                Err(Unread::Slash) => {
                    return Err(format!(
                        "{at} has a `/` that reads as either a division or a regex literal, and the two readings see different imports, so the check can't read them; write it so it reads only one way"
                    ));
                }
                Err(Unread::SecondFrom) => {
                    return Err(format!(
                        "{at} has a second `from` and string after one `import` or `export`, so the check can't read which module the statement names; an import names one module"
                    ));
                }
            };
            if TOOLKIT.contains(&specifier) {
                return Err(format!(
                    "{at} imports \"{specifier}\", the toolkit under DeepBuild's module; a panel imports only \"{MODULE}\""
                ));
            }
            let plain_name = specifier
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'/' | b'-'));
            if specifier != MODULE && !(plain_name && script(specifier)) {
                return Err(format!(
                    "{at} imports \"{specifier}\", which is neither \"{MODULE}\" nor a `.js` or `.mjs` script of its own named in letters, digits, `.`, `_`, `-` and `/`, so the check doesn't read it; a panel imports only \"{MODULE}\" and its own scripts"
                ));
            }
            if specifier != MODULE {
                continue;
            }
            // A panel that takes the module whole gets only what it serves, the catalog's names.
            for name in import.names.unwrap_or_default() {
                refuse_name(&at, &name, per_frame_checked)?;
            }
        }
    }
    Ok(())
}

/// A name a panel imports from the module: `Err` unless it's on the catalog.
fn refuse_name(at: &str, name: &str, per_frame_checked: bool) -> Result<(), String> {
    let catalog = catalog();
    if catalog.offered.contains_key(name) {
        return Ok(());
    }
    match catalog.not_offered.get(name) {
        Some((reason, Some(_))) if per_frame_checked => Err(format!(
            "{at} uses `{name}`, whose script runs per frame, so it is not offered: {reason}"
        )),
        Some((_, Some(_))) => Ok(()),
        not_offered => {
            let closest = catalog
                .offered
                .keys()
                .min_by_key(|offered| distance(name, offered))
                .expect("the catalog offers names");
            let why = not_offered
                .map(|(reason, _)| format!(" {reason}"))
                .unwrap_or_default();
            Err(format!(
                "{at} uses `{name}`, which is not on the panel catalog.{why} The closest name on it is `{closest}`"
            ))
        }
    }
}

pub(crate) fn scripts(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let mut found = Vec::new();
    let mut open = vec![dir.to_path_buf()];
    let mut folders = 0;
    let name = |path: &Path| match path.strip_prefix(dir).unwrap_or(path).display().to_string() {
        name if name.is_empty() => ".".to_owned(),
        name => name,
    };
    while let Some(folder) = open.pop() {
        folders += 1;
        let entries = std::fs::read_dir(&folder).map_err(|error| {
            format!(
                "{}: {error}, so the check can't read the panel",
                name(&folder)
            )
        })?;
        let mut paths = Vec::new();
        for entry in entries {
            paths.push(
                entry
                    .map_err(|error| {
                        format!(
                            "{}: {error}, so the check can't read the panel",
                            name(&folder)
                        )
                    })?
                    .path(),
            );
        }
        paths.sort();
        for path in paths {
            if !path.file_name().is_some_and(|name| name.is_ascii()) {
                return Err(format!(
                    "{}: its name holds a character past ASCII, so the check can't read the panel",
                    name(&path)
                ));
            }
            if name(&path).eq_ignore_ascii_case(MODULE) {
                return Err(format!(
                    "{}: it would load in place of the \"{MODULE}\" DeepBuild serves, so the check can't read the panel",
                    name(&path)
                ));
            }
            let kind = std::fs::metadata(&path)
                .map_err(|error| {
                    format!(
                        "{}: {error}, so the check can't read the panel",
                        name(&path)
                    )
                })?
                .file_type();
            if kind.is_dir() {
                open.push(path);
            } else if !kind.is_file() {
                return Err(format!(
                    "{}: it is neither a file nor a folder, so the check can't read the panel",
                    name(&path)
                ));
            } else if script(&path.to_string_lossy()) && path != dir.join(SERVED) {
                found.push(path);
            }
        }
        if found.len() > MAX_SCRIPTS || folders > MAX_SCRIPTS {
            return Err(format!(
                "the panel holds more than {MAX_SCRIPTS} scripts or folders, more than the check reads"
            ));
        }
    }
    found.sort();
    Ok(found)
}

fn script(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    name.ends_with(".js") || name.ends_with(".mjs")
}

/// One import a script makes: its specifier, its line, and for a statement the names it takes, or `None` when it
/// takes the module whole (a namespace, `export *` or a dynamic import).
#[derive(Debug, PartialEq)]
struct Import {
    specifier: Result<String, Unread>,
    line: usize,
    names: Option<Vec<String>>,
}

#[derive(Debug, PartialEq)]
enum Unread {
    Spelled,
    Slash,
    Character,
    SecondFrom,
}

fn imports(source: &str) -> Vec<Import> {
    let Scan {
        code,
        strings,
        templates,
        calls,
        unread,
    } = scan(source);
    let bytes = source.as_bytes();
    let mut ends = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        match terminator(bytes, at) {
            0 => at += 1,
            length => {
                at += length;
                ends.push(at);
            }
        }
    }
    let line = |at: usize| 1 + ends.partition_point(|&end| end <= at);
    let called: std::collections::BTreeSet<usize> = calls.iter().map(|&(at, _)| at).collect();
    let mut solid_end = vec![0; code.len() + 1];
    let mut last = 0;
    for (at, character) in code.char_indices() {
        solid_end[at] = last;
        if !character.is_whitespace() {
            last = at + character.len_utf8();
        }
    }
    solid_end[code.len()] = last;
    let mut statement_ends: Vec<usize> = ["import", "export"]
        .into_iter()
        .flat_map(|word| {
            code.match_indices(word)
                .filter(|&(at, _)| {
                    !code[..at].chars().next_back().is_some_and(ident)
                        && !code[at + word.len()..].chars().next().is_some_and(ident)
                })
                .map(move |(at, _)| at + word.len())
        })
        .collect();
    statement_ends.sort_unstable();
    let statement = |head: &str| {
        let count = statement_ends.partition_point(|&end| end <= head.len());
        count.checked_sub(1).map(|last| statement_ends[last])
    };
    let mut taken = std::collections::BTreeSet::new();
    let mut found: Vec<(usize, Import)> = Vec::new();
    for &(start, end) in &strings {
        let before = &code[..solid_end[start]];
        let text = &source[start + 1..end - 1];
        let specifier = if text.contains('\\') || text.contains(|c: char| c.is_ascii_control()) {
            Err(Unread::Spelled)
        } else {
            Ok(text.to_owned())
        };
        let names = if let Some(head) = keyword_end(before, "from") {
            let Some(statement) = statement(head) else {
                continue;
            };
            if !taken.insert(statement) {
                found.push((
                    start,
                    Import {
                        specifier: Err(Unread::SecondFrom),
                        line: line(start),
                        names: None,
                    },
                ));
                continue;
            }
            named(&head[statement..])
        } else if keyword_end(before, "import").is_some() {
            Some(Vec::new())
        } else if before.ends_with('(') {
            let call = &code[..solid_end[before.len() - 1]];
            let word = ["import", "require"]
                .into_iter()
                .find(|word| keyword_end(call, word).is_some());
            if !word.is_some_and(|word| called.contains(&(call.len() - word.len()))) {
                continue;
            }
            None
        } else {
            continue;
        };
        found.push((
            start,
            Import {
                specifier,
                line: line(start),
                names,
            },
        ));
    }
    let refused = |at: usize, why: Unread| Import {
        specifier: Err(why),
        line: line(at),
        names: None,
    };
    for &start in &templates {
        let before = &code[..solid_end[start]];
        let named_here = keyword_end(before, "from").is_some_and(|head| statement(head).is_some())
            || keyword_end(before, "import").is_some();
        if named_here {
            found.push((start, refused(start, Unread::Spelled)));
        }
    }
    let starts: BTreeMap<usize, usize> = strings.iter().copied().collect();
    let template_starts: std::collections::BTreeSet<usize> = templates.iter().copied().collect();
    let bytes = code.as_bytes();
    let token = |mut at: usize| {
        while bytes.get(at).is_some_and(|&b| space(b) || line_end(b))
            && !starts.contains_key(&at)
            && !template_starts.contains(&at)
        {
            at += 1;
        }
        at
    };
    let mut closes = BTreeMap::new();
    let mut open = Vec::new();
    for (at, &byte) in bytes.iter().enumerate() {
        match byte {
            b'(' => open.push(at),
            b')' => {
                if let Some(start) = open.pop() {
                    closes.insert(start, at);
                }
            }
            _ => {}
        }
    }
    for (at, word) in calls {
        let end = at + word.len();
        let after = token(end);
        let argument = match bytes.get(after) {
            Some(b'(') => token(after + 1),
            _ if word == "require" && template_starts.contains(&after) => after,
            _ => continue,
        };
        if bytes.get(after) == Some(&b'(')
            && closes
                .get(&after)
                .is_some_and(|&close| method(&code[..at], bytes, source.as_bytes(), close))
        {
            continue;
        }
        let plain = starts
            .get(&argument)
            .is_some_and(|&close| matches!(bytes.get(token(close)), Some(b')' | b',')));
        if !plain {
            found.push((at, refused(at, Unread::Spelled)));
        }
    }
    if let Some((at, why)) = unread {
        found.push((at, refused(at, why)));
    }
    found.sort_by_key(|(at, _)| *at);
    found.into_iter().map(|(_, import)| import).collect()
}

fn method(before: &str, code: &[u8], source: &[u8], close: usize) -> bool {
    let before = before.trim_end();
    let name_place = before.ends_with(['{', '}', ';', ',', '*'])
        || ["static", "get", "set", "async"]
            .iter()
            .any(|word| keyword_end(before, word).is_some());
    if !name_place {
        return false;
    }
    let mut at = close + 1;
    while source.get(at).is_some_and(|&b| space(b)) {
        at += 1;
    }
    source.get(at) == Some(&b'{') && code.get(at) == Some(&b'{')
}

/// The names an import clause takes by name (`{ A, B as C }` gives A and B), or `None` when it takes more.
fn named(clause: &str) -> Option<Vec<String>> {
    let clause = clause.trim();
    let inner = clause.strip_prefix('{')?.strip_suffix('}')?;
    Some(
        inner
            .split(',')
            .filter_map(|name| name.split_whitespace().next().map(str::to_owned))
            .collect(),
    )
}

fn space(byte: u8) -> bool {
    matches!(byte, b' ' | b'\t' | 0x0b | 0x0c)
}

fn line_end(byte: u8) -> bool {
    matches!(byte, b'\n' | b'\r')
}

fn terminator(bytes: &[u8], at: usize) -> usize {
    match bytes[at..] {
        [b'\r', b'\n', ..] => 2,
        [b'\n' | b'\r', ..] => 1,
        [0xe2, 0x80, 0xa8 | 0xa9, ..] => 3,
        _ => 0,
    }
}

struct Scan {
    code: String,
    strings: Vec<(usize, usize)>,
    templates: Vec<usize>,
    calls: Vec<(usize, &'static str)>,
    unread: Option<(usize, Unread)>,
}

#[derive(Clone, Copy, PartialEq)]
enum Before {
    Value,
    Operator,
    Either,
}

const EXPRESSION_KEYWORDS: [&str; 13] = [
    "return",
    "typeof",
    "instanceof",
    "in",
    "new",
    "delete",
    "void",
    "throw",
    "case",
    "do",
    "else",
    "extends",
    "default",
];

fn scan(source: &str) -> Scan {
    let bytes = source.as_bytes();
    let mut code = bytes.to_vec();
    let mut strings = Vec::new();
    let mut templates = Vec::new();
    let mut calls = Vec::new();
    let mut parens: Vec<bool> = Vec::new();
    let mut braces: Vec<bool> = Vec::new();
    let mut before = Before::Operator;
    let mut words: [&str; 2] = ["", ""];
    let mut after_dot = false;
    let mut new_line = false;
    let mut unclosed = std::collections::HashSet::new();
    let blank = |code: &mut Vec<u8>, from: usize, to: usize| {
        for byte in &mut code[from..to] {
            if *byte != b'\n' {
                *byte = b' ';
            }
        }
    };
    let done = |code: Vec<u8>, strings, templates, calls, unread| Scan {
        code: String::from_utf8(code).expect("blanking keeps UTF-8"),
        strings,
        templates,
        calls,
        unread,
    };
    let mut at = if source.starts_with('\u{feff}') { 3 } else { 0 };
    blank(&mut code, 0, at);
    if source[at..].starts_with("#!") {
        at = (at..bytes.len())
            .find(|&at| terminator(bytes, at) > 0)
            .unwrap_or(bytes.len());
        blank(&mut code, 0, at);
    }
    while at < bytes.len() {
        let byte = bytes[at];
        let next = bytes.get(at + 1).copied();
        let (last_words, dotted, was_new_line) = (words, after_dot, new_line);
        words = [last_words[1], ""];
        after_dot = false;
        new_line = false;
        let keep = |line: bool| (last_words, dotted, was_new_line || line);
        match byte {
            b'/' if next == Some(b'/') => {
                let end = (at..bytes.len())
                    .find(|&at| terminator(bytes, at) > 0)
                    .unwrap_or(bytes.len());
                blank(&mut code, at, end);
                at = end;
                (words, after_dot, new_line) = keep(false);
            }
            b'/' if next == Some(b'*') => {
                let end = source[at + 2..]
                    .find("*/")
                    .map_or(bytes.len(), |end| at + 2 + end + 2);
                let line = (at..end).any(|at| terminator(bytes, at) > 0);
                blank(&mut code, at, end);
                at = end;
                (words, after_dot, new_line) = keep(line);
            }
            b'/' => {
                let reading = if before == Before::Value && was_new_line {
                    Before::Either
                } else {
                    before
                };
                let regex = if reading == Before::Value {
                    None
                } else {
                    regex_end(bytes, at, &mut unclosed)
                };
                let starts_regex = match reading {
                    Before::Value => false,
                    Before::Operator => true,
                    Before::Either => {
                        let Some(end) = regex else {
                            before = Before::Operator;
                            at += 1;
                            continue;
                        };
                        let body = &source[at..end];
                        let close = body.rfind('/').map_or(end, |slash| at + slash + 1);
                        let inner = source[at + 1..close - 1].trim_end_matches([' ', '\t']);
                        let last = inner.rsplit(|c: char| !ident(c)).next().unwrap_or("");
                        let ends_in_value = inner.ends_with(ident)
                            && !EXPRESSION_KEYWORDS.contains(&last)
                            && !matches!(last, "of" | "yield" | "await")
                            || inner.ends_with("++")
                            || inner.ends_with("--");
                        if !ends_in_value
                            || body.contains(['"', '\'', '`', '{', '}', '(', ')', '[', ']', '*'])
                            || body
                                .get(1..close - at - 1)
                                .is_some_and(|inner| inner.contains('/'))
                            || body.contains("import")
                            || body.contains("require")
                            || matches!(bytes.get(close), Some(b'*' | b'/'))
                            || bytes[end..].iter().find(|&&b| !space(b) && !line_end(b))
                                == Some(&b'/')
                        {
                            return done(
                                code,
                                strings,
                                templates,
                                calls,
                                Some((at, Unread::Slash)),
                            );
                        }
                        true
                    }
                };
                match regex.filter(|_| starts_regex) {
                    Some(end) => {
                        blank(&mut code, at, end);
                        before = Before::Value;
                        at = end;
                    }
                    None => {
                        before = Before::Operator;
                        at += 1;
                    }
                }
            }
            b'"' | b'\'' => {
                let start = at;
                at += 1;
                let mut closed = false;
                while at < bytes.len() {
                    if bytes[at] == byte {
                        closed = true;
                        break;
                    }
                    if line_end(bytes[at]) {
                        break;
                    }
                    if bytes[at] == b'\\' {
                        at += 1 + terminator(bytes, at + 1).max(1);
                    } else {
                        at += 1;
                    }
                }
                let end = (at + 1).min(bytes.len());
                if !closed {
                    return done(
                        code,
                        strings,
                        templates,
                        calls,
                        Some((start, Unread::Character)),
                    );
                }
                blank(&mut code, start, end);
                strings.push((start, end));
                at = end;
                before = Before::Value;
            }
            b'`' => {
                templates.push(at);
                at = template_text(bytes, &mut code, at + 1, at, &mut braces);
                before = if code_resumed(bytes, at) {
                    Before::Operator
                } else {
                    Before::Value
                };
            }
            b'}' if braces.last() == Some(&true) => {
                braces.pop();
                at = template_text(bytes, &mut code, at + 1, at, &mut braces);
                before = if code_resumed(bytes, at) {
                    Before::Operator
                } else {
                    Before::Value
                };
            }
            b'{' => {
                braces.push(false);
                before = Before::Operator;
                at += 1;
            }
            b'}' => {
                braces.pop();
                before = Before::Either;
                at += 1;
            }
            b'(' => {
                let head = matches!(last_words[1], "if" | "for" | "while" | "with")
                    || last_words == ["for", "await"];
                parens.push(head);
                before = Before::Operator;
                at += 1;
            }
            b')' => {
                before = if parens.pop() == Some(true) {
                    Before::Operator
                } else {
                    Before::Value
                };
                at += 1;
            }
            b']' => {
                before = Before::Value;
                at += 1;
            }
            b'+' | b'-' if next == Some(byte) => {
                before = match before {
                    Before::Value if !was_new_line => Before::Value,
                    Before::Either => Before::Either,
                    _ => Before::Operator,
                };
                at += 2;
            }
            b'.' if bytes[at..].starts_with(b"...") => {
                before = Before::Operator;
                at += 3;
            }
            _ if space(byte) || line_end(byte) => {
                at += 1;
                (words, after_dot, new_line) = keep(line_end(byte));
            }
            _ if byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$' | b'#') => {
                let start = at;
                let number = byte.is_ascii_digit();
                at += 1;
                while at < bytes.len()
                    && (bytes[at].is_ascii_alphanumeric()
                        || matches!(bytes[at], b'_' | b'$')
                        || (number
                            && bytes[at] == b'.'
                            && bytes[start..at]
                                .iter()
                                .all(|&b| b.is_ascii_digit() || b == b'_')))
                {
                    at += 1;
                }
                let word = &source[start..at];
                let property = dotted;
                if !dotted {
                    if let Some(call) = ["import", "require"].into_iter().find(|w| *w == word) {
                        if last_words[1] != "function" {
                            calls.push((start, call));
                        }
                    }
                }
                words = [last_words[1], if dotted { "" } else { word }];
                before = if property {
                    Before::Value
                } else if EXPRESSION_KEYWORDS.contains(&word) {
                    Before::Operator
                } else if matches!(word, "of" | "yield" | "await") {
                    Before::Either
                } else {
                    Before::Value
                };
            }
            _ if byte >= 0x80 || byte == b'\\' || byte < 0x20 => {
                return done(
                    code,
                    strings,
                    templates,
                    calls,
                    Some((at, Unread::Character)),
                );
            }
            _ => {
                after_dot = byte == b'.';
                before = Before::Operator;
                at += 1;
            }
        }
    }
    done(code, strings, templates, calls, None)
}

fn regex_end(
    bytes: &[u8],
    at: usize,
    unclosed: &mut std::collections::HashSet<(usize, bool)>,
) -> Option<usize> {
    let mut class = false;
    let mut end = at + 1;
    let mut passed = Vec::new();
    loop {
        if end >= bytes.len() || terminator(bytes, end) > 0 || unclosed.contains(&(end, class)) {
            unclosed.extend(passed);
            return None;
        }
        passed.push((end, class));
        match bytes[end] {
            b'\\' => {
                end += 1;
                if end < bytes.len() && terminator(bytes, end) > 0 {
                    unclosed.extend(passed);
                    return None;
                }
            }
            b'[' => class = true,
            b']' => class = false,
            b'/' if !class => break,
            _ => {}
        }
        end += 1;
    }
    end += 1;
    while bytes
        .get(end)
        .is_some_and(|b| b.is_ascii_alphanumeric() || *b == b'_' || *b == b'$')
    {
        end += 1;
    }
    Some(end)
}

fn template_text(
    bytes: &[u8],
    code: &mut [u8],
    mut at: usize,
    opened: usize,
    braces: &mut Vec<bool>,
) -> usize {
    while at < bytes.len() {
        match bytes[at] {
            b'\\' => at += 2,
            b'`' => {
                at += 1;
                break;
            }
            b'$' if bytes.get(at + 1) == Some(&b'{') => {
                braces.push(true);
                at += 2;
                break;
            }
            _ => at += 1,
        }
    }
    let at = at.min(bytes.len());
    for byte in &mut code[opened..at] {
        if *byte != b'\n' {
            *byte = b' ';
        }
    }
    at
}

fn code_resumed(bytes: &[u8], at: usize) -> bool {
    at >= 2 && &bytes[at - 2..at] == b"${"
}

fn ident(c: char) -> bool {
    c.is_alphanumeric() || c == '_' || c == '$'
}

/// When `text` ends with `word` as a whole word, what comes before it.
fn keyword_end<'a>(text: &'a str, word: &str) -> Option<&'a str> {
    let head = text.strip_suffix(word)?;
    (!head.chars().next_back().is_some_and(ident)).then_some(head)
}

/// Edit distance, to name the catalog name a misspelt one is closest to.
fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut diagonal = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let next = (diagonal + usize::from(ca != *cb))
                .min(row[j] + 1)
                .min(row[j + 1] + 1);
            diagonal = row[j + 1];
            row[j + 1] = next;
        }
    }
    row[b.len()]
}

#[cfg(test)]
mod tests;
