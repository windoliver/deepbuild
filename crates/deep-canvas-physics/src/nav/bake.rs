use serde_json::{Map, Value};

pub struct Bake<'a> {
    steps: Vec<(i64, &'a Map<String, Value>)>,
    ranges: &'a Map<String, Value>,
}

impl<'a> Bake<'a> {
    pub fn read(v: &'a Value) -> Result<Bake<'a>, String> {
        let bad = || "the bake is no logic bake's {steps, ranges}".to_string();
        let mut steps = Vec::new();
        for s in v.get("steps").and_then(Value::as_array).ok_or_else(bad)? {
            let step = s.get("step").and_then(Value::as_i64).ok_or_else(bad)?;
            steps.push((
                step,
                s.get("arrays").and_then(Value::as_object).ok_or_else(bad)?,
            ));
        }
        steps.sort_by_key(|s| s.0);
        let ranges = v.get("ranges").and_then(Value::as_object).ok_or_else(bad)?;
        Ok(Bake { steps, ranges })
    }

    pub fn last(&self) -> Option<i64> {
        self.steps.last().map(|s| s.0)
    }

    pub fn changes(&self, path: &str) -> Vec<i64> {
        let (item, array) = path.split_once('.').unwrap_or((path, ""));
        let mut out: Vec<i64> = self
            .ranges
            .get(item)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|r| r.get("array").and_then(Value::as_str) == Some(array))
            .filter_map(|r| r.get("step").and_then(Value::as_i64))
            .collect();
        if out.is_empty() {
            out.extend(self.steps.first().map(|s| s.0));
        }
        out.sort_unstable();
        out.dedup();
        out
    }

    pub fn at(&self, path: &str, step: i64) -> Result<&'a [Value], String> {
        self.steps
            .iter()
            .rev()
            .filter(|s| s.0 <= step)
            .find_map(|s| s.1.get(path).and_then(Value::as_array))
            .map(Vec::as_slice)
            .ok_or_else(|| format!("the bake holds no array {path} at step {step}"))
    }
}
