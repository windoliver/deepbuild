use super::*;

pub(super) fn puff(
    id: &str,
    params: &Value,
    pos: Vec3,
    path: &str,
    planted: Option<&str>,
) -> Result<Puff, Refused> {
    let field = |k: &str, default: f64, ok: fn(f64) -> bool| -> Result<f64, Refused> {
        match params.get(k) {
            None => Ok(default),
            Some(v) => num(Some(v)).filter(|x| ok(*x)).ok_or(Refused {
                code: "out_of_range",
                path: format!("{path}/{k}"),
            }),
        }
    };
    let left_out = if planted == Some("defaults_reader_falls_back_to_2") {
        2.0
    } else {
        1.0
    };
    let radius = field("radius", left_out, |r| r > 0.0)?;
    let light = params.get("light");
    let on = |k: &str, yes: &str| -> Result<bool, Refused> {
        match light.and_then(|l| l.get(k)) {
            None => Ok(true),
            Some(Value::String(s)) if s == yes => Ok(true),
            Some(Value::String(s)) if s == "none" => Ok(false),
            Some(_) => refused("out_of_range", format!("{path}/light/{k}")),
        }
    };
    let lf = |k: &str, default: f64| -> Result<f64, Refused> {
        match light.and_then(|l| l.get(k)) {
            None => Ok(default),
            Some(v) => num(Some(v))
                .filter(|x| (0.0..=1.0).contains(x))
                .ok_or(Refused {
                    code: "out_of_range",
                    path: format!("{path}/light/{k}"),
                }),
        }
    };
    let near_fade = match params.get("near_fade") {
        None => radius,
        Some(Value::String(s)) if s == "auto" => radius,
        Some(v) => num(Some(v)).filter(|x| *x >= 0.0).ok_or(Refused {
            code: "out_of_range",
            path: format!("{path}/near_fade"),
        })?,
    };
    Ok(Puff {
        id: id.to_string(),
        pos,
        radius,
        aspect: field("aspect", 1.6, |a| a > 0.0)?,
        density: field("density", 0.5, |d| (0.0..=1.0).contains(&d))?,
        bright: field("bright", 1.0, |b| b >= 0.0)?,
        seed: params.get("seed").and_then(Value::as_u64).unwrap_or(0) as u32,
        sun: on("sun", "key")?,
        ambient: on("ambient", "sky")?,
        phase: lf("phase", 0.5)?,
        shade: lf("shade", 0.6)?,
        near_fade,
    })
}
