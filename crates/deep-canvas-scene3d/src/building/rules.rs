//! The building module's kind rules on openings, stairs and zones (Building module: "Kind rules
//! check that an opening clears its wall by 0.05 m and crosses no junction, risers are at most
//! 0.18 m, and rooms close"; #1825). They run at check on every revision and read the items'
//! fields alone: none builds an item.

use deep_canvas::document::Issue;
use deep_canvas::registry::Registrar;
use serde_json::{json, Value};

use super::timber::Run;
use super::{items, kind_of, num, plan_of, v2, Plan, RISER_MAX};
use crate::geom::V2;

/// An opening clears each end of its wall, and each junction on it, by this, m.
const CLEAR: f64 = 0.05;
/// Two wall centrelines meet within this, m.
const MEETS: f64 = 1e-4;
/// A length is held to a bound within this, m.
const SLACK: f64 = 1e-9;

/// The rules' codes by kind, in the order deep_kinds lists them, each with what it means and
/// its fix.
pub const CODES: [(&str, &str, &str, &str); 4] = [
    (
        "arch.opening",
        "opening.crosses-junction",
        "An opening crosses, or comes within 0.05 m of, a junction where another wall meets its wall.",
        "Set at_along within the range the issue's fix names: it clears every junction and both ends of the wall by 0.05 m.",
    ),
    (
        "arch.opening",
        "opening.near-end",
        "An opening's edge comes within 0.05 m of an end of its wall.",
        "Set at_along within the range the issue's fix names: it clears every junction and both ends of the wall by 0.05 m.",
    ),
    (
        "arch.stair",
        "stair.riser-too-tall",
        "A stair builds risers taller than 0.18 m.",
        "Build as many risers as the rise over 0.18 m, rounded up.",
    ),
    (
        "arch.zone",
        "zone.open",
        "The walls along a zone's outline leave a gap, so the room doesn't close.",
        "Run the walls on along the outline until they meet.",
    ),
];

/// #1825's planted wrong programs: a junction rule that tests only the opening's centre, and a
/// stair builder that rounds its riser count down.
pub const PLANTED: [&str; 2] = ["opening_junction_centre_only", "stair_risers_round_down"];

/// The rules on their kinds, with their codes.
pub fn register(r: &mut Registrar) {
    r.issue_rule("arch.opening", opening);
    r.issue_rule("arch.stair", stair);
    r.issue_rule("arch.zone", zone);
    for (_, code, meaning, fix) in CODES {
        r.code(code, meaning, fix, false);
    }
}

/// Every rule run on every opening, stair and zone of `doc`, each with its issue where it fails,
/// as the `kind_rules` check lists them.
pub fn runs(doc: &Value, planted: Option<&str>) -> Vec<Run> {
    let mut out = Vec::new();
    for (id, item) in items(doc) {
        let full = kind_of(item).split('@').next().unwrap_or("");
        let rule = match full {
            "arch.opening" => opening,
            "arch.stair" => stair,
            "arch.zone" => zone,
            _ => continue,
        };
        let mut issues = rule(doc, id, item, planted);
        for (_, code, ..) in CODES.iter().filter(|c| c.0 == full) {
            let at = issues.iter().position(|i| i.code == *code);
            out.push(Run {
                item: id.clone(),
                rule: *code,
                issue: at.map(|k| issues.remove(k)),
            });
        }
    }
    out
}

/// How many risers a stair of `rise` builds, as `planted` makes it.
pub(super) fn risers(rise: f64, planted: Option<&str>) -> usize {
    let n = rise / RISER_MAX - 1e-9;
    let n = if planted == Some(PLANTED[1]) {
        n.floor()
    } else {
        n.ceil()
    };
    n.max(1.0) as usize
}

fn refused(code: &'static str, id: &str, field: &str, actual: Value, what: &str) -> Issue {
    Issue::error(code, id, format!("items/{id}/params/{field}"), actual, what)
}

fn dot(a: V2, b: V2) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}

fn cross(a: V2, b: V2) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

fn sub(a: V2, b: V2) -> V2 {
    [a[0] - b[0], a[1] - b[1]]
}

fn end_of(plan: &Plan) -> V2 {
    [
        plan.a[0] + plan.d[0] * plan.len,
        plan.a[1] + plan.d[1] * plan.len,
    ]
}

/// The height an item stands at: its own `at`, and the elevation of the level it is a child
/// of, or for a zone the level its `floor` names. Walls at one height are read together.
fn height(doc: &Value, item: &Value) -> f64 {
    let own = item.pointer("/at/pos/1").and_then(Value::as_f64);
    let level = (item.get("parent").or_else(|| item.pointer("/params/floor")))
        .and_then(Value::as_str)
        .and_then(|l| doc.pointer(&format!("/items/{l}")))
        .filter(|l| kind_of(l) == "arch.level@1")
        .and_then(|l| l.pointer("/params/elevation"))
        .and_then(Value::as_f64);
    own.unwrap_or(0.0) + level.unwrap_or(0.0)
}

/// Every wall at the height of `of` but `but`, with its plan and thickness.
fn walls_by<'a>(doc: &'a Value, of: &Value, but: &str) -> Vec<(&'a String, Plan, f64)> {
    let at = height(doc, of);
    items(doc)
        .filter(|(id, w)| id.as_str() != but && kind_of(w) == "arch.wall@1")
        .filter(|(_, w)| (height(doc, w) - at).abs() < 1e-6)
        .filter_map(|(id, w)| {
            let p = w.get("params")?;
            Some((id, plan_of(p).ok()?, num(p, "thickness", 0.2).ok()?))
        })
        .collect()
}

/// Where `other`, `t` thick, meets `plan` between its ends: the stretch along `plan` the other
/// wall's body covers, about an end of the other on `plan`'s centreline or a crossing.
fn junction(plan: &Plan, other: &Plan, t: f64) -> Option<[f64; 2]> {
    let sin = cross(plan.d, other.d).abs();
    if sin < 1e-6 {
        return None;
    }
    let b = end_of(other);
    let side = |q: V2| cross(plan.d, sub(q, plan.a));
    let (sa, sb) = (side(other.a), side(b));
    let on = if sa.abs() < MEETS {
        other.a
    } else if sb.abs() < MEETS {
        b
    } else if sa.signum() != sb.signum() {
        let k = sa / (sa - sb);
        [
            other.a[0] + (b[0] - other.a[0]) * k,
            other.a[1] + (b[1] - other.a[1]) * k,
        ]
    } else {
        return None;
    };
    let at = dot(sub(on, plan.a), plan.d);
    if at <= MEETS || at >= plan.len - MEETS {
        return None;
    }
    let half = t / 2.0 / sin;
    Some([at - half, at + half])
}

/// The range of centres nearest `at` where a `width` opening clears every junction and both
/// ends of a `len` wall, or none when no place does.
fn room(len: f64, width: f64, junctions: &[[f64; 2]], at: f64) -> Option<[f64; 2]> {
    let half = width / 2.0;
    let mut free = vec![[CLEAR + half, len - CLEAR - half]];
    for [j0, j1] in junctions {
        let (lo, hi) = (j0 - CLEAR - half, j1 + CLEAR + half);
        free = (free.into_iter())
            .flat_map(|[s, e]| [[s, e.min(lo)], [s.max(hi), e]])
            .collect();
    }
    // Written to the cm, rounded inward, so a centre set at either bound clears everything.
    let free = (free.into_iter())
        .map(|[s, e]| {
            [
                (s * 100.0 - 1e-6).ceil() / 100.0,
                (e * 100.0 + 1e-6).floor() / 100.0,
            ]
        })
        .filter(|[s, e]| e >= s);
    let off = |[s, e]: &[f64; 2]| (s - at).max(at - e).max(0.0);
    free.into_iter().min_by(|a, b| off(a).total_cmp(&off(b)))
}

/// An opening, centred `at_along` its wall, clears both ends of the wall and every junction on
/// it by 0.05 m. Each refusal carries the range of `at_along` that clears them all.
fn opening(doc: &Value, id: &str, item: &Value, planted: Option<&str>) -> Vec<Issue> {
    let p = item.get("params").cloned().unwrap_or(Value::Null);
    let wall_id = p.get("wall").or_else(|| item.get("parent"));
    let Some(wall_id) = wall_id.and_then(Value::as_str) else {
        return Vec::new();
    };
    let Some(wall) = doc.pointer(&format!("/items/{wall_id}")) else {
        return Vec::new();
    };
    let plan = plan_of(wall.get("params").unwrap_or(&Value::Null));
    let (Ok(plan), Ok(at), Ok(width)) = (plan, num(&p, "at_along", 0.0), num(&p, "width", 0.9))
    else {
        return Vec::new();
    };
    let (lo, hi) = (at - width / 2.0, at + width / 2.0);
    let met: Vec<(&String, [f64; 2])> = (walls_by(doc, wall, wall_id).into_iter())
        .filter_map(|(other, o, t)| Some((other, junction(&plan, &o, t)?)))
        .collect();
    let spans: Vec<[f64; 2]> = met.iter().map(|(_, j)| *j).collect();
    let range = room(plan.len, width, &spans, at);
    let fix = match range {
        Some([s, e]) => format!("set at between {s:.2} and {e:.2}"),
        None => format!(
            "wall {wall_id} has no place where a {width} m opening clears its ends and junctions: narrow the opening or move it to another wall"
        ),
    };
    let mut out = Vec::new();
    let mut raise = |code, other: Option<&str>, actual: Value, what: String| {
        let mut issue = refused(code, id, "at_along", actual, &what);
        issue.ids.extend(other.map(str::to_string));
        issue.fix = fix.clone();
        out.push(issue);
    };
    for (other, [j0, j1]) in &met {
        let crosses = if planted == Some(PLANTED[0]) {
            (j0 - CLEAR..=j1 + CLEAR).contains(&at)
        } else {
            lo < j1 + CLEAR - SLACK && hi > j0 - CLEAR + SLACK
        };
        if crosses {
            let actual = json!({"at_along": at, "width": width, "wall": wall_id, "meets": other,
                                "junction": [j0, j1], "range": range});
            let what = format!(
                "opening {id} spans {lo:.2} to {hi:.2} m along wall {wall_id}, within {CLEAR} m of where wall {other} meets it from {j0:.2} to {j1:.2} m"
            );
            raise("opening.crosses-junction", Some(other), actual, what);
        }
    }
    for (end, gap) in [("a", lo), ("b", plan.len - hi)] {
        if gap < CLEAR - SLACK {
            let actual = json!({"at_along": at, "width": width, "wall": wall_id, "end": end,
                                "clear": gap, "range": range});
            let what = format!(
                "opening {id}'s edge stands {gap:.2} m from end {end} of wall {wall_id}, under {CLEAR} m"
            );
            raise("opening.near-end", None, actual, what);
        }
    }
    out
}

/// Every riser a stair builds, as `planted` makes it, is at most 0.18 m.
fn stair(_: &Value, id: &str, item: &Value, planted: Option<&str>) -> Vec<Issue> {
    let p = item.get("params").cloned().unwrap_or(Value::Null);
    let rise = num(&p, "rise", 2.7).unwrap_or(0.0);
    if rise <= 0.0 {
        return Vec::new();
    }
    let n = risers(rise, planted);
    let riser = rise / n as f64;
    if riser <= RISER_MAX + SLACK {
        return Vec::new();
    }
    let actual = json!({"rise": rise, "risers": n, "riser": riser});
    let what = format!(
        "stair {id} builds {n} risers of {riser:.4} m over its {rise} m rise, over {RISER_MAX} m"
    );
    vec![refused("stair.riser-too-tall", id, "rise", actual, &what)]
}

/// The walls along a zone's outline close: every edge of the outline is covered by the
/// centrelines of walls that lie along it. A zone no wall lies along is not a room of walls
/// and holds.
fn zone(doc: &Value, id: &str, item: &Value, _: Option<&str>) -> Vec<Issue> {
    let outline: Vec<V2> = (item.pointer("/params/outline").and_then(Value::as_array))
        .into_iter()
        .flatten()
        .filter_map(|q| v2(Some(q)))
        .collect();
    let walls = walls_by(doc, item, id);
    let mut gaps = Vec::new();
    let mut along_any = false;
    for k in 0..outline.len() {
        let (a, b) = (outline[k], outline[(k + 1) % outline.len()]);
        let Ok(edge) = plan_of(&json!({"a": a, "b": b})) else {
            continue;
        };
        // The stretches of the edge each wall along it covers, in order.
        let mut covered: Vec<[f64; 2]> = (walls.iter())
            .filter(|(_, w, t)| {
                let off = |q: V2| cross(edge.d, sub(q, edge.a)).abs();
                cross(edge.d, w.d).abs() < 1e-6 && off(w.a) <= t / 2.0 + MEETS
            })
            .map(|(_, w, _)| {
                let (s, e) = (
                    dot(sub(w.a, edge.a), edge.d),
                    dot(sub(end_of(w), edge.a), edge.d),
                );
                [s.min(e).max(0.0), s.max(e).min(edge.len)]
            })
            .filter(|[s, e]| e > s)
            .collect();
        along_any |= !covered.is_empty();
        covered.sort_by(|x, y| x[0].total_cmp(&y[0]));
        let mut reached = 0.0;
        for [s, e] in covered.into_iter().chain([[edge.len, edge.len]]) {
            if s - reached > MEETS {
                let from = [
                    edge.a[0] + edge.d[0] * reached,
                    edge.a[1] + edge.d[1] * reached,
                ];
                gaps.push((s - reached, from));
            }
            reached = f64::max(reached, e);
        }
    }
    let Some((gap, from)) = gaps.into_iter().next().filter(|_| along_any) else {
        return Vec::new();
    };
    let actual = json!({"gap": gap, "from": from});
    let what = format!(
        "zone {id} doesn't close: the walls along its outline leave a {gap:.2} m gap from ({:.2}, {:.2})",
        from[0], from[1]
    );
    vec![refused("zone.open", id, "outline", actual, &what)]
}

#[cfg(test)]
mod tests {
    use super::room;

    #[test]
    fn the_fix_range_is_rounded_inward_and_empty_when_nothing_clears() {
        assert_eq!(room(5.4, 1.0, &[[3.54, 3.66]], 4.0), Some([4.21, 4.85]));
        assert_eq!(room(5.4, 1.0, &[[3.525, 3.675]], 4.0), Some([4.23, 4.85]));
        assert_eq!(room(0.9, 0.9, &[], 0.45), None);
    }
}
