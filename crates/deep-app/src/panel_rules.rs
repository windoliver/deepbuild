//! Issue #3233: what `panel@1` holds from revision 2, read off the tree a panel's script builds, never off its source.
//! An element that takes a press has a name; text whose color the panel set clears the look's ink floor on the
//! nearest fill under it, the panel's or the look's; and every press can take keyboard focus, where Enter or Space
//! run it once. A panel whose installer recorded an earlier revision beside its script still loads, and what this
//! revision would refuse in it is a reading.
//!
//! Two things the kit's rules name are not read here yet. A text field's name: a tree carries a field's handle and
//! not its placeholder, so a named field would read nameless. And text on a fill the panel set whose color it left
//! to the app: which ink that is read in is not settled.

use std::path::Path;

use deep_shell::ui::{App, Entity};

pub use deep_panel_runtime::rules::{findings, Finding};

use crate::hosted::{FirstCheck, Hosted};
use crate::panel_tree::Node;

/// The kit's revision: what a panel with no record of an earlier install is held to.
pub const REVISION: u64 = 2;

/// The installer's record of the kit revision a panel was installed against, beside its `main.js`.
pub const RECORD: &str = "panel-kit.json";

/// The kit revision the panel in `dir` is held to: the one its installer recorded there, else the current one.
pub fn held_to(dir: &Path) -> u64 {
    std::fs::read_to_string(dir.join(RECORD))
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .filter(|record| record["slot"] == "panel@1")
        .and_then(|record| record["revision"].as_u64())
        .filter(|revision| *revision >= 1)
        .unwrap_or(REVISION)
}

/// What they find in the tree `view` last showed: nothing where it showed none.
pub fn of_view(view: &Entity<Hosted>, cx: &App) -> Vec<Finding> {
    view.read(cx).tree().map(findings).unwrap_or_default()
}

/// What a panel's first tree must pass to show: the rules, for a panel held to this revision.
pub fn first_tree(dir: &Path) -> FirstCheck {
    if held_to(dir) >= REVISION {
        held
    } else {
        unheld
    }
}

fn held(tree: &Node) -> Result<(), String> {
    match findings(tree).into_iter().next() {
        Some(found) => Err(found.text),
        None => Ok(()),
    }
}

pub fn unheld(_: &Node) -> Result<(), String> {
    Ok(())
}
