use serde_json::{json, Map, Value};

fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Object(a), Value::Object(b)) => {
            a.len() == b.len()
                && a.iter()
                    .zip(b)
                    .all(|((ka, va), (kb, vb))| ka == kb && same(va, vb))
        }
        (Value::Array(a), Value::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(a, b)| same(a, b))
        }
        (Value::Number(a), Value::Number(b)) => a.to_string() == b.to_string(),
        _ => a == b,
    }
}

pub(crate) fn diff(newer: &Value, older: &Value) -> Box<str> {
    delta(newer, older).to_string().into()
}

fn delta(newer: &Value, older: &Value) -> Value {
    if same(newer, older) {
        return json!({});
    }
    let (Value::Object(n), Value::Object(o)) = (newer, older) else {
        return json!({"=": older});
    };
    let mut changes = Map::new();
    for (k, v) in o {
        let change = match n.get(k) {
            Some(was) => delta(was, v),
            None => json!({"=": v}),
        };
        if !change.as_object().is_some_and(Map::is_empty) {
            changes.insert(k.clone(), change);
        }
    }
    for k in n.keys().filter(|k| !o.contains_key(*k)) {
        changes.insert(k.clone(), Value::Null);
    }
    let kept = n.keys().filter(|k| o.contains_key(*k));
    let added = o.keys().filter(|k| !n.contains_key(*k));
    let mut out = Map::from_iter([("+".to_string(), Value::Object(changes))]);
    if !kept.chain(added).eq(o.keys()) {
        out.insert("o".to_string(), json!(o.keys().collect::<Vec<_>>()));
    }
    Value::Object(out)
}

pub(crate) fn apply(value: &mut Value, delta: &str) {
    patch(value, &serde_json::from_str(delta).unwrap_or_default());
}

fn patch(value: &mut Value, delta: &Value) {
    if let Some(whole) = delta.get("=") {
        *value = whole.clone();
        return;
    }
    let (Some(Value::Object(changes)), Value::Object(map)) = (delta.get("+"), value) else {
        return;
    };
    for (k, change) in changes {
        match change {
            Value::Null => drop(map.shift_remove(k)),
            change => patch(map.entry(k.clone()).or_insert(Value::Null), change),
        }
    }
    if let Some(Value::Array(order)) = delta.get("o") {
        let mut sorted = Map::new();
        for k in order.iter().filter_map(Value::as_str) {
            if let Some(v) = map.shift_remove(k) {
                sorted.insert(k.to_string(), v);
            }
        }
        *map = sorted;
    }
}

#[derive(Default)]
pub(crate) struct Stack {
    newest: Option<Value>,
    older: Vec<Box<str>>,
}

impl Stack {
    pub(crate) fn count(&self) -> usize {
        self.older.len() + usize::from(self.newest.is_some())
    }

    pub(crate) fn push(&mut self, value: Value) {
        if let Some(newest) = &self.newest {
            self.older.push(diff(&value, newest));
        }
        self.newest = Some(value);
    }

    pub(crate) fn pop(&mut self) {
        let Some(delta) = self.older.pop() else {
            self.newest = None;
            return;
        };
        if let Some(newest) = self.newest.as_mut() {
            apply(newest, &delta);
        }
    }

    pub(crate) fn newest_first(&self) -> impl Iterator<Item = Value> + '_ {
        let mut at = self.newest.clone();
        let mut older = self.older.iter().rev();
        std::iter::from_fn(move || {
            let value = at.take()?;
            at = older.next().map(|delta| {
                let mut next = value.clone();
                apply(&mut next, delta);
                next
            });
            Some(value)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_stack_gives_back_each_value_it_holds_after_pushes_and_pops() {
        let values = [
            json!({"call": "deep_show", "doc": "d", "document": {"items": {"a": 1, "b": [1, 2]}}}),
            json!({"doc": "d", "call": "deep_show", "document": {"items": {"b": [2], "a": 1}}}),
            json!({"call": "patch", "ops": [{"op": "set"}]}),
            json!({"call": "deep_show", "doc": "d", "document": {"items": {"a": 1.5}}, "t": 3}),
        ];
        let mut stack = Stack::default();
        let mut model: Vec<Value> = Vec::new();
        let texts = |stack: &Stack| {
            stack
                .newest_first()
                .map(|v| v.to_string())
                .collect::<Vec<_>>()
        };
        let held = |model: &[Value]| model.iter().rev().map(Value::to_string).collect::<Vec<_>>();
        for (k, v) in values.iter().enumerate() {
            stack.push(v.clone());
            model.push(v.clone());
            if k == 2 {
                stack.pop();
                model.pop();
            }
            assert_eq!(texts(&stack), held(&model));
            assert_eq!(stack.count(), model.len());
        }
        while stack.count() > 0 {
            stack.pop();
            model.pop();
            assert_eq!(texts(&stack), held(&model));
        }
    }
}
