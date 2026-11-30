use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Instant;

use deep_contracts::{parse, Value};

use crate::{
    call, covered, denials, heavy_call, heavy_field, hub_plant, hub_said_hello, member, met,
    quoted, read_fields, rules, set_cwd, PUT_BACK, REMOVED,
};

pub(crate) fn matching() -> ExitCode {
    let mut out = io::stdout().lock();
    for input in io::stdin().lock().lines() {
        let Ok(input) = input else { break };
        let parsed = parse(&input).ok();
        if let Some(Value::String(cwd)) = parsed.as_ref().and_then(|p| member(p, "cwd")) {
            set_cwd(PathBuf::from(cwd));
        }
        let rules = match rules() {
            Err(why)
                if why == REMOVED
                    && parsed.is_some()
                    && hub_said_hello(Instant::now() + PUT_BACK) =>
            {
                rules()
            }
            read => read,
        };
        let reply = match rules {
            _ if parsed.is_none() => "{\"unread\":true,\"matched\":[],\"denials\":[]}".to_string(),
            Err(why) => format!(
                "{{\"matched\":[],\"rules_unread\":true,\"denials\":[{}]}}",
                quoted(&format!(
                    "DeepBuild blocked this: ~/.deepbuild/rules.json {why}, so its guards can't be checked. Fix that file, then retry."
                ))
            ),
            Ok(rules) => {
                let called = parsed.as_ref().and_then(|p| call(p, &rules.classes));
                let matched = met(&rules.guards, called.as_ref());
                let names = matched
                    .iter()
                    .map(|(g, _)| quoted(&g.name))
                    .collect::<Vec<_>>()
                    .join(",");
                let denied = denials(&matched, covered(called.as_ref(), &rules))
                    .iter()
                    .map(|d| quoted(d))
                    .collect::<Vec<_>>()
                    .join(",");
                // The heavy entry the call matched (#1854), for the pi package to send the hub as deep-hook's request does.
                let heavy = parsed
                    .as_ref()
                    .and_then(|p| heavy_call(p, called.as_ref(), hub_plant().as_deref()));
                format!(
                    "{{\"matched\":[{names}]{}{},\"denials\":[{denied}]}}",
                    read_fields(called.as_ref(), &matched),
                    heavy_field(heavy.as_ref())
                )
            }
        };
        if writeln!(out, "{reply}").and_then(|()| out.flush()).is_err() {
            break;
        }
    }
    ExitCode::SUCCESS
}
