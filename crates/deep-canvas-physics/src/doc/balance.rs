use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{join, Output, Reader};

#[derive(Clone, Debug, PartialEq)]
pub enum Within {
    Relative(f64),
    Amount(f64),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Balance {
    pub name: String,
    pub terms: Vec<String>,
    pub equals: f64,
    pub within: Within,
    pub from: Option<Value>,
    pub until: Option<Value>,
}

fn amount(text: &str) -> Option<f64> {
    text.split_whitespace().next()?.parse().ok()
}

impl Reader {
    pub(super) fn balances(
        &mut self,
        m: &Map<String, Value>,
        outputs: &BTreeMap<String, Output>,
    ) -> Vec<Balance> {
        let mut out = Vec::new();
        let written = m.get("balance").and_then(Value::as_array);
        for (i, v) in written.into_iter().flatten().enumerate() {
            let p = format!("balance/{i}");
            let fields = ["name", "terms", "equals", "within", "from", "until"];
            let b = self.obj(v, &p, &fields);
            let name = b.get("name").and_then(Value::as_str).unwrap_or_default();
            let mut terms = Vec::new();
            let listed = b.get("terms").and_then(Value::as_array);
            for (j, t) in listed.into_iter().flatten().enumerate() {
                match t.as_str().filter(|id| outputs.contains_key(*id)) {
                    Some(id) => terms.push(id.to_string()),
                    None => {
                        let what = format!("{t} names no output of this world");
                        self.refuse("ref_unresolved", format!("{p}/terms/{j}"), t, what);
                    }
                }
            }
            let equals = match b.get("equals") {
                Some(Value::Number(n)) => n.as_f64(),
                Some(Value::String(text)) => super::data::compile(text)
                    .ok()
                    .filter(|e| e.vars.is_empty())
                    .map(|e| e.eval_num(&[])),
                _ => None,
            };
            let within = match b.get("within") {
                Some(Value::Number(n)) => n.as_f64().map(Within::Relative),
                Some(Value::String(text)) => amount(text).map(Within::Amount),
                _ => None,
            };
            let (Some(equals), Some(within), false) = (equals, within, name.is_empty()) else {
                let what = format!(
                    "{p} is {{name, terms, equals, within}}: equals an expression over constants, within a number or an amount in the terms' unit"
                );
                self.refuse("out_of_range", join(&p, "equals"), v, what);
                continue;
            };
            out.push(Balance {
                name: name.to_string(),
                terms,
                equals,
                within,
                from: b.get("from").cloned(),
                until: b.get("until").cloned(),
            });
        }
        out
    }
}
