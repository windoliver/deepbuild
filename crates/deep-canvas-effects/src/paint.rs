use deep_canvas::registry::Raised;
use serde_json::{json, Value};

pub const KIND: &str = "paint.layer@1";
pub const BUILTIN: [&str; 4] = ["blob", "band", "drip", "speck"];
pub const SIZES: [u32; 2] = [2048, 4096];
pub const PADDING: u32 = 16;
pub const TILE: u32 = 64;
pub const MAX_TILES: u32 = 256;
pub const STAMP_BYTES: u64 = 32;
pub const MAX_KEYS: usize = 8;
pub const MAX_SHAPES: usize = 16;
pub const SAMPLE_AGE: f64 = 1.0 / 240.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Shape {
    pub name: String,
    pub keys: Vec<[f64; 2]>,
    pub metres: bool,
    pub lobes: f64,
    pub stretch: f64,
    pub drip: Option<[f64; 2]>,
    pub specks: u32,
}

impl Shape {
    pub fn settle(&self) -> f64 {
        let last = self.keys.last().map_or(0.0, |k| k[0]);
        let drip = self.drip.map_or(0.0, |d| d[1].max(DRIP_GROWS));
        let specks = if self.specks > 0 { SPECK_GROWS } else { 0.0 };
        last.max(drip).max(specks)
    }

    pub fn radius_at(&self, age: f64) -> f64 {
        let Some(first) = self.keys.first() else {
            return 0.0;
        };
        if age <= first[0] {
            return first[1];
        }
        for w in self.keys.windows(2) {
            let ([a0, r0], [a1, r1]) = (w[0], w[1]);
            if age <= a1 {
                return if a1 > a0 {
                    r0 + (r1 - r0) * ((age - a0) / (a1 - a0))
                } else {
                    r1
                };
            }
        }
        self.keys[self.keys.len() - 1][1]
    }

    pub fn reach(&self) -> f64 {
        let r = self.keys.iter().map(|k| k[1]).fold(0.0, f64::max) * (1.0 + self.lobes);
        let drip = self.drip.map_or(0.0, |d| d[0] + DRIP_WIDTH);
        let specks = if self.specks > 0 {
            SPECK_RING + SPECK_SIZE
        } else {
            0.0
        };
        (r * self.stretch).max(drip).max(specks)
    }

    pub fn shrinks(&self) -> Option<f64> {
        let end = self.settle() + 1.0;
        let steps = (end / SAMPLE_AGE).ceil() as u64;
        let mut before = self.radius_at(0.0);
        for k in 1..=steps {
            let age = k as f64 * SAMPLE_AGE;
            let r = self.radius_at(age);
            if r < before {
                return Some(age);
            }
            before = r;
        }
        None
    }
}

pub const DRIP_WIDTH: f64 = 0.22;
pub const SPECK_RING: f64 = 1.3;
pub const SPECK_SIZE: f64 = 0.2;
pub const DRIP_GROWS: f64 = 0.12;
pub const SPECK_GROWS: f64 = 0.08;

pub fn builtin(name: &str) -> Option<Shape> {
    let shape = |keys: &[[f64; 2]], lobes, stretch, drip, specks| Shape {
        name: name.to_string(),
        keys: keys.to_vec(),
        metres: false,
        lobes,
        stretch,
        drip,
        specks,
    };
    Some(match name {
        "blob" => shape(&[[0.0, 0.0], [0.06, 0.7], [0.18, 1.0]], 0.1, 1.0, None, 0),
        "band" => shape(&[[0.0, 0.0], [0.1, 1.0]], 0.04, 2.2, None, 0),
        "drip" => shape(&[[0.0, 0.0], [0.12, 0.8]], 0.06, 1.0, Some([1.6, 1.5]), 0),
        "speck" => shape(&[[0.0, 0.0], [0.05, 0.45]], 0.0, 1.0, None, 5),
        _ => return None,
    })
}

fn pack_shape(doc: &Value, name: &str) -> Result<Shape, String> {
    let entry = doc.get("shapes").and_then(|s| s.get(name)).ok_or_else(|| {
        format!(
            "{name} is neither a shipped shape ({}) nor in the document's shapes",
            BUILTIN.join(", ")
        )
    })?;
    let keys: Option<Vec<[f64; 2]>> = entry
        .get("radius")
        .and_then(Value::as_array)
        .map(|keys| {
            keys.iter()
                .map(|k| {
                    let a = k.as_array()?;
                    match (a.first()?.as_f64(), a.get(1)?.as_f64(), a.len()) {
                        (Some(age), Some(r), 2)
                            if age >= 0.0 && r >= 0.0 && r.is_finite() && age.is_finite() =>
                        {
                            Some([age, r])
                        }
                        _ => None,
                    }
                })
                .collect()
        })
        .unwrap_or(None);
    let keys = keys
        .filter(|k| !k.is_empty() && k.len() <= MAX_KEYS && k.windows(2).all(|w| w[1][0] > w[0][0]))
        .ok_or_else(|| {
            format!("{name}'s radius is 1 to {MAX_KEYS} keys [age s, metres] at rising ages")
        })?;
    Ok(Shape {
        name: name.to_string(),
        keys,
        metres: true,
        lobes: 0.0,
        stretch: 1.0,
        drip: None,
        specks: 0,
    })
}

#[derive(Clone, Debug, PartialEq)]
pub struct Layer {
    pub onto: Vec<String>,
    pub density: f64,
    pub size: u32,
    pub list: String,
    pub kind: String,
    pub shapes: Vec<Shape>,
}

pub struct Refused {
    pub code: &'static str,
    pub path: String,
    pub what: String,
    pub actual: Option<Value>,
}

fn refused(code: &'static str, path: String, what: String) -> Box<Refused> {
    Box::new(Refused {
        code,
        path,
        what,
        actual: None,
    })
}

pub fn layer_of(doc: &Value, id: &str, item: &Value) -> Result<Layer, Box<Refused>> {
    let path = format!("items/{id}/params");
    let p = &item["params"];
    let onto: Vec<String> = p["onto"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    if onto.is_empty() || p["onto"].as_array().is_some_and(|a| a.len() != onto.len()) {
        return Err(refused(
            "paint.onto",
            format!("{path}/onto"),
            "onto is a list of the item IDs whose faces the layer covers".into(),
        ));
    }
    for (k, o) in onto.iter().enumerate() {
        let kind = doc["items"][o]["kind"].as_str();
        if kind != Some("mark.box@1") {
            return Err(refused(
                "paint.onto",
                format!("{path}/onto/{k}"),
                format!(
                    "{o} is {}, and a paint layer covers the faces of mark.box@1 items",
                    kind.unwrap_or("no item")
                ),
            ));
        }
    }
    let density = p["density"]
        .as_f64()
        .filter(|d| d.is_finite() && *d > 0.0)
        .ok_or_else(|| {
            refused(
                "paint.density",
                format!("{path}/density"),
                "density is px per m, above 0".into(),
            )
        })?;
    let size = p["size"]
        .as_u64()
        .and_then(|s| SIZES.iter().copied().find(|x| u64::from(*x) == s))
        .ok_or_else(|| {
            refused(
                "paint.size",
                format!("{path}/size"),
                "size is 2048 or 4096".into(),
            )
        })?;
    let list = p["stamps"]["list"]
        .as_str()
        .filter(|l| l.ends_with(".occurrences"));
    let kind = p["stamps"]["kind"].as_str();
    let (Some(list), Some(kind)) = (list, kind) else {
        return Err(refused(
            "paint.stamps",
            format!("{path}/stamps"),
            "stamps is {list: <logic>.occurrences, kind}".into(),
        ));
    };
    let names: Vec<&str> = match p.get("shapes") {
        None | Some(Value::Null) => BUILTIN.to_vec(),
        Some(v) => v
            .as_array()
            .filter(|a| !a.is_empty() && a.len() <= MAX_SHAPES)
            .map(|a| a.iter().filter_map(Value::as_str).collect())
            .filter(|n: &Vec<&str>| n.len() == v.as_array().map_or(0, Vec::len))
            .ok_or_else(|| {
                refused(
                    "paint.shapes",
                    format!("{path}/shapes"),
                    format!("shapes is 1 to {MAX_SHAPES} shape names"),
                )
            })?,
    };
    let mut shapes = Vec::with_capacity(names.len());
    for (k, name) in names.iter().enumerate() {
        let shape = match builtin(name) {
            Some(s) => s,
            None => pack_shape(doc, name)
                .map_err(|what| refused("paint.shapes", format!("{path}/shapes/{k}"), what))?,
        };
        if let Some(age) = shape.shrinks() {
            return Err(Box::new(Refused {
                code: "paint.shape_shrinks",
                path: format!("{path}/shapes/{k}"),
                what: format!("{name}'s coverage shrinks at age {age:.3} s; a stamp's coverage never shrinks as it ages"),
                actual: Some(json!({"shape": name, "age": age})),
            }));
        }
        shapes.push(shape);
    }
    Ok(Layer {
        onto,
        density,
        size,
        list: list.to_string(),
        kind: kind.to_string(),
        shapes,
    })
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Bytes {
    pub key: u64,
    pub resolve: u64,
    pub stamps: u64,
    pub tiles: u64,
}

impl Bytes {
    pub fn of(size: u32, stamps: usize) -> Bytes {
        let half = u64::from(size / 2);
        Bytes {
            key: u64::from(size) * u64::from(size) * 4,
            resolve: half * half * 4 * 4 / 3,
            stamps: stamps as u64 * STAMP_BYTES,
            tiles: u64::from(MAX_TILES * TILE * TILE) * 4,
        }
    }

    pub fn total(&self) -> u64 {
        self.key + self.resolve + self.stamps + self.tiles
    }
}

pub fn bytes_of(item: &Value) -> f64 {
    let size = item["params"]["size"].as_u64().unwrap_or(0) as u32;
    if !SIZES.contains(&size) {
        return 0.0;
    }
    Bytes::of(size, 0).total() as f64
}

pub fn rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    match layer_of(doc, id, item) {
        Ok(_) => Vec::new(),
        Err(r) => vec![Raised {
            code: r.code,
            severity: "error",
            path: r.path,
            what: r.what,
            fix_ops: None,
            actual: r.actual,
        }],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_4096_layer_holds_its_key_resolve_and_tiles() {
        let b = Bytes::of(4096, 100_000);
        assert_eq!(b.key, 64 << 20);
        assert_eq!(b.tiles, 4 << 20);
        assert!(b.total() < 128_000_000, "{}", b.total());
    }
}
