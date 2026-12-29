use std::path::{Path, PathBuf};

use deep_shell::ui::{App, Window};
use serde_json::Value;

use super::{refused, Fail};
use crate::kit::Verdict;

pub(super) fn locale(args: &Value) -> Result<String, Fail> {
    match &args["locale"] {
        Value::Null => Ok("en-US".to_owned()),
        Value::String(tag)
            if tag.split('-').enumerate().all(|(i, part)| {
                let n = part.len();
                part.chars().all(|c| c.is_ascii_alphanumeric())
                    && if i == 0 {
                        (2..=3).contains(&n) && part.chars().all(|c| c.is_ascii_alphabetic())
                    } else {
                        (2..=8).contains(&n)
                    }
            }) =>
        {
            Ok(tag.clone())
        }
        other => refused(format!(
            "launch.locale is a language tag such as en-US, not {other}"
        )),
    }
}

pub(super) fn gadgets(args: &Value) -> Result<Vec<PathBuf>, Fail> {
    match &args["gadgets"] {
        Value::Null => Ok(Vec::new()),
        Value::Array(dirs)
            if dirs.iter().all(|dir| {
                dir.as_str()
                    .is_some_and(|dir| Path::new(dir).is_absolute() && Path::new(dir).is_dir())
            }) =>
        {
            Ok(dirs
                .iter()
                .filter_map(Value::as_str)
                .map(PathBuf::from)
                .collect())
        }
        other => refused(format!(
            "launch.gadgets lists panel packages' absolute folders, not {other}"
        )),
    }
}

pub(super) fn mount_gadgets(gadgets: &[PathBuf], window: &mut Window, cx: &mut App) {
    let Ok(runtime) = deep_app::new_runtime() else {
        return;
    };
    for dir in gadgets {
        match deep_app::mount_panel_unheld(&runtime, dir, window, cx) {
            Ok(view) => deep_app::views::place("home", "gadget", view.into()),
            Err(why) => {
                deep_app::installed::failed(&dir.display().to_string(), &format!("{why:#}"), cx)
            }
        }
    }
}

pub(super) fn kit(
    panel: Option<PathBuf>,
    replaces: String,
) -> (Option<Verdict>, Option<PathBuf>, String) {
    let verdict = match (&panel, replaces.as_str()) {
        (Some(dir), "needs-you") => Some(crate::kit::needs_you_view(dir)),
        _ => None,
    };
    match verdict {
        Some(verdict) if !verdict.pass => (Some(verdict), None, String::new()),
        verdict => (verdict, panel, replaces),
    }
}
