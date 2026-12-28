use std::sync::Arc;

use deep_canvas::ops;
use serde_json::Value;

pub const MAX_GRID: usize = 65;
pub const LUT_INVALID: &str = "color.lut_invalid";
pub const LUT_SIZE_CAP: &str = "color.lut_size_cap";
pub const AMBIENT_REFUSED: &str = "color.ambient_config_refused";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Cube3d,
    MatrixCurve,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Pin {
    pub kind: Kind,
    pub asset: String,
    pub domain: [[f64; 3]; 2],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    pub code: &'static str,
    pub path: String,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Table {
    Cube {
        size: usize,
        rows: Vec<[f32; 3]>,
    },
    MatrixCurve {
        matrix: [[f32; 3]; 3],
        power: [f32; 3],
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Transform {
    pub pin: Pin,
    pub table: Table,
}

const FIELD: &str = "color_transform";

fn refused(code: &'static str, path: &str, reason: impl Into<String>) -> Refused {
    Refused {
        code,
        path: path.to_string(),
        reason: reason.into(),
    }
}

fn invalid(reason: impl Into<String>) -> Refused {
    refused(LUT_INVALID, &format!("{FIELD}/asset"), reason)
}

fn rgb(v: &Value) -> Option<[f64; 3]> {
    let a = v.as_array().filter(|a| a.len() == 3)?;
    let mut out = [0.0; 3];
    for (o, x) in out.iter_mut().zip(a) {
        *o = x.as_f64().filter(|x| x.is_finite())?;
    }
    Some(out)
}

pub fn pins(look: &Value) -> bool {
    look.get(FIELD).is_some_and(|v| !v.is_null())
}

pub fn pinned(
    look: &Value,
    file_named: impl FnOnce(&str) -> Option<Vec<u8>>,
) -> Result<Option<Arc<Transform>>, Refused> {
    let Some(pin) = read(look.get(FIELD))? else {
        return Ok(None);
    };
    let bytes = deep_canvas::stored::read(&pin.asset, file_named).map_err(|u| {
        refused(
            u.code(),
            &format!("{FIELD}/asset"),
            "no stored file's bytes hash to this SHA-256",
        )
    })?;
    admit(&pin, &bytes).map(|t| Some(Arc::new(t)))
}

pub fn read(v: Option<&Value>) -> Result<Option<Pin>, Refused> {
    let Some(v) = v.filter(|v| !v.is_null()) else {
        return Ok(None);
    };
    let o = v.as_object().ok_or_else(|| {
        refused(
            LUT_INVALID,
            FIELD,
            "a color transform is {kind, asset, domain, interp}",
        )
    })?;
    if let Some(k) = o
        .keys()
        .find(|k| !matches!(k.as_str(), "kind" | "asset" | "domain" | "interp"))
    {
        return Err(refused(
            AMBIENT_REFUSED,
            &format!("{FIELD}/{k}"),
            "a color transform reads only the asset its SHA-256 pins: kind, asset, domain and interp",
        ));
    }
    let kind = match o.get("kind").and_then(Value::as_str) {
        Some("cube_3d") => Kind::Cube3d,
        Some("matrix_curve") => Kind::MatrixCurve,
        _ => {
            return Err(refused(
                LUT_INVALID,
                &format!("{FIELD}/kind"),
                "kind is cube_3d or matrix_curve",
            ))
        }
    };
    let asset = o.get("asset").and_then(Value::as_str).unwrap_or_default();
    let asset = asset.strip_prefix("sha256:").unwrap_or(asset);
    if !deep_canvas::stored::is_name(asset) {
        return Err(refused(
            AMBIENT_REFUSED,
            &format!("{FIELD}/asset"),
            "asset is the SHA-256 of a stored file, never a path or an environment variable",
        ));
    }
    let domain =
        match o.get("domain") {
            None | Some(Value::Null) => [[0.0; 3], [1.0; 3]],
            Some(d) => {
                let pair = d.as_array().filter(|a| a.len() == 2);
                let lo_hi = pair.and_then(|p| Some([rgb(&p[0])?, rgb(&p[1])?]));
                match lo_hi {
                    Some([lo, hi]) if (0..3).all(|i| lo[i] < hi[i]) => [lo, hi],
                    _ => return Err(refused(
                        LUT_INVALID,
                        &format!("{FIELD}/domain"),
                        "domain is [[min r, g, b], [max r, g, b]], finite, each min below its max",
                    )),
                }
            }
        };
    match o.get("interp") {
        None | Some(Value::Null) => {}
        Some(Value::String(s)) if s == "tetrahedral" => {}
        Some(_) => {
            return Err(refused(
                LUT_INVALID,
                &format!("{FIELD}/interp"),
                "interp is tetrahedral",
            ))
        }
    }
    Ok(Some(Pin {
        kind,
        asset: asset.to_string(),
        domain,
    }))
}

pub fn admit(pin: &Pin, bytes: &[u8]) -> Result<Transform, Refused> {
    let table = match pin.kind {
        Kind::Cube3d => cube(bytes, pin.domain)?,
        Kind::MatrixCurve => matrix_curve(bytes)?,
    };
    Ok(Transform {
        pin: pin.clone(),
        table,
    })
}

fn numbers<const N: usize>(words: &[&str], line: usize) -> Result<[f32; N], Refused> {
    if words.len() != N {
        return Err(invalid(format!(
            "line {line} has {} numbers where it needs {N}",
            words.len()
        )));
    }
    let mut out = [0.0; N];
    for (o, w) in out.iter_mut().zip(words) {
        *o = w
            .parse::<f32>()
            .ok()
            .filter(|x| x.is_finite())
            .ok_or_else(|| invalid(format!("line {line}: {w} is not a finite number")))?;
    }
    Ok(out)
}

fn cube(bytes: &[u8], domain: [[f64; 3]; 2]) -> Result<Table, Refused> {
    let text = std::str::from_utf8(bytes).map_err(|_| invalid("a .cube file is text"))?;
    let mut size: Option<usize> = None;
    let mut bounds = [[0.0f32; 3], [1.0; 3]];
    let mut rows: Vec<[f32; 3]> = Vec::new();
    for (i, raw) in text.lines().enumerate() {
        let line = i + 1;
        let words: Vec<&str> = raw.split_whitespace().collect();
        let Some(first) = words.first() else {
            continue;
        };
        if first.starts_with('#') || *first == "TITLE" {
            continue;
        }
        match *first {
            "LUT_3D_SIZE" => {
                let n = words
                    .get(1)
                    .filter(|_| words.len() == 2 && size.is_none() && rows.is_empty())
                    .and_then(|w| w.parse::<usize>().ok())
                    .ok_or_else(|| {
                        invalid(format!(
                            "line {line}: LUT_3D_SIZE is one whole number, once, before the rows"
                        ))
                    })?;
                if n > MAX_GRID {
                    return Err(refused(
                        LUT_SIZE_CAP,
                        &format!("{FIELD}/asset"),
                        format!("a {n}³ grid is past the {MAX_GRID}³ cap"),
                    ));
                }
                if n < 2 {
                    return Err(invalid(format!("line {line}: a grid is at least 2³")));
                }
                rows.reserve_exact(n * n * n);
                size = Some(n);
            }
            "LUT_1D_SIZE" => {
                return Err(invalid(
                    "a cube_3d transform takes LUT_3D_SIZE, not LUT_1D_SIZE",
                ))
            }
            "DOMAIN_MIN" => bounds[0] = numbers::<3>(&words[1..], line)?,
            "DOMAIN_MAX" => bounds[1] = numbers::<3>(&words[1..], line)?,
            _ => {
                let n = size.ok_or_else(|| {
                    invalid(format!("line {line}: a row comes before LUT_3D_SIZE"))
                })?;
                if rows.len() == n * n * n {
                    return Err(invalid(format!(
                        "line {line}: more than the {} rows LUT_3D_SIZE {n} holds",
                        n * n * n
                    )));
                }
                rows.push(numbers::<3>(&words, line)?);
            }
        }
    }
    let n = size.ok_or_else(|| invalid("a .cube file names its LUT_3D_SIZE"))?;
    if rows.len() != n * n * n {
        return Err(invalid(format!(
            "{} rows where LUT_3D_SIZE {n} needs {}",
            rows.len(),
            n * n * n
        )));
    }
    let pinned = domain.map(|b| b.map(|v| v as f32));
    if bounds != pinned {
        return Err(invalid(format!(
            "the file's domain {bounds:?} is not the look's {pinned:?}"
        )));
    }
    Ok(Table::Cube { size: n, rows })
}

fn matrix_curve(bytes: &[u8]) -> Result<Table, Refused> {
    let v: Value = serde_json::from_slice(bytes)
        .map_err(|_| invalid("a matrix_curve config is JSON {matrix, power}"))?;
    let row = |r: &Value| rgb(r).map(|r| r.map(|x| x as f32));
    let matrix = v["matrix"]
        .as_array()
        .filter(|m| m.len() == 3)
        .and_then(|m| Some([row(&m[0])?, row(&m[1])?, row(&m[2])?]))
        .ok_or_else(|| invalid("matrix is three rows of three finite numbers"))?;
    let power = row(&v["power"])
        .filter(|p| p.iter().all(|x| *x > 0.0 && x.is_finite()))
        .ok_or_else(|| invalid("power is three positive finite numbers"))?;
    Ok(Table::MatrixCurve { matrix, power })
}

impl Transform {
    pub fn apply(&self, x: [f64; 3]) -> [f64; 3] {
        let [lo, hi] = self.pin.domain;
        let t = [0, 1, 2].map(|i| {
            let v = (x[i] - lo[i]) / (hi[i] - lo[i]);
            if v.is_nan() {
                0.0
            } else {
                v.clamp(0.0, 1.0)
            }
        });
        match &self.table {
            Table::Cube { size, rows } => tetrahedral(*size, rows, t),
            Table::MatrixCurve { matrix, power } => [0, 1, 2].map(|r| {
                let m = matrix[r].map(f64::from);
                let v = (m[0] * t[0] + m[1] * t[1] + m[2] * t[2]).clamp(0.0, 1.0);
                ops::pow(v, f64::from(power[r]))
            }),
        }
    }
}

fn tetrahedral(n: usize, rows: &[[f32; 3]], t: [f64; 3]) -> [f64; 3] {
    let scale = (n - 1) as f64;
    let at = t.map(|v| v * scale);
    let base = at.map(|v| (v.floor() as usize).min(n - 2));
    let f = [0, 1, 2].map(|i| at[i] - base[i] as f64);
    let corner = |d: [usize; 3]| -> [f64; 3] {
        let i = (base[0] + d[0]) + ((base[1] + d[1]) + (base[2] + d[2]) * n) * n;
        rows[i].map(f64::from)
    };
    let [r, g, b] = f;
    let (w, a, c) = if r > g {
        if g > b {
            ([1.0 - r, r - g, g - b, b], [1, 0, 0], [1, 1, 0])
        } else if r > b {
            ([1.0 - r, r - b, b - g, g], [1, 0, 0], [1, 0, 1])
        } else {
            ([1.0 - b, b - r, r - g, g], [0, 0, 1], [1, 0, 1])
        }
    } else if b > g {
        ([1.0 - b, b - g, g - r, r], [0, 0, 1], [0, 1, 1])
    } else if b > r {
        ([1.0 - g, g - b, b - r, r], [0, 1, 0], [0, 1, 1])
    } else {
        ([1.0 - g, g - r, r - b, b], [0, 1, 0], [1, 1, 0])
    };
    let corners = [corner([0, 0, 0]), corner(a), corner(c), corner([1, 1, 1])];
    [0, 1, 2].map(|ch| (0..4).map(|k| w[k] * corners[k][ch]).sum())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_pin_that_names_no_hash_is_an_ambient_config() {
        for v in [
            json!({"kind": "cube_3d", "asset": "/etc/look.cube"}),
            json!({"kind": "cube_3d", "asset": "$OCIO"}),
            json!({"kind": "cube_3d", "asset": "a".repeat(64), "config": "env"}),
        ] {
            assert_eq!(read(Some(&v)).unwrap_err().code, AMBIENT_REFUSED);
        }
    }
}
