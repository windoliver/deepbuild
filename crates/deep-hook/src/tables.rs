use std::env;

use deep_contracts::{parse, Value};

use crate::{member, tool_paths};

const COMPILED: &str = include_str!("tables.json");

#[derive(Clone, PartialEq)]
pub enum Tool {
    Command(String),
    Path { at: String, reads: bool, pi: bool },
    Patch(String),
}

#[derive(Clone, Copy, PartialEq)]
pub enum Late {
    Rewrite,
    Deny,
}

#[derive(Clone)]
enum Agent {
    Late(Late),
    Runs { agent: String, env: Vec<String> },
}

#[derive(Clone)]
pub struct Tables {
    tools: Vec<(String, Tool)>,
    agents: Vec<(String, Agent)>,
}

impl Default for Tables {
    fn default() -> Self {
        let compiled = parse(COMPILED).expect("tables.json is JSON");
        Tables {
            tools: tools(member(&compiled, "tools")).expect("tables.json holds tools"),
            agents: agents(member(&compiled, "agents")).expect("tables.json holds agents"),
        }
    }
}

impl Tables {
    pub fn read(rules: &Value) -> Result<Tables, String> {
        let mut tables = Tables::default();
        if let Some(listed) = member(rules, "tools") {
            tables.tools = tools(Some(listed))?;
        }
        if let Some(listed) = member(rules, "agents") {
            tables.agents = agents(Some(listed))?;
        }
        Ok(tables)
    }

    pub fn caller(&self, agent: &str) -> String {
        self.agents
            .iter()
            .find(|(_, a)| {
                matches!(a, Agent::Runs { agent: runs, env: vars }
                    if runs == agent && vars.iter().any(|v| env::var_os(v).is_some()))
            })
            .map_or(agent, |(name, _)| name)
            .to_string()
    }

    pub fn late(&self, agent: &str) -> Option<Late> {
        self.agents.iter().find_map(|(name, a)| match a {
            Agent::Late(late) if name == agent => Some(*late),
            _ => None,
        })
    }

    pub fn tool(&self, tool: &str) -> Option<&Tool> {
        self.tools.iter().find(|(t, _)| t == tool).map(|(_, t)| t)
    }

    pub fn command<'a>(&self, tool: &str, payload: &'a Value) -> Option<&'a str> {
        match self.tool(tool)? {
            Tool::Command(at) => text(payload, at),
            _ => None,
        }
    }

    pub fn reads(&self, tool: &str, payload: &Value) -> (Option<String>, Vec<String>, bool) {
        match self.tool(tool) {
            Some(Tool::Command(at)) => (text(payload, at).map(str::to_string), Vec::new(), false),
            Some(Tool::Path { at, reads, pi }) => (
                None,
                text(payload, at)
                    .map(|p| match pi {
                        true => tool_paths::pi_path(p),
                        false => p.to_string(),
                    })
                    .into_iter()
                    .collect(),
                *reads,
            ),
            Some(Tool::Patch(at)) => (
                None,
                text(payload, at)
                    .map(crate::matcher::patched)
                    .unwrap_or_default(),
                false,
            ),
            None => (None, Vec::new(), false),
        }
    }
}

fn text<'a>(payload: &'a Value, at: &str) -> Option<&'a str> {
    match at.split('.').try_fold(payload, |v, key| member(v, key))? {
        Value::String(text) => Some(text),
        _ => None,
    }
}

fn fields(value: Option<&Value>, what: &str) -> Result<Vec<(String, Value)>, String> {
    match value {
        Some(Value::Object(fields)) => Ok(fields.clone()),
        _ => Err(format!("has a {what} member that isn't an object")),
    }
}

fn tools(value: Option<&Value>) -> Result<Vec<(String, Tool)>, String> {
    fields(value, "tools")?
        .into_iter()
        .map(|(name, entry)| {
            let field = |key: &str| match member(&entry, key) {
                Some(Value::String(at)) => Some(at.clone()),
                _ => None,
            };
            let tool = match (field("command"), field("path"), field("patch")) {
                (Some(at), None, None) => Some(Tool::Command(at)),
                (None, Some(at), None) => match member(&entry, "reads") {
                    Some(Value::Bool(reads)) => Some(Tool::Path {
                        at,
                        reads: *reads,
                        pi: field("agent").as_deref() == Some("pi"),
                    }),
                    _ => None,
                },
                (None, None, Some(at)) => Some(Tool::Patch(at)),
                _ => None,
            };
            tool.map(|tool| (name.clone(), tool))
                .ok_or_else(|| format!("has a tools entry for {name} that deep-hook can't read"))
        })
        .collect()
}

fn agents(value: Option<&Value>) -> Result<Vec<(String, Agent)>, String> {
    fields(value, "agents")?
        .into_iter()
        .map(|(name, entry)| {
            let agent = match (
                member(&entry, "late"),
                member(&entry, "runs"),
                member(&entry, "env"),
            ) {
                (Some(Value::String(late)), None, None) => match late.as_str() {
                    "rewrite" => Some(Agent::Late(Late::Rewrite)),
                    "deny" => Some(Agent::Late(Late::Deny)),
                    _ => None,
                },
                (None, Some(Value::String(runs)), Some(Value::Array(vars))) => vars
                    .iter()
                    .map(|v| match v {
                        Value::String(var) => Some(var.clone()),
                        _ => None,
                    })
                    .collect::<Option<Vec<String>>>()
                    .map(|env| Agent::Runs {
                        agent: runs.clone(),
                        env,
                    }),
                _ => None,
            };
            agent
                .map(|agent| (name.clone(), agent))
                .ok_or_else(|| format!("has an agents entry for {name} that deep-hook can't read"))
        })
        .collect()
}
