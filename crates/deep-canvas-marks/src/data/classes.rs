use super::*;

pub const MATRIX_MAX: usize = 5;
const ROW: f64 = 18.0;
const BOX: f64 = 12.0;
const CELL: f64 = 14.0;
const GAP: f64 = 6.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Classing {
    pub breaks: Vec<f64>,
    pub y: Vec<f64>,
    pub right: [bool; 2],
    pub roles: Vec<Vec<String>>,
    pub missing: String,
    pub label: String,
    pub matrix: bool,
}

pub fn classed(item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("scale@1")
        && matches!(
            item.pointer("/params/type").and_then(Value::as_str),
            Some("classes" | "matrix" | "quantile" | "natural")
        )
}

pub fn class_of(breaks: &[f64], right: bool, v: f64) -> Option<usize> {
    (!v.is_nan()).then(|| {
        breaks
            .iter()
            .filter(|b| if right { **b < v } else { **b <= v })
            .count()
    })
}

impl Classing {
    pub fn assign(&self, x: f64, y: f64) -> (Value, String) {
        let cx = class_of(&self.breaks, self.right[0], x);
        let cy = class_of(&self.y, self.right[1], y);
        match (self.matrix, cx, cy) {
            (true, Some(i), Some(j)) => (json!([j, i]), self.roles[j][i].clone()),
            (false, Some(i), _) => (json!(i + 1), self.roles[0][i].clone()),
            _ => (json!("missing"), self.missing.clone()),
        }
    }
}

fn closed(v: Option<&Value>, path: &str) -> Result<bool, Refused> {
    match v.and_then(Value::as_str) {
        None | Some("left") => Ok(false),
        Some("right") => Ok(true),
        Some(_) => refuse("bad_scale", format!("{path}/closed")),
    }
}

fn breaks_of(v: Option<&Value>, path: &str) -> Result<Vec<f64>, Refused> {
    let list: Option<Vec<f64>> = v
        .and_then(Value::as_array)
        .and_then(|l| l.iter().map(Value::as_f64).collect());
    match list {
        Some(b) if b.iter().all(|v| v.is_finite()) && b.windows(2).all(|w| w[0] < w[1]) => Ok(b),
        _ => refuse("bad_scale", format!("{path}/breaks")),
    }
}

fn names(v: &Value) -> Option<Vec<String>> {
    v.as_array()?
        .iter()
        .map(|r| r.as_str().map(str::to_string))
        .collect()
}

pub(super) fn read(
    id: &str,
    kind: ScaleKind,
    p: &Map<String, Value>,
    items: &Map<String, Value>,
    path: &str,
) -> Result<Scale, Refused> {
    let bad = |k: &str| Refused {
        code: "bad_scale",
        path: format!("{path}/{k}"),
    };
    let missing = object_or_empty(p.get("missing"));
    let text = |k: &str| {
        missing
            .get(k)
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| bad(&format!("missing/{k}")))
    };
    let (missing, label) = (text("role")?, text("label")?);
    let right = closed(p.get("closed"), path)?;
    let (breaks, y, right, roles) = if kind == ScaleKind::Matrix {
        let axis = |k: &str| -> Result<(Vec<f64>, bool), Refused> {
            let a = p.get(k).ok_or_else(|| bad(k))?;
            let at = format!("{path}/{k}");
            Ok((
                breaks_of(a.get("breaks"), &at)?,
                closed(a.get("closed"), &at)?,
            ))
        };
        let ((x, rx), (y, ry)) = (axis("x")?, axis("y")?);
        let grid: Option<Vec<Vec<String>>> = p
            .get("roles")
            .and_then(Value::as_array)
            .and_then(|rows| rows.iter().map(names).collect());
        let grid = grid.ok_or_else(|| bad("roles"))?;
        if grid.len() > MATRIX_MAX || grid.iter().any(|r| r.len() > MATRIX_MAX) {
            return refuse("out_of_range", format!("{path}/roles"));
        }
        if grid.len() != y.len() + 1 || grid.iter().any(|r| r.len() != x.len() + 1) {
            return Err(bad("roles"));
        }
        (x, y, [rx, ry], grid)
    } else {
        let roles = p.get("roles").and_then(names).filter(|r| !r.is_empty());
        let roles = roles.ok_or_else(|| bad("roles"))?;
        let breaks = match kind {
            ScaleKind::Classes => breaks_of(p.get("breaks"), path)?,
            _ => computed(id, kind, p, items, right, path)?,
        };
        let wanted = match kind {
            ScaleKind::Classes => breaks.len() + 1,
            _ => p.get("k").and_then(Value::as_u64).unwrap_or(0) as usize,
        };
        if roles.len() != wanted {
            return Err(bad("roles"));
        }
        (breaks, Vec::new(), [right, false], vec![roles])
    };
    let ends = [breaks.first(), breaks.last()].map(|b| b.copied().unwrap_or(0.0));
    Ok(Scale {
        kind,
        domain: ends,
        range: [0.0, 0.0],
        step: 1.0,
        ticks: None,
        categories: Vec::new(),
        roles: Vec::new(),
        from: None,
        follows: None,
        classing: Some(Box::new(Classing {
            breaks,
            y,
            right,
            roles,
            missing,
            label,
            matrix: kind == ScaleKind::Matrix,
        })),
    })
}

pub fn values_through(id: &str, items: &Map<String, Value>) -> Vec<f64> {
    let mut out = Vec::new();
    for (set_id, item) in items {
        if item.get("kind").and_then(Value::as_str) != Some("marks@1") {
            continue;
        }
        let p = object_or_empty(item.get("params"));
        let n = p.get("n").and_then(Value::as_u64).unwrap_or(0) as usize;
        for e in object_or_empty(p.get("encode")).values() {
            if e.get("scale").and_then(Value::as_str) != Some(id) {
                continue;
            }
            let Some(c) = e
                .get("column")
                .and_then(Value::as_str)
                .and_then(|name| p.get("columns")?.get(name))
            else {
                continue;
            };
            if let Ok(Column::Numbers(v)) = column_of(c, n, &format!("items/{set_id}/params")) {
                out.extend(v.into_iter().filter(|v| !v.is_nan()));
            }
        }
    }
    out.sort_by(f64::total_cmp);
    out
}

fn computed(
    id: &str,
    kind: ScaleKind,
    p: &Map<String, Value>,
    items: &Map<String, Value>,
    right: bool,
    path: &str,
) -> Result<Vec<f64>, Refused> {
    let k = match p.get("k").and_then(Value::as_u64) {
        Some(k) if k >= 1 => k as usize,
        _ => return refuse("bad_scale", format!("{path}/k")),
    };
    if items.is_empty() {
        return Ok(Vec::new());
    }
    let sorted = values_through(id, items);
    let mut distinct = sorted.clone();
    distinct.dedup();
    if k > distinct.len() {
        return refuse("out_of_range", format!("{path}/k"));
    }
    Ok(match kind {
        ScaleKind::Quantile => (1..k)
            .map(|i| {
                let h = (sorted.len() - 1) as f64 * i as f64 / k as f64;
                let lo = h.floor() as usize;
                let hi = (lo + 1).min(sorted.len() - 1);
                sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo as f64)
            })
            .collect(),
        _ => natural(&sorted, &distinct, k, right),
    })
}

fn natural(sorted: &[f64], distinct: &[f64], k: usize, right: bool) -> Vec<f64> {
    let d = distinct.len();
    let (mut w, mut s, mut q) = (vec![0.0; d + 1], vec![0.0; d + 1], vec![0.0; d + 1]);
    for (i, v) in distinct.iter().enumerate() {
        let lo = sorted.partition_point(|x| x < v);
        let count = (sorted.partition_point(|x| x <= v) - lo) as f64;
        w[i + 1] = w[i] + count;
        s[i + 1] = s[i] + count * v;
        q[i + 1] = q[i] + count * v * v;
    }
    let cost = |a: usize, b: usize| {
        let (n, sum) = (w[b] - w[a], s[b] - s[a]);
        q[b] - q[a] - sum * sum / n
    };
    let mut best = vec![vec![f64::INFINITY; d + 1]; k + 1];
    let mut from = vec![vec![0usize; d + 1]; k + 1];
    best[0][0] = 0.0;
    for c in 1..=k {
        for b in c..=d {
            for a in (c - 1)..b {
                let total = best[c - 1][a] + cost(a, b);
                if total < best[c][b] {
                    best[c][b] = total;
                    from[c][b] = a;
                }
            }
        }
    }
    let mut starts = Vec::with_capacity(k - 1);
    let mut b = d;
    for c in (2..=k).rev() {
        b = from[c][b];
        starts.push(b);
    }
    starts.reverse();
    starts
        .into_iter()
        .map(|a| if right { distinct[a - 1] } else { distinct[a] })
        .collect()
}

fn shown(v: f64) -> String {
    if v.fract() == 0.0 {
        format!("{v}")
    } else {
        let s = format!("{v:.2}");
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

pub fn interval(breaks: &[f64], right: bool, k: usize, unit: Option<&str>) -> String {
    let (below, above, near, far) = if right {
        ("≤", ">", "<", "≤")
    } else {
        ("<", "≥", "≤", "<")
    };
    let text = match (k.checked_sub(1).map(|i| breaks.get(i)), breaks.get(k)) {
        (None | Some(None), Some(b)) => format!("{below} {}", shown(*b)),
        (Some(Some(a)), None) => format!("{above} {}", shown(*a)),
        (Some(Some(a)), Some(b)) => format!("{} {near} x {far} {}", shown(*a), shown(*b)),
        _ => "x".to_string(),
    };
    match unit {
        Some(u) => format!("{text} {u}"),
        None => text,
    }
}

fn encoded_column<'a>(
    id: &str,
    items: &'a Map<String, Value>,
    axis: &str,
) -> Option<(&'a str, Option<&'a str>)> {
    items.values().find_map(|set| {
        let p = set.get("params")?;
        let role = p.pointer("/encode/role")?;
        if role.get("scale").and_then(Value::as_str) != Some(id) {
            return None;
        }
        let name = role.get(axis)?.as_str()?;
        let unit = p
            .pointer(&format!("/columns/{name}/unit"))
            .and_then(Value::as_str);
        Some((name, unit))
    })
}

fn label(id: String, text: String, origin: [f64; 2], color: [u8; 3]) -> Mark {
    Mark::Text {
        item: id,
        spec: TextSpec {
            text,
            font: "body".into(),
            family: Some(deep_text::Role::Body.family()),
            fallback: Vec::new(),
            lang: None,
            size: LABEL_SIZE,
            weight: 400,
            width: None,
            max_lines: None,
            mask: false,
            align: Align::Start,
            bound: false,
            spans: Vec::new(),
            gap: 0.0,
            indent: 0.0,
            flow: deep_text::Flow::Horizontal,
            line_height: None,
        },
        origin,
        role: None,
        color,
        runs: Vec::new(),
    }
}

pub fn key(
    id: &str,
    scale: &Scale,
    items: &Map<String, Value>,
    palette: &Palette,
    pos: [f64; 2],
) -> Result<(Vec<Mark>, Vec<Value>), Refused> {
    let Some(c) = scale.classing.as_deref() else {
        return Ok((Vec::new(), Vec::new()));
    };
    let path = format!("items/{id}/params/roles");
    let ink = role(palette, "ink", &path)?;
    let (mut marks, mut entries) = (Vec::new(), Vec::new());
    let mut swatch = |name: String, r: &str, b: [f64; 4], marks: &mut Vec<Mark>| {
        marks.push(Mark::Rect {
            item: format!("{name}-swatch"),
            bounds: b,
            radius: 0.0,
            fill: Fill::Solid(role(palette, r, &path)?),
        });
        entries.push(json!({"id": name, "role": r, "box": b}));
        Ok::<(), Refused>(())
    };
    let line = LABEL_SIZE * 1.3;
    let [x0, y0] = pos;
    let after = if c.matrix {
        let (rows, cols) = (c.roles.len(), c.roles[0].len());
        let named = |axis: &str| {
            let (name, unit) = encoded_column(id, items, axis).unwrap_or((axis, None));
            match unit {
                Some(u) => format!("{name} ({u})"),
                None => name.to_string(),
            }
        };
        marks.push(label(format!("{id}#y"), named("y"), [x0, y0], ink));
        let top = y0 + line + 4.0;
        for (y, row) in c.roles.iter().enumerate() {
            for (x, r) in row.iter().enumerate() {
                let at = [x0 + x as f64 * CELL, top + (rows - 1 - y) as f64 * CELL];
                swatch(
                    format!("{id}#cell-{y}-{x}"),
                    r,
                    [at[0], at[1], CELL, CELL],
                    &mut marks,
                )?;
            }
        }
        let bottom = top + rows as f64 * CELL;
        let x_at = [x0 + cols as f64 * CELL + GAP, bottom - line];
        marks.push(label(format!("{id}#x"), named("x"), x_at, ink));
        bottom + GAP
    } else {
        let unit = encoded_column(id, items, "column").and_then(|(_, u)| u);
        for (k, r) in c.roles[0].iter().enumerate() {
            let y = y0 + k as f64 * ROW;
            let name = format!("{id}#class{}", k + 1);
            swatch(name.clone(), r, [x0, y, BOX, BOX], &mut marks)?;
            let text = interval(&c.breaks, c.right[0], k, unit);
            marks.push(label(
                name,
                text,
                [x0 + BOX + GAP, y + (BOX - line) / 2.0],
                ink,
            ));
        }
        y0 + c.roles[0].len() as f64 * ROW
    };
    let name = format!("{id}#missing");
    swatch(name.clone(), &c.missing, [x0, after, BOX, BOX], &mut marks)?;
    let at = [x0 + BOX + GAP, after + (BOX - line) / 2.0];
    marks.push(label(name, c.label.clone(), at, ink));
    Ok((marks, entries))
}

pub(super) fn row_class(props: &Props, rows: &Rows, i: usize) -> Option<(Value, String)> {
    let at = |c: &str| {
        rows.columns
            .get(c)
            .and_then(|c| c.number(i))
            .unwrap_or(f64::NAN)
    };
    match props.get("role")? {
        Encoded::Column {
            column,
            scale: Some(s),
        } => Some(s.classing.as_ref()?.assign(at(column), 0.0)),
        Encoded::Matrix { x, y, scale } => Some(scale.classing.as_ref()?.assign(at(x), at(y))),
        _ => None,
    }
}

pub fn assigned(
    set_id: &str,
    item: &Value,
    items: &Map<String, Value>,
) -> Result<Vec<(String, Option<Value>)>, Refused> {
    let path = format!("items/{set_id}/params");
    let rows = rows(set_id, item, items, &BoundRows::new())?;
    let props = encoded(object_or_empty(item.get("params")), &rows, items, &path)?;
    Ok(rows
        .keys
        .iter()
        .enumerate()
        .map(|(i, k)| (k.clone(), row_class(&props, &rows, i).map(|c| c.0)))
        .collect())
}

#[cfg(test)]
mod tests;
