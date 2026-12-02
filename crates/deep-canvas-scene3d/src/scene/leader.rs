use serde_json::Value;

use super::{anchor_point, num, Camera, Items, Leader, Refused};
use crate::look::Look3;
use crate::overlay::End;

const KNEE: f64 = 12.0;

pub(super) fn inside((camera, safe): (&Camera, f64), at: [f64; 2]) -> bool {
    let [w, h] = camera.size;
    at[0] >= safe && at[0] <= w - safe && at[1] >= safe && at[1] <= h - safe
}

pub(super) fn read(
    items: &Items<'_>,
    (given, path): (&Value, &str),
    (origin, [fw, fh]): (&mut Option<[f64; 2]>, [f64; 2]),
    within: (&Camera, f64),
    look: &Look3,
    (hides, clamped): (bool, bool),
) -> Result<Leader, Refused> {
    let (camera, _) = within;
    let at = |field: &str| format!("{path}/leader/{field}");
    let outside = |field: &str| Refused {
        code: "out_of_range",
        path: at(field),
    };
    let unresolved = |field: &str| Refused {
        code: "ref_unresolved",
        path: at(field),
    };
    let to = (given.get("to").and_then(Value::as_str)).ok_or_else(|| outside("to"))?;
    let target = anchor_point(items, to).ok_or_else(|| unresolved("to"))?;
    let end = (!camera.perspective || camera.to_view(target)[2] > 0.0)
        .then(|| camera.project(target))
        .flatten()
        .map(|q| [q[0], q[1]]);
    if hides && !end.is_some_and(|q| inside(within, q)) {
        *origin = None;
    }
    let px = |field: &str, unset: f64, least: f64| match given.get(field) {
        None => Ok(unset),
        v => num(v).filter(|x| *x >= least).ok_or_else(|| outside(field)),
    };
    let (width, gap) = (px("width", 1.5, f64::MIN_POSITIVE)?, px("gap", 4.0, 0.0)?);
    let word = |field: &str, unset: &'static str| match given.get(field) {
        None => Ok(unset),
        Some(v) => v.as_str().ok_or_else(|| outside(field)),
    };
    let mark = match word("end", "dot")? {
        "dot" => End::Dot,
        "arrow" => End::Arrow,
        "none" => End::None,
        _ => return Err(outside("end")),
    };
    let elbow = match word("elbow", "horizontal")? {
        "horizontal" => true,
        "none" => false,
        _ => return Err(outside("elbow")),
    };
    let dash = match given.get("dash") {
        None => false,
        Some(Value::Bool(dash)) => *dash,
        Some(_) => return Err(outside("dash")),
    };
    let role = word("line", "ink")?;
    let color = look.role(role).ok_or_else(|| unresolved("line"))?;
    let points = origin.zip(end).filter(|_| !clamped).map(|(o, to)| {
        let c = [o[0] + fw / 2.0, o[1] + fh / 2.0];
        let d = [to[0] - c[0], to[1] - c[1]];
        let half = [fw / 2.0 + gap, fh / 2.0 + gap];
        if elbow || d[0].abs() * half[1] >= d[1].abs() * half[0] {
            let from = [c[0] + half[0].copysign(d[0]), c[1]];
            let knee = [from[0] + KNEE.copysign(d[0]), c[1]];
            match elbow {
                true => vec![from, knee, to],
                false => vec![from, to],
            }
        } else {
            vec![[c[0], c[1] + half[1].copysign(d[1])], to]
        }
    });
    Ok(Leader {
        points,
        width,
        color,
        end: mark,
        dash,
    })
}
