//! #2500: what a shot frames and a reach aims at: an item's own extent, or a text's read-only
//! anchors, `<id>#line:n` and `<id>#tok:k` (Text `text@1`: code). Motion shapes no text: a text's
//! box is the text module's, from its one shaped run, about the item's origin.

use serde_json::{Map, Value};

use crate::doc::Refused;

/// `<id>#<part>` as its item and part.
pub fn split(id: &str) -> (&str, Option<&str>) {
    match id.split_once('#') {
        Some((id, part)) => (id, Some(part)),
        None => (id, None),
    }
}

/// Item `id`'s own extent `[lo, hi]` about its origin (Camera `camera@1`: framing): a box, cylinder
/// or sphere by its size (#504), a slab, ball, lathe, tube or coil by the shape its params build, a
/// rect by its box, a text by its shaped run, any other kind a point; with `part`, a text's line or
/// token by its box. `None` for a part the item lacks.
pub fn extent(id: &str, item: &Value, part: Option<&str>) -> Option<[[f64; 3]; 2]> {
    let text = deep_canvas_marks::lines::text_box(id, item, part)
        .map(|[x, y, w, h]| [[x, y, 0.0], [x + w, y + h, 0.0]]);
    if part.is_some() {
        return text;
    }
    let params = item.get("params");
    Some(match item.get("kind").and_then(Value::as_str) {
        Some("mark.box@1" | "mark.cylinder@1" | "mark.sphere@1") => {
            let half = match params.and_then(|p| p.get("size")) {
                Some(Value::Array(s)) if s.len() == 3 => {
                    [0, 1, 2].map(|k| s[k].as_f64().unwrap_or(0.0) / 2.0)
                }
                Some(v) => [v.as_f64().unwrap_or(0.0) / 2.0; 3],
                None => [0.5; 3],
            };
            [[-half[0], -half[1], -half[2]], half]
        }
        Some("rect@1") => match params.and_then(|p| p.get("box")).and_then(Value::as_array) {
            Some(b) if b.len() == 4 => {
                let v = |k: usize| b[k].as_f64().unwrap_or(0.0);
                [[v(0), v(1), 0.0], [v(0) + v(2), v(1) + v(3), 0.0]]
            }
            _ => [[0.0; 3]; 2],
        },
        Some(kind @ ("slab@1" | "ball@1" | "lathe@1" | "tube@1" | "coil@1")) => {
            built_extent(kind, params.unwrap_or(&Value::Null)).unwrap_or([[0.0; 3]; 2])
        }
        _ => text.unwrap_or([[0.0; 3]; 2]),
    })
}

fn built_extent(kind: &str, p: &Value) -> Option<[[f64; 3]; 2]> {
    let n = |k: &str, or: f64| p.get(k).map_or(Some(or), Value::as_f64);
    let points = |v: Option<&Value>| -> Option<Vec<Vec<f64>>> {
        v?.as_array()?
            .iter()
            .map(|q| q.as_array()?.iter().map(Value::as_f64).collect())
            .collect()
    };
    let hull = |pts: &[Vec<f64>], dims: usize| -> Option<([f64; 3], [f64; 3])> {
        let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
        for q in pts {
            for k in 0..dims {
                lo[k] = lo[k].min(*q.get(k)?);
                hi[k] = hi[k].max(q[k]);
            }
        }
        (!pts.is_empty()).then_some((lo, hi))
    };
    Some(match kind {
        "slab@1" => match p.get("size").and_then(Value::as_array) {
            Some(s) if s.len() == 3 => {
                let s: Vec<f64> = s.iter().map(Value::as_f64).collect::<Option<_>>()?;
                [
                    [-s[0] / 2.0, 0.0, -s[2] / 2.0],
                    [s[0] / 2.0, s[1], s[2] / 2.0],
                ]
            }
            Some(_) => return None,
            None => {
                let (lo, hi) = hull(&points(p.get("outline"))?, 2)?;
                [[lo[0], 0.0, lo[1]], [hi[0], n("thickness", 0.2)?, hi[1]]]
            }
        },
        "ball@1" => {
            let r = n("radius", 0.5)?;
            [[-r; 3], [r; 3]]
        }
        "lathe@1" => {
            let (lo, hi) = hull(&points(p.get("outline"))?, 2)?;
            let r = hi[0];
            match p.get("axis").and_then(Value::as_str).unwrap_or("y") {
                "x" => [[lo[1], -r, -r], [hi[1], r, r]],
                "z" => [[-r, -r, lo[1]], [r, r, hi[1]]],
                _ => [[-r, lo[1], -r], [r, hi[1], r]],
            }
        }
        "tube@1" => {
            let (lo, hi) = hull(&points(p.get("path"))?, 3)?;
            let r = n("radius", 0.05)?;
            [lo.map(|v| v - r), hi.map(|v| v + r)]
        }
        "coil@1" => {
            let (r, w) = (n("radius", 0.2)? + n("wire", 0.01)?, n("wire", 0.01)?);
            let top = n("pitch", 0.05)? * n("turns", 5.0)?;
            [[-r, -w, -r], [r, top + w, r]]
        }
        _ => return None,
    })
}

/// What a constraint reads of `x`, named at `at`: an item ID its evaluated world pose, and
/// `items/<id>/at/<group>` that group as its channels and drivers write it.
pub(crate) fn read(
    items: &[String],
    x: &str,
    at: String,
) -> Result<(usize, Option<usize>), Refused> {
    let no = |code: &'static str, path: String| Refused {
        code,
        path,
        detail: None,
    };
    let index = |id: &str, at: String| {
        let found = items.iter().position(|x| x == id);
        found.ok_or_else(|| no("ref_unresolved", at))
    };
    match x.split('/').collect::<Vec<_>>().as_slice() {
        ["items", id, "at", g] => {
            let g = ["pos", "rot", "scale"].iter().position(|n| n == g);
            let g = g.ok_or_else(|| no("bad_path", at.clone()))?;
            Ok((index(id, at)?, Some(g)))
        }
        [id] => Ok((index(id, at)?, None)),
        _ => Err(no("bad_path", at)),
    }
}

/// Where a reach's `target` aims in its item's own space: for a text's `<id>#line:n` or
/// `<id>#tok:k`, the centre of that line's or token's box; `None` for an item itself. A part of
/// an item that isn't a text, or one the text lacks, is `ref_unresolved` at `<path>/target`.
pub(crate) fn aim(
    items: &Map<String, Value>,
    target: &str,
    path: &str,
) -> Result<Option<[f64; 2]>, Refused> {
    let (id, Some(part)) = split(target) else {
        return Ok(None);
    };
    let found = items
        .get(id)
        .and_then(|item| deep_canvas_marks::lines::text_box(id, item, Some(part)));
    match found {
        Some([x, y, w, h]) => Ok(Some([x + w / 2.0, y + h / 2.0])),
        None => Err(Refused {
            code: "ref_unresolved",
            path: format!("{path}/target"),
            detail: None,
        }),
    }
}

/// `local`, a point in an item's own space, through the item's world transform slots `w`
/// (position, rotation in degrees, scale), so a reach re-solves as the text moves.
pub(crate) fn through(w: &[f64], local: [f64; 2]) -> [f64; 2] {
    let (x, y) = (local[0] * w[6], local[1] * w[7]);
    let a = deep_canvas::ops::rad(w[5]);
    let (cos, sin) = (deep_canvas::ops::cos(a), deep_canvas::ops::sin(a));
    [w[0] + x * cos - y * sin, w[1] + x * sin + y * cos]
}
