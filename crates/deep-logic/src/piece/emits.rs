use serde_json::{json, Map, Value};

use super::{refusal, Ty};

const ROW_COLUMNS: [&str; 5] = ["step", "t", "kind", "a", "b"];
const KIND_KEYS: [&str; 4] = ["fields", "max_per_step", "always_visible", "offset"];

#[derive(Clone, Debug)]
pub struct Emit {
    pub kind: String,
    pub fields: Vec<(String, Ty)>,
    pub max: u32,
    pub offset: bool,
}

impl Emit {
    fn fields_at(&self) -> usize {
        if self.offset {
            16
        } else {
            8
        }
    }

    pub fn row(&self) -> u32 {
        self.fields_at() as u32 + self.fields.iter().map(|(_, t)| t.size()).sum::<u32>()
    }

    pub fn size(&self) -> u32 {
        4 + self.max * self.row()
    }

    pub fn offset_of(&self, row: &[u8]) -> Option<u32> {
        self.offset
            .then(|| u32::from_le_bytes(row[8..12].try_into().expect("4 bytes")))
    }

    pub fn value(&self, row: &[u8]) -> Value {
        let u = |i: usize| u32::from_le_bytes(row[i..i + 4].try_into().expect("4 bytes"));
        let mut fields = Map::new();
        let mut at = self.fields_at();
        for (name, ty) in &self.fields {
            let n = ty.size() as usize;
            fields.insert(name.clone(), ty.value(&row[at..at + n]));
            at += n;
        }
        let mut value = json!({"kind": self.kind, "a": u(0), "b": u(4), "fields": fields});
        if let Some(offset) = self.offset_of(row) {
            value["offset"] = json!(offset);
        }
        value
    }

    pub fn web(&self) -> Value {
        let fields: Vec<Value> = (self.fields.iter())
            .map(|(n, t)| json!([n, t.name()]))
            .collect();
        json!({"kind": self.kind, "max": self.max, "row": self.row(), "size": self.size(),
            "offset": self.offset, "fields": fields})
    }
}

pub(super) fn emits_of(v: Option<&Value>) -> Result<Vec<Emit>, Vec<Value>> {
    let what = |kind: &str, w: String| refusal("emits", w, json!({"field": "emits", "kind": kind}));
    let kinds = match v {
        None => return Ok(Vec::new()),
        Some(Value::Object(k)) => k,
        Some(_) => {
            return Err(vec![what(
                "",
                "emits maps each kind to its fields and max_per_step".into(),
            )])
        }
    };
    let mut out = Vec::new();
    let mut refused = Vec::new();
    if kinds.len() > 64 {
        refused.push(what(
            "",
            format!("emits declares {} kinds, past 64", kinds.len()),
        ));
    }
    for (kind, e) in kinds {
        let other = e
            .as_object()
            .and_then(|o| o.keys().find(|k| !KIND_KEYS.contains(&k.as_str())));
        if let Some(k) = other {
            refused.push(what(
                kind,
                format!("{kind}: an emitted kind has no field {k}"),
            ));
            continue;
        }
        let max = e
            .get("max_per_step")
            .map_or(Some(16), Value::as_u64)
            .filter(|n| *n <= 1024);
        let Some(offset) = e.get("offset").map_or(Some(false), Value::as_bool) else {
            refused.push(what(kind, format!("{kind}: offset is true or false")));
            continue;
        };
        let fields: Option<Vec<(String, Ty)>> = match e.get("fields") {
            None => Some(Vec::new()),
            Some(Value::Object(f)) => f
                .iter()
                .map(|(n, t)| {
                    Some((
                        n.clone(),
                        t.as_str().and_then(Ty::named).filter(|t| *t != Ty::Quat)?,
                    ))
                })
                .collect(),
            Some(_) => None,
        };
        match (fields, max) {
            (Some(f), _) if f.len() > 8 => refused.push(what(
                kind,
                format!("{kind} declares {} fields, past 8", f.len()),
            )),
            (Some(f), _) if f.iter().any(|(n, _)| ROW_COLUMNS.contains(&n.as_str())) => refused
                .push(what(
                    kind,
                    format!(
                        "{kind}: a field can't be named step, t, kind, a or b, a row's own columns"
                    ),
                )),
            (Some(f), _) if offset && f.iter().any(|(n, _)| n == "offset") => refused.push(what(
                kind,
                format!("{kind}: with offset, a field can't be named offset, a row's own column"),
            )),
            (Some(fields), Some(max)) => out.push(Emit {
                kind: kind.clone(),
                fields,
                max: max as u32,
                offset,
            }),
            (None, _) => refused.push(what(
                kind,
                format!("{kind}: each field is bool, i32, f64, vec2 or vec3"),
            )),
            (_, None) => refused.push(what(kind, format!("{kind}: max_per_step is at most 1,024"))),
        }
    }
    if refused.is_empty() {
        Ok(out)
    } else {
        Err(refused)
    }
}
