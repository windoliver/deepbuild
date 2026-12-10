use std::collections::BTreeSet;

use crate::kinds::Entry;

pub(super) fn kind_shape_fault(entry: &Entry, draws_as: &str) -> Option<String> {
    for v in &entry.versions {
        let mut seen = BTreeSet::new();
        if let Some(p) = v.params.iter().find(|p| !seen.insert(p.name)) {
            return Some(format!(
                "names param `{}` twice at major {}",
                p.name, v.major
            ));
        }
    }
    let mut steps = BTreeSet::new();
    for m in &entry.migrations {
        let (Some(from), Some(to)) = (entry.version(m.from), entry.version(m.to)) else {
            return Some(format!(
                "migrates {}→{}, majors it does not have",
                m.from, m.to
            ));
        };
        if m.to != m.from + 1 {
            return Some(format!(
                "migrates {}→{}; a migration is one major up",
                m.from, m.to
            ));
        }
        if !steps.insert((m.from, m.to)) {
            return Some(format!("migrates {}→{} twice", m.from, m.to));
        }
        if let Some(r) = m.renames.iter().find(|r| from.param(r.from).is_none()) {
            return Some(format!(
                "migrates {}→{} renaming `{}`, which major {} lacks",
                m.from, m.to, r.from, m.from
            ));
        }
        if let Some(r) = m.renames.iter().find(|r| to.param(r.to).is_none()) {
            return Some(format!(
                "migrates {}→{} renaming to `{}`, which major {} lacks",
                m.from, m.to, r.to, m.to
            ));
        }
    }
    let first = entry.versions[0].major;
    if entry.steps_from(first).is_none() {
        return Some(format!(
            "has no migration path from major {first} to {}",
            entry.current().major
        ));
    }
    if draws_as == "rect@1" {
        if let Some(v) = entry.versions.iter().find(|v| {
            v.param("box")
                .is_none_or(|p| !matches!(p.ty, crate::kinds::ParamType::Json(_)))
        }) {
            return Some(format!(
                "draws as `rect@1` and has no `box` param of type Json at major {}",
                v.major
            ));
        }
    }
    None
}
