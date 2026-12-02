use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Map, Value};

use super::{effectful, refs};

struct Canon<'a> {
    names: BTreeMap<String, String>,
    lines: &'a BTreeMap<String, (u32, u32)>,
    n: usize,
}

fn sorted(v: &Value) -> Value {
    match v {
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            Value::Object(
                keys.into_iter()
                    .map(|k| (k.clone(), sorted(&o[k])))
                    .collect(),
            )
        }
        Value::Array(a) => Value::Array(a.iter().map(sorted).collect()),
        Value::Number(n) if n.is_f64() => n.as_f64().map_or(v.clone(), |x| {
            let y = f64::from(x as f32);
            if y.fract() == 0.0 && y.abs() < 9.0e15 {
                json!(y as i64)
            } else {
                json!(y)
            }
        }),
        _ => v.clone(),
    }
}

fn deps(s: &Value) -> Vec<String> {
    let mut out = Vec::new();
    let args = sorted(&s["args"]);
    for (k, v) in args.as_object().into_iter().flatten() {
        if k == "body" || k == "accumulate" {
            continue;
        }
        refs(v, &mut out);
    }
    for (_, a) in s["args"]["accumulate"].as_object().into_iter().flatten() {
        refs(a, &mut out);
    }
    if let Some(w) = s.get("when") {
        refs(w, &mut out);
    }
    for b in s["args"]["body"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(_, b)| b)
    {
        out.extend(deps(b));
    }
    out
}

impl Canon<'_> {
    fn visit(
        &mut self,
        id: &str,
        steps: &Map<String, Value>,
        order: &mut Vec<String>,
        seen: &mut BTreeSet<String>,
    ) {
        if !steps.contains_key(id) || !seen.insert(id.to_string()) {
            return;
        }
        for d in deps(&steps[id]) {
            self.visit(&d, steps, order, seen);
        }
        order.push(id.to_string());
    }

    fn list(&mut self, steps: &Map<String, Value>, roots: Vec<String>) -> Vec<Value> {
        let mut order = Vec::new();
        let mut seen = BTreeSet::new();
        for r in roots {
            self.visit(&r, steps, &mut order, &mut seen);
        }
        for id in &order {
            self.names.insert(id.clone(), format!("@{}", self.n));
            self.n += 1;
        }
        order.iter().map(|id| self.step(id, &steps[id])).collect()
    }

    fn step(&mut self, id: &str, s: &Value) -> Value {
        let mut c = Map::new();
        c.insert("op".into(), s["op"].clone());
        let mut args = match &s["args"] {
            Value::Null => json!({}),
            a => sorted(a),
        };
        if let Some(body) = s["args"]["body"].as_object() {
            let me = self.names[id].clone();
            let accs: Vec<String> = s["args"]["accumulate"]
                .as_object()
                .map(|a| a.keys().cloned().collect())
                .unwrap_or_default();
            for (k, acc) in accs.iter().enumerate() {
                self.names.insert(acc.clone(), format!("{me}a{k}"));
            }
            if let Some(ix) = s["args"]["index"].as_str() {
                self.names.insert(ix.to_string(), format!("{me}i"));
            }
            let mut roots: Vec<String> = accs.clone();
            if let Some(st) = s["args"].get("stop_if") {
                refs(st, &mut roots);
            }
            let mut effects: Vec<&String> = body
                .iter()
                .filter(|(_, b)| effectful(b))
                .map(|(k, _)| k)
                .collect();
            effects.sort();
            roots.extend(effects.into_iter().cloned());
            let list = self.list(body, roots);
            if let Some(o) = args.as_object_mut() {
                o.remove("body");
            }
            args = self.rename(&args, None);
            args["body"] = Value::Array(list);
        } else {
            args = self.rename(&args, None);
        }
        c.insert("args".into(), args);
        for k in ["when", "params"] {
            if let Some(x) = s.get(k) {
                c.insert(k.into(), self.rename(&sorted(x), None));
            }
        }
        if let Some((l, col)) = self.lines.get(id) {
            c.insert("line".into(), json!(l));
            c.insert("column".into(), json!(col));
        }
        Value::Object(c)
    }

    fn rename(&self, v: &Value, key: Option<&str>) -> Value {
        match v {
            Value::String(s) => {
                if key == Some("pick") {
                    return json!(s
                        .chars()
                        .map(|c| match c {
                            'r' => 'x',
                            'g' => 'y',
                            'b' => 'z',
                            'a' => 'w',
                            c => c,
                        })
                        .collect::<String>());
                }
                if key.is_some_and(|k| crate::graph::LITERAL_FIELDS.contains(&k)) {
                    return v.clone();
                }
                let (head, port) = s
                    .split_once('.')
                    .map_or((s.as_str(), None), |(h, p)| (h, Some(p)));
                match (self.names.get(head), port) {
                    (Some(n), Some(p)) => json!(format!("{n}.{p}")),
                    (Some(n), None) => json!(n),
                    _ => v.clone(),
                }
            }
            Value::Array(a) => Value::Array(a.iter().map(|x| self.rename(x, key)).collect()),
            Value::Object(o) => Value::Object(
                o.iter()
                    .map(|(k, x)| {
                        let name = if key == Some("accumulate") {
                            self.names.get(k).cloned().unwrap_or(k.clone())
                        } else {
                            k.clone()
                        };
                        (name, self.rename(x, Some(k.as_str())))
                    })
                    .collect(),
            ),
            _ => v.clone(),
        }
    }
}

pub fn canonical_lined(op: &Value, lines: &BTreeMap<String, (u32, u32)>) -> Value {
    run(op, lines).0
}

fn plain(v: &Value) -> Value {
    match v {
        Value::String(s) if s.starts_with('@') => json!(format!("s{}", &s[1..])),
        Value::Array(a) => Value::Array(a.iter().map(plain).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, x)| (k.clone(), plain(x))).collect()),
        _ => v.clone(),
    }
}

fn renamed(steps: &Map<String, Value>, c: &Canon) -> Map<String, Value> {
    steps
        .iter()
        .filter_map(|(id, s)| {
            let name = c.names.get(id)?;
            let mut step = s.clone();
            let body = s["args"]["body"].as_object().map(|b| renamed(b, c));
            let mut args = s["args"].clone();
            if let Some(o) = args.as_object_mut() {
                o.remove("body");
            }
            let mut args = plain(&c.rename(&sorted(&args), None));
            if let Some(acc) = args.get_mut("accumulate").and_then(Value::as_object_mut) {
                *acc = acc
                    .iter()
                    .map(|(k, v)| {
                        (
                            plain(&json!(k)).as_str().unwrap_or(k).to_string(),
                            v.clone(),
                        )
                    })
                    .collect();
            }
            if let Some(b) = body {
                args["body"] = Value::Object(b);
            }
            step["args"] = args;
            if let Some(w) = s.get("when") {
                step["when"] = plain(&c.rename(w, None));
            }
            Some((
                plain(&json!(name)).as_str().unwrap_or(name).to_string(),
                step,
            ))
        })
        .collect()
}

pub fn canonical_op(op: &Value) -> Value {
    let none = BTreeMap::new();
    let (c, canon) = run(op, &none);
    let steps = op["steps"].as_object().cloned().unwrap_or_default();
    let mut out = op.clone();
    out["steps"] = Value::Object(renamed(&steps, &canon));
    let mut outputs = op["outputs"].as_object().cloned().unwrap_or_default();
    for (k, v) in c["outputs"].as_object().into_iter().flatten() {
        outputs.insert(k.clone(), plain(v));
    }
    out["outputs"] = Value::Object(outputs);
    out
}

fn run<'a>(op: &Value, lines: &'a BTreeMap<String, (u32, u32)>) -> (Value, Canon<'a>) {
    let steps = op["steps"].as_object().cloned().unwrap_or_default();
    let outputs = op["outputs"].as_object().cloned().unwrap_or_default();
    let mut roots: Vec<String> = Vec::new();
    let mut names: Vec<&String> = outputs.keys().collect();
    names.sort();
    for k in names {
        refs(&outputs[k], &mut roots);
    }
    let mut effects: Vec<&String> = steps
        .iter()
        .filter(|(_, s)| effectful(s))
        .map(|(k, _)| k)
        .collect();
    effects.sort();
    roots.extend(effects.into_iter().cloned());
    let mut c = Canon {
        names: BTreeMap::new(),
        lines,
        n: 0,
    };
    let list = c.list(&steps, roots);
    let outs: Map<String, Value> = outputs
        .iter()
        .filter(|(_, v)| {
            v.as_str()
                .is_some_and(|s| c.names.contains_key(s.split('.').next().unwrap_or(s)))
        })
        .map(|(k, v)| (k.clone(), c.rename(v, None)))
        .collect();
    let hashed: Vec<Value> = list.iter().map(unlined).collect();
    let hash = deep_canvas::canon::sha256_hex(
        json!({"steps": hashed, "outputs": sorted(&Value::Object(outs.clone()))})
            .to_string()
            .as_bytes(),
    );
    (json!({"hash": hash, "steps": list, "outputs": outs}), c)
}

fn unlined(s: &Value) -> Value {
    match s {
        Value::Object(o) => Value::Object(
            o.iter()
                .filter(|(k, _)| *k != "line" && *k != "column")
                .map(|(k, v)| (k.clone(), unlined(v)))
                .collect(),
        ),
        Value::Array(a) => Value::Array(a.iter().map(unlined).collect()),
        _ => s.clone(),
    }
}
