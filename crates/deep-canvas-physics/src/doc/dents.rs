use std::collections::BTreeMap;

use deep_canvas::{base64, ops};
use serde_json::{json, Map, Value};

use super::{join, BodyKind, Reader};

type V3 = [f64; 3];

#[derive(Clone, Debug, PartialEq)]
pub struct Dents {
    pub items: Vec<String>,
    pub from: f64,
    pub per: f64,
    pub radius: f64,
    pub cap: f64,
    pub panels: BTreeMap<String, Panel>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Panel {
    pub vertices: Vec<V3>,
    pub item_from_body: [V3; 3],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Dent {
    pub point: V3,
    pub inward: V3,
    pub speed: f64,
}

fn length(v: V3) -> f64 {
    ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
}

impl Panel {
    pub fn json(&self) -> Value {
        let bytes: Vec<u8> = self
            .vertices
            .iter()
            .flatten()
            .flat_map(|x| x.to_le_bytes())
            .collect();
        json!({"vertices": base64::encode(&bytes), "item_from_body": self.item_from_body})
    }

    fn read(v: &Value) -> Option<Panel> {
        let bytes = base64::decode(v.get("vertices")?.as_str()?)?;
        let numbers: Vec<f64> = bytes
            .as_chunks::<8>()
            .0
            .iter()
            .map(|b| f64::from_le_bytes(*b))
            .collect();
        Some(Panel {
            vertices: numbers.as_chunks::<3>().0.to_vec(),
            item_from_body: serde_json::from_value(v.get("item_from_body")?.clone()).ok()?,
        })
    }

    pub fn into_item(&self, v: V3) -> V3 {
        self.item_from_body
            .map(|r| r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
    }
}

impl Dent {
    pub fn numbers(&self) -> [f64; 7] {
        let ([x, y, z], [u, v, w]) = (self.point, self.inward);
        [x, y, z, u, v, w, self.speed]
    }

    pub fn of([x, y, z, u, v, w, speed]: [f64; 7]) -> Dent {
        Dent {
            point: [x, y, z],
            inward: [u, v, w],
            speed,
        }
    }
}

impl Dents {
    pub fn depth(&self, vertex: V3, dent: &Dent) -> f64 {
        let away = length([0, 1, 2].map(|i| vertex[i] - dent.point[i]));
        let near = (1.0 - away / self.radius).max(0.0);
        self.per * (dent.speed - self.from).max(0.0) * near * near
    }

    pub fn reaches(&self, dent: &Dent) -> bool {
        let mut vertices = self.panels.values().flat_map(|p| &p.vertices);
        vertices.any(|v| self.depth(*v, dent) > 0.0)
    }

    pub fn offsets(&self, item: &str, dents: &[Dent]) -> Vec<V3> {
        let moved = |v: &V3| {
            let mut sum = [0.0; 3];
            for d in dents {
                let depth = self.depth(*v, d);
                (0..3).for_each(|i| sum[i] += depth * d.inward[i]);
            }
            let long = length(sum);
            if long > self.cap {
                return sum.map(|x| x * (self.cap / long));
            }
            sum
        };
        let panel = self.panels.get(item);
        panel.map_or_else(Vec::new, |p| p.vertices.iter().map(moved).collect())
    }
}

pub fn deepest(offsets: &[V3]) -> f64 {
    offsets.iter().map(|o| length(*o)).fold(0.0, f64::max)
}

impl Reader {
    pub(super) fn dents(
        &mut self,
        b: &Map<String, Value>,
        p: &str,
        kind: BodyKind,
    ) -> Option<Dents> {
        let v = b.get("dents")?;
        let dp = join(p, "dents");
        if kind != BodyKind::Dynamic || self.flat {
            let what = format!("{dp} dents the panels of a dynamic or vehicle body of a 3D world, and {p} isn't one");
            self.refuse("out_of_range", dp, v, what);
            return None;
        }
        let keys = ["items", "from", "per", "radius", "cap", "panels"];
        let m = &self.obj(v, &dp, &keys);
        let named = m.get("items").and_then(Value::as_array);
        let items: Vec<String> = named
            .into_iter()
            .flatten()
            .filter_map(|i| i.as_str().map(String::from))
            .collect();
        if items.is_empty() || Some(items.len()) != named.map(Vec::len) {
            let at = m.get("items").unwrap_or(&Value::Null);
            let what = format!("{dp} needs items: the IDs of the panels it dents");
            self.refuse("physics.missing_field", join(&dp, "items"), at, what);
        }
        let panels = m.get("panels").and_then(Value::as_object);
        Some(Dents {
            items,
            from: self.num(m, "from", &dp, 3.0, 0.0, f64::MAX),
            per: self.num(m, "per", &dp, 0.01, 0.0, f64::MAX),
            radius: self.num(m, "radius", &dp, 0.35, f64::MIN_POSITIVE, f64::MAX),
            cap: self.num(m, "cap", &dp, 0.12, 0.0, f64::MAX),
            panels: panels
                .into_iter()
                .flatten()
                .filter_map(|(id, v)| Some((id.clone(), Panel::read(v)?)))
                .collect(),
        })
    }
}
