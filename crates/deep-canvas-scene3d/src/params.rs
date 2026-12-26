use serde_json::Value;

pub(crate) fn bad(name: &str) -> String {
    format!("params/{name}")
}

pub(crate) fn number(
    p: &Value,
    name: &str,
    default: f64,
    ok: impl Fn(f64) -> bool,
) -> Result<f64, String> {
    match p.get(name) {
        None => Ok(default),
        Some(v) => v
            .as_f64()
            .filter(|x| x.is_finite() && ok(*x))
            .ok_or_else(|| bad(name)),
    }
}

pub(crate) fn num(p: &Value, name: &str, default: f64) -> Result<f64, String> {
    number(p, name, default, |_| true)
}

pub(crate) fn positive(p: &Value, name: &str, default: f64) -> Result<f64, String> {
    number(p, name, default, |x| x > 0.0)
}

pub(crate) fn count(
    p: &Value,
    name: &str,
    default: u64,
    min: u64,
    max: u64,
) -> Result<u64, String> {
    let n = match p.get(name) {
        None => default,
        Some(v) => v.as_u64().ok_or_else(|| bad(name))?,
    };
    (min..=max)
        .contains(&n)
        .then_some(n)
        .ok_or_else(|| bad(name))
}

pub(crate) fn text<'a>(
    p: &'a Value,
    name: &str,
    default: &'a str,
    of: &[&str],
) -> Result<&'a str, String> {
    let t = match p.get(name) {
        None => default,
        Some(v) => v.as_str().ok_or_else(|| bad(name))?,
    };
    of.contains(&t).then_some(t).ok_or_else(|| bad(name))
}

pub(crate) fn flag(p: &Value, name: &str, default: bool) -> Result<bool, String> {
    match p.get(name) {
        None => Ok(default),
        Some(v) => v.as_bool().ok_or_else(|| bad(name)),
    }
}

pub(crate) fn given(v: Option<&Value>) -> Option<&Value> {
    v.filter(|v| !v.is_null() && v.as_str() != Some("none"))
}

pub(crate) fn is_sha(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

pub(crate) fn pair(v: &Value) -> Option<[f64; 2]> {
    let a = v.as_array().filter(|a| a.len() == 2)?;
    Some([a[0].as_f64()?, a[1].as_f64()?]).filter(|p| p.iter().all(|x| x.is_finite()))
}
