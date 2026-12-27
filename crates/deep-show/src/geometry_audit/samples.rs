use super::{reach, reach_over_time, solids_at, Audit, Config, Program, Solid, TRANSFORM};
use deep_canvas::geometry_audit::{sweep, Swept};
use deep_canvas_motion::eval::Validity;
use serde_json::Value;
use std::collections::BTreeSet;

pub(super) fn over_time(
    doc: &Value,
    p: &Program,
    frames: &[f64],
    moved: &BTreeSet<String>,
    cfg: &Config,
    audit: &Audit,
) -> (Swept, Option<String>) {
    let reuse = crate::scene3d::slot_driven(doc)
        && p.assemblies.is_empty()
        && p.motion.constraints.is_empty()
        && doc.get("track").is_none();
    let mut failed = None;
    let mut previous = p.state();
    let mut current = p.state();
    let mut saved: Option<Vec<Solid>> = None;
    let mut state_at = |v: f64| {
        if reuse {
            p.reset(&mut current);
            p.evaluate_local(v as i64, Validity::Full, &mut current);
            if let Some(parts) = &saved {
                if p.agrees_but(&previous, &current, &[], &[]) {
                    return parts.clone();
                }
            }
            std::mem::swap(&mut previous, &mut current);
        }
        let parts = solids_at(doc, v as i64, moved, audit.planted).unwrap_or_else(|why| {
            failed.get_or_insert(format!("loop at {v}: {why}"));
            Vec::new()
        });
        if reuse {
            saved = Some(parts.clone());
        }
        parts
    };
    let n = p.items.len() * TRANSFORM;
    let slots: Vec<usize> = (0..n)
        .filter(|&s| p.writes(s..s + 1) || !p.time_only(s))
        .collect();
    let mut from = p.state();
    let mut to = p.state();
    let mut last = p.state();
    let mut widths = vec![Some(0.); n];
    let mut old = Vec::new();
    let mut values = Vec::new();
    let mut bound = |a: f64, b: f64, parts: &[Solid]| {
        if audit.samples_only {
            return vec![Some(0.); parts.len()];
        }
        if !reuse {
            return reach_over_time(doc, p, a as i64, b as i64, parts);
        }
        p.reset(&mut from);
        p.reset(&mut to);
        p.evaluate_local(a as i64, Validity::Full, &mut from);
        p.evaluate_local(b as i64, Validity::Full, &mut to);
        for &slot in &slots {
            widths[slot] = p
                .slot_window(slot, a as i64, b as i64, from.slots[slot], to.slots[slot])
                .filter(|iv| iv.is_bounded())
                .map(|iv| iv.hi - iv.lo);
        }
        if values.len() != parts.len() || widths != old || !p.agrees_but(&last, &from, &[], &[]) {
            values = reach(doc, a as i64, p, parts, &|slot| widths[slot]);
            old.clone_from(&widths);
            std::mem::swap(&mut from, &mut last);
        }
        values.clone()
    };
    (sweep(frames, cfg, &mut state_at, &mut bound), failed)
}
