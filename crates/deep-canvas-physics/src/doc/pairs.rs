use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{join, Material, Reader, Soft, World};

pub const MOST_PAIRS: usize = 64;

#[derive(Clone, Debug, PartialEq)]
pub struct Pair {
    pub between: [String; 2],
    pub friction: Option<f64>,
    pub restitution: Option<f64>,
}

impl Pair {
    pub fn key(&self) -> (&str, &str) {
        let [a, b] = &self.between;
        (a.min(b), a.max(b))
    }

    pub fn named(&self, i: usize) -> String {
        let [a, b] = &self.between;
        format!("contact_pairs/{i} [{a}, {b}]")
    }
}

pub fn row_naming<'w>(w: &'w World, m: &str) -> Option<(usize, &'w Pair)> {
    let mut rows = w.contact_pairs.iter().enumerate();
    rows.find(|(_, p)| p.between.iter().any(|x| x == m))
}

impl Reader {
    pub(super) fn pairs(
        &mut self,
        m: &Map<String, Value>,
        materials: &BTreeMap<String, Material>,
        soft: &BTreeMap<String, Soft>,
    ) -> Vec<Pair> {
        let Some(v) = m.get("contact_pairs") else {
            return Vec::new();
        };
        let rows = match v.as_array() {
            Some(a) if a.len() <= MOST_PAIRS => a,
            _ => {
                let what = format!("contact_pairs must be a list of at most {MOST_PAIRS} rows");
                self.refuse("out_of_range", "contact_pairs".into(), v, what);
                return Vec::new();
            }
        };
        let mut out: Vec<Pair> = Vec::new();
        for (i, row) in rows.iter().enumerate() {
            let p = format!("contact_pairs/{i}");
            let o = &self.obj(row, &p, &["between", "friction", "restitution"]);
            let Some(between) = self.between(o, &p) else {
                continue;
            };
            let mut pair = Pair {
                between,
                friction: None,
                restitution: None,
            };
            let named = pair.named(i);
            pair.friction = self.coefficient(o, "friction", &p, &named);
            pair.restitution = self.coefficient(o, "restitution", &p, &named);
            if let Some(j) = out.iter().position(|q| q.key() == pair.key()) {
                let first = out[j].named(j);
                let what =
                    format!("{named} names the pair {first} already names; a pair takes one row");
                self.refuse("out_of_range", join(&p, "between"), &o["between"], what);
            }
            for (k, x) in pair.between.iter().enumerate() {
                let at = format!("{p}/between/{k}");
                if !materials.contains_key(x) {
                    let what = format!(
                        "{named} names {x:?}, which is not a contact material of this world"
                    );
                    self.refuse("ref_unresolved", at, &Value::from(x.as_str()), what);
                } else if let Some((s, _)) =
                    soft.iter().find(|(_, s)| s.material.as_ref() == Some(x))
                {
                    let what = format!("{named} names {x}, the contact material of soft body {s}; a soft body's pairs take no row");
                    self.refuse("physics.unsupported", at, &Value::from(x.as_str()), what);
                }
            }
            out.push(pair);
        }
        out
    }

    fn coefficient(
        &mut self,
        o: &Map<String, Value>,
        key: &str,
        p: &str,
        named: &str,
    ) -> Option<f64> {
        let v = o.get(key)?;
        match v.as_f64() {
            Some(x) if x >= 0.0 && x.is_finite() => Some(x),
            _ => {
                let what =
                    format!("{named}'s {key} is {v}; a row's {key} is a number at or above 0");
                self.refuse("out_of_range", join(p, key), v, what);
                None
            }
        }
    }

    fn between(&mut self, o: &Map<String, Value>, p: &str) -> Option<[String; 2]> {
        let v = o.get("between").unwrap_or(&Value::Null);
        let two = v.as_array().filter(|a| a.len() == 2).and_then(|a| {
            a.iter()
                .map(|x| x.as_str().map(String::from))
                .collect::<Option<Vec<String>>>()
        });
        match two {
            Some(ids) => Some([ids[0].clone(), ids[1].clone()]),
            None => {
                let what = format!("{p}/between must name two contact materials");
                self.refuse("out_of_range", join(p, "between"), v, what);
                None
            }
        }
    }
}
