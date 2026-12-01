use std::collections::BTreeMap;

use serde_json::Value;

pub(crate) fn rect(value: Option<&Value>) -> Option<[f64; 4]> {
    let parts: Vec<f64> = value?
        .as_array()?
        .iter()
        .map(Value::as_f64)
        .collect::<Option<_>>()?;
    let r = <[f64; 4]>::try_from(parts.as_slice()).ok()?;
    (r.iter().all(|v| v.is_finite()) && r[2] > 0.0 && r[3] > 0.0).then_some(r)
}

pub(crate) fn strings(value: Option<&Value>) -> Option<Vec<String>> {
    match value {
        None => Some(Vec::new()),
        Some(v) => v
            .as_array()?
            .iter()
            .map(|s| s.as_str().map(str::to_string))
            .collect(),
    }
}

pub(crate) fn eval_rows(rows: &Value) -> Option<BTreeMap<String, Vec<String>>> {
    rows.as_object()?
        .iter()
        .map(|(set, columns)| {
            let columns = columns
                .as_array()?
                .iter()
                .map(|c| Some(c.as_str()?.to_string()));
            Some((set.clone(), columns.collect::<Option<Vec<_>>>()?))
        })
        .collect()
}
