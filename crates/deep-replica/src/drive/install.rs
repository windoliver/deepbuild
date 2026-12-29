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

fn folder(dir: &Value) -> Option<PathBuf> {
    let dir = Path::new(dir.as_str()?);
    (dir.is_absolute() && dir.is_dir()).then(|| dir.to_owned())
}

pub(super) fn placed(args: &Value) -> Result<Vec<(PathBuf, String)>, Fail> {
    let gadgets = match &args["gadgets"] {
        Value::Null => Vec::new(),
        Value::Array(dirs) if dirs.iter().all(|dir| folder(dir).is_some()) => dirs
            .iter()
            .filter_map(folder)
            .map(|dir| (dir, "home".to_owned()))
            .collect(),
        other => {
            return refused(format!(
                "launch.gadgets lists panel packages' absolute folders, not {other}"
            ))
        }
    };
    let panels = match &args["panels"] {
        Value::Null => Vec::new(),
        Value::Array(panels) => panels
            .iter()
            .map(|placed| match (folder(&placed["panel"]), placed["area"].as_str()) {
                (Some(dir), Some(area)) if ["sidebar", "home", "line"].contains(&area) => {
                    Ok((dir, area.to_owned()))
                }
                _ => refused(format!(
                    "launch.panels lists {{panel: an absolute folder, area: sidebar, home or line}}, not {placed}"
                )),
            })
            .collect::<Result<Vec<_>, Fail>>()?,
        other => return refused(format!("launch.panels is a list, not {other}")),
    };
    Ok(gadgets.into_iter().chain(panels).collect())
}

pub(super) fn mount_placed(placed: &[(PathBuf, String)], window: &mut Window, cx: &mut App) {
    let Ok(runtime) = deep_app::new_runtime() else {
        return;
    };
    for (dir, area) in placed {
        match deep_app::mount_panel_unheld(&runtime, dir, window, cx) {
            Ok(view) => deep_app::views::place(area, "panel", view.into()),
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
