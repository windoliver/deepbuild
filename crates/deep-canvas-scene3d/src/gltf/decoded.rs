use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;
use sha2::{Digest, Sha256};

use super::{bad, index_rows, numbers_in, split, topology, Fault};

#[derive(Clone, Debug, PartialEq)]
pub struct Attribute {
    pub width: usize,
    pub values: Vec<f64>,
}

impl Attribute {
    pub fn rows(&self) -> usize {
        self.values.len() / self.width.max(1)
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Decoded {
    pub indices: Vec<u32>,
    pub attributes: BTreeMap<String, Attribute>,
    pub targets: Vec<BTreeMap<String, Attribute>>,
}

pub struct File {
    pub doc: Value,
    pub bin: Vec<u8>,
}

pub fn width_of(ty: &str) -> Option<usize> {
    match ty {
        "SCALAR" => Some(1),
        "VEC2" => Some(2),
        "VEC3" => Some(3),
        "VEC4" | "MAT2" => Some(4),
        "MAT3" => Some(9),
        "MAT4" => Some(16),
        _ => None,
    }
}

pub fn open(bytes: &[u8]) -> Result<File, Fault> {
    let (doc, bin) = split(bytes)?;
    Ok(File {
        doc,
        bin: bin.into_owned(),
    })
}

impl File {
    pub fn accessor(&self, i: usize) -> Result<Attribute, Fault> {
        let width = self
            .doc
            .pointer(&format!("/accessors/{i}/type"))
            .and_then(Value::as_str)
            .and_then(width_of)
            .ok_or_else(|| bad(&format!("accessor {i}'s type")))?;
        Ok(Attribute {
            width,
            values: numbers_in(&self.doc, &self.bin, &[], i, width)?,
        })
    }

    fn attributes(&self, of: Option<&Value>) -> Result<BTreeMap<String, Attribute>, Fault> {
        let mut out = BTreeMap::new();
        for (name, i) in of.and_then(Value::as_object).into_iter().flatten() {
            let i = i
                .as_u64()
                .ok_or_else(|| bad(&format!("attribute {name}'s accessor")))?;
            out.insert(name.clone(), self.accessor(i as usize)?);
        }
        Ok(out)
    }

    pub fn primitive(&self, mesh: usize, k: usize) -> Result<Decoded, Fault> {
        let prim = self
            .doc
            .pointer(&format!("/meshes/{mesh}/primitives/{k}"))
            .ok_or_else(|| bad(&format!("mesh {mesh}'s primitive {k}")))?;
        let attributes = self.attributes(prim.get("attributes"))?;
        let rows = attributes.get("POSITION").map_or(0, Attribute::rows);
        let indices = match prim.get("indices").and_then(Value::as_u64) {
            Some(i) => index_rows(&self.doc, &self.bin, &[], i as usize)?,
            None => (0..rows as u32).collect(),
        };
        let targets = prim
            .get("targets")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|t| self.attributes(Some(t)))
            .collect::<Result<_, _>>()?;
        Ok(Decoded {
            indices: topology::triangles(prim, indices),
            attributes,
            targets,
        })
    }

    pub fn mesh(&self, mesh: usize) -> Result<Vec<Decoded>, Fault> {
        let n = self
            .doc
            .pointer(&format!("/meshes/{mesh}/primitives"))
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        (0..n).map(|k| self.primitive(mesh, k)).collect()
    }
}

pub fn keys(d: &Decoded) -> BTreeSet<String> {
    let targets = d
        .targets
        .iter()
        .enumerate()
        .flat_map(|(k, t)| t.keys().map(move |n| format!("targets/{k}/{n}")));
    d.attributes.keys().cloned().chain(targets).collect()
}

fn components(h: &mut Sha256, a: &Attribute) {
    for v in &a.values {
        h.update((*v as f32).to_le_bytes());
    }
}

pub fn attribute_hash(a: &Attribute) -> String {
    let mut h = Sha256::new();
    components(&mut h, a);
    hex(&h.finalize())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn geometry_hash(d: &Decoded, hashed: Option<&BTreeSet<String>>) -> String {
    let kept = |name: &String| hashed.is_none_or(|h| h.contains(name));
    let mut h = Sha256::new();
    for i in &d.indices {
        h.update(i.to_le_bytes());
    }
    for (name, a) in d.attributes.iter().filter(|(n, _)| kept(n)) {
        h.update(name.as_bytes());
        h.update([0]);
        components(&mut h, a);
    }
    for (k, target) in d.targets.iter().enumerate() {
        for (name, a) in target {
            let key = format!("targets/{k}/{name}");
            if !kept(&key) {
                continue;
            }
            h.update(key.as_bytes());
            h.update([0]);
            components(&mut h, a);
        }
    }
    hex(&h.finalize())
}

pub fn first_difference(a: &Decoded, b: &Decoded, hashed: &BTreeSet<String>) -> Option<String> {
    let same = |x: Option<&Attribute>, y: Option<&Attribute>| match (x, y) {
        (Some(x), Some(y)) => x.width == y.width && attribute_hash(x) == attribute_hash(y),
        (None, None) => true,
        _ => false,
    };
    if a.indices != b.indices {
        return Some("indices".into());
    }
    for name in hashed.iter().filter(|k| !k.starts_with("targets/")) {
        if !same(a.attributes.get(name), b.attributes.get(name)) {
            return Some(name.clone());
        }
    }
    for key in hashed.iter().filter(|k| k.starts_with("targets/")) {
        let mut parts = key.splitn(3, '/').skip(1);
        let (Some(k), Some(name)) = (
            parts.next().and_then(|k| k.parse::<usize>().ok()),
            parts.next(),
        ) else {
            continue;
        };
        if !same(
            a.targets.get(k).and_then(|t| t.get(name)),
            b.targets.get(k).and_then(|t| t.get(name)),
        ) {
            return Some(key.clone());
        }
    }
    None
}
