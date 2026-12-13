//! Issue #629: bound values on a run's assertions, on a session's return card and in a panel
//! (technical design: Bound value in panels). Each reads the value its run's report recorded for
//! one assertion, `run:<id>#<assertion>` with `select: expected | received`, resolved natively by
//! the app from the run's record entry, never from what an agent said about the run.

#[cfg(feature = "fixtures")]
use std::cell::RefCell;

use deep_canvas_marks::runs::{self, Assertion};
use serde_json::Value;

/// Where a bound value draws.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Surface {
    /// The session's return card.
    Card,
    /// A panel in the window.
    Panel,
}

impl Surface {
    pub fn name(self) -> &'static str {
        match self {
            Surface::Card => "card",
            Surface::Panel => "panel",
        }
    }
}

/// A run in the record: its handle, its check, and the tests its tool's report names.
#[derive(Clone, Debug)]
pub struct Run {
    pub run: String,
    pub check: String,
    pub assertions: Vec<Assertion>,
}

/// A bound value as a frame draws it: its text, or why it reads missing.
#[derive(Clone, Debug, PartialEq)]
pub struct Shown {
    pub surface: Surface,
    pub id: String,
    /// The run's check and the assertion the value comes from.
    pub from: String,
    pub text: String,
    pub missing: Option<Value>,
}

impl Shown {
    /// The accessibility name its node carries, which the replica finds it by.
    pub fn name(&self) -> String {
        let key = match self.surface {
            Surface::Card => "bound.card_named",
            Surface::Panel => "bound.panel_named",
        };
        crate::copy::fill(key, &[&self.id, &self.text])
    }
}

impl Run {
    /// A run of `check` recorded from its tool's report, as the hub records it; `None` for a
    /// report that isn't that tool's JSON report.
    pub fn from_report(run: String, check: String, tool: &str, report: &[u8]) -> Option<Run> {
        Some(Run {
            run,
            check,
            assertions: runs::assertions(tool, report)?,
        })
    }
}

#[cfg(feature = "fixtures")]
thread_local! {
    // cache: entries one per bind the replica last set, bytes those binds' shown values
    static BOUND: RefCell<Vec<Shown>> = const { RefCell::new(Vec::new()) };
    /// How many times the values changed: the views observe it through the record's entity (#1546).
    static REVISION: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

/// Resolves each bind against the runs and keeps what the views draw. `None` for a bind that
/// isn't one: its source not a run's assertion, its select neither value, or its format refused. A replica's door,
/// in no shipped build (#1457).
#[cfg(feature = "fixtures")]
pub fn set(runs: &[Run], binds: &[(Surface, String, Value)]) -> Option<()> {
    let shown = binds
        .iter()
        .map(|(surface, id, bind)| resolve(runs, *surface, id, bind))
        .collect::<Option<Vec<_>>>()?;
    // A reading equal to what's shown moves nothing, so no view draws for it (#1482).
    if BOUND.with(|cell| *cell.borrow() != shown) {
        BOUND.with(|cell| *cell.borrow_mut() = shown);
        REVISION.with(|revision| revision.set(revision.get() + 1));
    }
    Some(())
}

/// How many times the values changed: never, in a build without the replica's door.
#[cfg(not(feature = "fixtures"))]
pub fn revision() -> u64 {
    0
}

/// How many times the values changed.
#[cfg(feature = "fixtures")]
pub fn revision() -> u64 {
    REVISION.with(std::cell::Cell::get)
}

/// What the views draw on `surface`: nothing in a build without the replica's door.
#[cfg(not(feature = "fixtures"))]
pub fn on(_: Surface) -> Vec<Shown> {
    Vec::new()
}

/// What the views draw on `surface`.
#[cfg(feature = "fixtures")]
pub fn on(surface: Surface) -> Vec<Shown> {
    BOUND.with(|cell| {
        cell.borrow()
            .iter()
            .filter(|b| b.surface == surface)
            .cloned()
            .collect()
    })
}

/// Reads a bound values' file, `{"runs": [{run, check, tool, report}], "card": [{id, bind}], "panel": [{id, bind}]}`,
/// and keeps what it binds: `deep-replica --bound` and, in the `test-bound` build, the app's `DEEP_APP_TEST_BOUND`.
#[cfg(feature = "fixtures")]
pub fn load(path: &std::path::Path) -> Result<(), String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let input: Value =
        serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
    let field = |v: &Value, k: &str| {
        v.get(k)
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or(format!("--bound: no {k}"))
    };
    let mut runs = Vec::new();
    for r in input
        .get("runs")
        .and_then(Value::as_array)
        .ok_or("--bound: no runs")?
    {
        let report =
            std::fs::read(field(r, "report")?).map_err(|e| format!("--bound: report: {e}"))?;
        let run = Run::from_report(
            field(r, "run")?,
            field(r, "check")?,
            &field(r, "tool")?,
            &report,
        )
        .ok_or("--bound: the report isn't its tool's JSON report")?;
        runs.push(run);
    }
    let mut binds = Vec::new();
    for (surface, key) in [(Surface::Card, "card"), (Surface::Panel, "panel")] {
        for b in input
            .get(key)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            binds.push((
                surface,
                field(b, "id")?,
                b.get("bind").cloned().ok_or("--bound: no bind")?,
            ));
        }
    }
    set(&runs, &binds)
        .ok_or_else(|| "--bound: a bind isn't a run's expected or received value".to_owned())
}

#[cfg(feature = "fixtures")]
fn resolve(runs: &[Run], surface: Surface, id: &str, bind: &Value) -> Option<Shown> {
    let source = bind.get("source")?.as_str()?;
    let (run, assertion) = runs::source(source)?;
    let assertion = assertion.as_str();
    let select = bind
        .get("select")?
        .as_str()
        .filter(|s| matches!(*s, "expected" | "received"))?;
    let unit = bind.get("format").and_then(|f| f.get("unit")?.as_str());
    let of = runs.iter().find(|r| r.run == run);
    let printed = of
        .and_then(|r| r.assertions.iter().find(|a| a.assertion == assertion))
        .and_then(|a| match select {
            "expected" => a.expected.as_deref(),
            _ => a.received.as_deref(),
        });
    let value = printed.and_then(|raw| runs::value(raw, unit));
    let missing = match (of, value) {
        (_, Some(_)) => None,
        (None, None) => Some(runs::missing("not_recorded", &run, assertion, select)),
        (Some(_), None) => Some(runs::missing("not_reported", &run, assertion, select)),
    };
    Some(Shown {
        surface,
        id: id.to_string(),
        from: {
            let check = of.map_or(crate::copy::text("bound.no_run"), |r| r.check.as_str());
            format!("{check} · {assertion}")
        },
        text: runs::text(bind, source, value, 0)?,
        missing,
    })
}
