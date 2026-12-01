//! The agents and tools deep-hook reads (#1893): the `tools` and `agents` members the hub writes into rules.json from
//! the agents' facts, or, in a rules.json without them, the tables compiled in here.

use std::env;

use deep_contracts::Value;

use crate::member;

/// Where a tool's call holds what guards read: a shell command, a path it reads or writes (in pi's form for pi's
/// tools), or a patch whose paths it changes. Each is a dotted field of the payload, `tool_input.file_path`.
#[derive(Clone, Debug, PartialEq)]
pub enum Reads {
    Command(String),
    Path {
        field: String,
        reads: bool,
        pi: bool,
    },
    Patch(String),
}

/// An agent deep-hook treats apart: how a heavy call it lets through with the hub late goes (`rewrite` into its
/// `deep lease` form, or `deny` once with it), or a tool that runs another agent's hooks, known by its variables.
#[derive(Clone, Debug, PartialEq)]
pub enum Agent {
    Late(String),
    Runs { runs: String, env: Vec<String> },
}

/// The tools deep-hook reads when rules.json has no `tools` member: (tool, how, field).
const TOOLS: &[(&str, &str, &str)] = &[
    ("Bash", "command", "tool_input.command"),
    ("Edit", "write", "tool_input.file_path"),
    ("MultiEdit", "write", "tool_input.file_path"),
    ("Write", "write", "tool_input.file_path"),
    ("NotebookEdit", "write", "tool_input.notebook_path"),
    ("apply_patch", "patch", "tool_input.command"),
    ("Read", "read", "tool_input.file_path"),
    ("Grep", "read", "tool_input.path"),
    ("bash", "command", "tool_input.command"),
    ("edit", "pi-write", "tool_input.path"),
    ("write", "pi-write", "tool_input.path"),
    ("read", "pi-read", "tool_input.path"),
    ("grep", "pi-read", "tool_input.path"),
    ("find", "pi-read", "tool_input.path"),
    ("ls", "pi-read", "tool_input.path"),
];

/// The agents deep-hook treats apart when rules.json has no `agents` member. Cursor's CLI and Grok run the hooks in
/// Claude Code's settings file, each setting variables of its own in its hooks' environment (#993).
const AGENTS: &[(&str, &str, &[&str])] = &[
    ("claude-code", "rewrite", &[]),
    ("codex", "deny", &[]),
    (
        "grok",
        "claude-code",
        &["GROK_HOOK_EVENT", "GROK_SESSION_ID"],
    ),
    (
        "cursor",
        "claude-code",
        &["CURSOR_VERSION", "CURSOR_PROJECT_DIR"],
    ),
];

pub fn compiled_tools() -> Vec<(String, Reads)> {
    TOOLS
        .iter()
        .map(|(tool, how, field)| {
            let field = field.to_string();
            let reads = match *how {
                "command" => Reads::Command(field),
                "patch" => Reads::Patch(field),
                how => Reads::Path {
                    field,
                    reads: how.ends_with("read"),
                    pi: how.starts_with("pi-"),
                },
            };
            (tool.to_string(), reads)
        })
        .collect()
}

pub fn compiled_agents() -> Vec<(String, Agent)> {
    AGENTS
        .iter()
        .map(|(name, how, vars)| {
            let agent = match vars {
                [] => Agent::Late(how.to_string()),
                vars => Agent::Runs {
                    runs: how.to_string(),
                    env: vars.iter().map(|v| v.to_string()).collect(),
                },
            };
            (name.to_string(), agent)
        })
        .collect()
}

fn text<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    match member(value, key) {
        Some(Value::String(s)) if !s.is_empty() => Some(s.as_str()),
        _ => None,
    }
}

/// A `tools` member, `{<tool>: {"command": <field>} | {"path": <field>, "reads": <bool>, "agent"?: <facts agent>} |
/// {"patch": <field>}}`; none when it is absent. A tool given in no form this deep-hook reads is left out, so it
/// counts as a tool it doesn't know.
pub fn tools(value: Option<&Value>) -> Result<Option<Vec<(String, Reads)>>, String> {
    let Some(value) = value else {
        return Ok(None);
    };
    let Value::Object(fields) = value else {
        return Err("has a tools member that isn't an object".to_string());
    };
    let read = |entry: &Value| {
        if let Some(field) = text(entry, "command") {
            return Some(Reads::Command(field.to_string()));
        }
        if let Some(field) = text(entry, "patch") {
            return Some(Reads::Patch(field.to_string()));
        }
        Some(Reads::Path {
            field: text(entry, "path")?.to_string(),
            reads: member(entry, "reads") == Some(&Value::Bool(true)),
            pi: text(entry, "agent") == Some("pi"),
        })
    };
    Ok(Some(
        fields
            .iter()
            .filter_map(|(tool, entry)| read(entry).map(|r| (tool.clone(), r)))
            .collect(),
    ))
}

/// An `agents` member, `{<hook agent>: {"late": "rewrite" | "deny"} | {"runs": <hook agent>, "env": [<variable>…]}}`;
/// none when it is absent. An agent given in no form this deep-hook reads is left out.
pub fn agents(value: Option<&Value>) -> Result<Option<Vec<(String, Agent)>>, String> {
    let Some(value) = value else {
        return Ok(None);
    };
    let Value::Object(fields) = value else {
        return Err("has an agents member that isn't an object".to_string());
    };
    let read = |entry: &Value| {
        if let Some(late) = text(entry, "late") {
            return Some(Agent::Late(late.to_string()));
        }
        let Some(Value::Array(vars)) = member(entry, "env") else {
            return None;
        };
        Some(Agent::Runs {
            runs: text(entry, "runs")?.to_string(),
            env: vars
                .iter()
                .filter_map(|v| match v {
                    Value::String(s) if !s.is_empty() => Some(s.clone()),
                    _ => None,
                })
                .collect(),
        })
    };
    Ok(Some(
        fields
            .iter()
            .filter_map(|(name, entry)| read(entry).map(|a| (name.clone(), a)))
            .collect(),
    ))
}

/// The agent a hook comes from: the one its command names, unless the variables of a tool that runs that agent's
/// hooks say it runs it. Claude Code's CLAUDECODE says nothing here: a tool started from a shell inside a Claude Code
/// session inherits it (#993). The hub checks the name against the payload's own fields.
pub fn caller<'a>(agent: &'a str, agents: &'a [(String, Agent)]) -> &'a str {
    agents
        .iter()
        .find(|(_, a)| match a {
            Agent::Runs { runs, env: vars } => {
                runs == agent && vars.iter().any(|v| env::var_os(v).is_some())
            }
            Agent::Late(_) => false,
        })
        .map_or(agent, |(name, _)| name.as_str())
}

/// How a heavy call this agent's hook lets through with the hub late goes: `rewrite`, `deny`, or none.
pub fn late<'a>(agent: &str, agents: &'a [(String, Agent)]) -> Option<&'a str> {
    agents.iter().find_map(|(name, a)| match a {
        Agent::Late(how) if name == agent => Some(how.as_str()),
        _ => None,
    })
}

/// The string at a dotted field of the payload, `tool_input.file_path`.
pub fn field<'a>(payload: &'a Value, path: &str) -> Option<&'a str> {
    let found = path
        .split('.')
        .try_fold(payload, |inner, key| member(inner, key))?;
    match found {
        Value::String(s) => Some(s.as_str()),
        _ => None,
    }
}
