use serde_json::Value;

pub type V3 = [f64; 3];
type Affine = [[f64; 4]; 3];

pub struct Part {
    pub name: String,
    pub node: usize,
    pub world: Affine,
    pub local: Vec<V3>,
    pub triangles: Vec<[u32; 3]>,
    pub skinned: bool,
}

const IDENTITY: Affine = [
    [1.0, 0.0, 0.0, 0.0],
    [0.0, 1.0, 0.0, 0.0],
    [0.0, 0.0, 1.0, 0.0],
];

fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

fn chunks(bytes: &[u8]) -> Option<(Value, &[u8])> {
    if bytes.get(0..4)? != b"glTF" || u32_at(bytes, 4)? != 2 {
        return None;
    }
    let json_len = u32_at(bytes, 12)? as usize;
    let doc = serde_json::from_slice(bytes.get(20..20 + json_len)?).ok()?;
    let at = 20 + json_len;
    let bin = match u32_at(bytes, at) {
        Some(n) => bytes.get(at + 8..at + 8 + n as usize)?,
        None => &[],
    };
    Some((doc, bin))
}

fn accessor<'a>(
    doc: &Value,
    bin: &'a [u8],
    k: usize,
) -> Option<(usize, usize, usize, u64, &'a [u8])> {
    let a = doc.get("accessors")?.get(k)?;
    let view = doc
        .get("bufferViews")?
        .get(a.get("bufferView")?.as_u64()? as usize)?;
    let size = match a.get("componentType")?.as_u64()? {
        5121 => 1,
        5123 => 2,
        _ => 4,
    };
    let width = match a.get("type")?.as_str()? {
        "SCALAR" => 1,
        "VEC3" => 3,
        _ => return None,
    };
    let stride = view
        .get("byteStride")
        .and_then(Value::as_u64)
        .map_or(size * width, |s| s as usize);
    let start = view.get("byteOffset").and_then(Value::as_u64).unwrap_or(0) as usize;
    let len = view.get("byteLength")?.as_u64()? as usize;
    let skip = a.get("byteOffset").and_then(Value::as_u64).unwrap_or(0) as usize;
    let count = a.get("count")?.as_u64()? as usize;
    Some((
        count,
        stride,
        size,
        a["componentType"].as_u64()?,
        bin.get(start..start + len)?.get(skip..)?,
    ))
}

fn positions(doc: &Value, bin: &[u8], k: usize) -> Option<Vec<V3>> {
    let (count, stride, _, kind, b) = accessor(doc, bin, k)?;
    if kind != 5126 {
        return None;
    }
    (0..count)
        .map(|i| {
            let f = |c: usize| {
                Some(f64::from(f32::from_le_bytes(
                    b.get(i * stride + 4 * c..i * stride + 4 * c + 4)?
                        .try_into()
                        .ok()?,
                )))
            };
            Some([f(0)?, f(1)?, f(2)?])
        })
        .collect()
}

fn indices(doc: &Value, bin: &[u8], k: usize) -> Option<Vec<u32>> {
    let (count, stride, size, _, b) = accessor(doc, bin, k)?;
    (0..count)
        .map(|i| {
            let at = i * stride;
            Some(match size {
                1 => u32::from(*b.get(at)?),
                2 => u32::from(u16::from_le_bytes(b.get(at..at + 2)?.try_into().ok()?)),
                _ => u32_at(b, at)?,
            })
        })
        .collect()
}

fn local(node: &Value) -> Affine {
    if let Some(m) = node
        .get("matrix")
        .and_then(Value::as_array)
        .filter(|m| m.len() == 16)
    {
        let m: Vec<f64> = m.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect();
        return [0, 1, 2].map(|r| [m[r], m[4 + r], m[8 + r], m[12 + r]]);
    }
    let read = |key: &str, d: &[f64]| -> Vec<f64> {
        node.get(key)
            .and_then(Value::as_array)
            .map_or(d.to_vec(), |a| {
                a.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect()
            })
    };
    let (t, q, s) = (
        read("translation", &[0.0; 3]),
        read("rotation", &[0.0, 0.0, 0.0, 1.0]),
        read("scale", &[1.0; 3]),
    );
    let (x, y, z, w) = (q[0], q[1], q[2], q[3]);
    let r = [
        [
            1.0 - 2.0 * (y * y + z * z),
            2.0 * (x * y - z * w),
            2.0 * (x * z + y * w),
        ],
        [
            2.0 * (x * y + z * w),
            1.0 - 2.0 * (x * x + z * z),
            2.0 * (y * z - x * w),
        ],
        [
            2.0 * (x * z - y * w),
            2.0 * (y * z + x * w),
            1.0 - 2.0 * (x * x + y * y),
        ],
    ];
    [0, 1, 2].map(|i| [r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]])
}

fn then(a: &Affine, b: &Affine) -> Affine {
    [0, 1, 2].map(|r| {
        let row = |c: usize| a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c];
        [row(0), row(1), row(2), row(3) + a[r][3]]
    })
}

pub fn placed(a: &Affine, p: V3) -> V3 {
    [0, 1, 2].map(|r| a[r][0] * p[0] + a[r][1] * p[1] + a[r][2] * p[2] + a[r][3])
}

fn walk(
    doc: &Value,
    bin: &[u8],
    n: usize,
    parent: &Affine,
    depth: usize,
    out: &mut Vec<Part>,
) -> Option<()> {
    let node = doc.get("nodes")?.get(n)?;
    let world = then(parent, &local(node));
    if depth > 64 {
        return None;
    }
    if let Some(m) = node.get("mesh").and_then(Value::as_u64) {
        let mut part = Part {
            name: node
                .get("name")
                .and_then(Value::as_str)
                .map_or_else(|| n.to_string(), String::from),
            node: n,
            world,
            local: Vec::new(),
            triangles: Vec::new(),
            skinned: node.get("skin").is_some(),
        };
        for p in doc
            .get("meshes")?
            .get(m as usize)?
            .get("primitives")?
            .as_array()?
        {
            if p.get("mode").and_then(Value::as_u64).unwrap_or(4) != 4 {
                continue;
            }
            let attributes = p.get("attributes")?;
            part.skinned |= attributes.get("JOINTS_0").is_some();
            let points = positions(doc, bin, attributes.get("POSITION")?.as_u64()? as usize)?;
            let base = part.local.len() as u32;
            let list = match p.get("indices").and_then(Value::as_u64) {
                Some(k) => indices(doc, bin, k as usize)?,
                None => (0..points.len() as u32).collect(),
            };
            if list.iter().any(|i| *i as usize >= points.len()) {
                return None;
            }
            part.local.extend(points);
            part.triangles
                .extend(list.as_chunks::<3>().0.iter().map(|t| t.map(|i| i + base)));
        }
        out.push(part);
    }
    for c in node
        .get("children")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        walk(doc, bin, c.as_u64()? as usize, &world, depth + 1, out)?;
    }
    Some(())
}

pub fn parts(bytes: &[u8]) -> Option<Vec<Part>> {
    let (doc, bin) = chunks(bytes)?;
    let scene = doc.get("scene").and_then(Value::as_u64).unwrap_or(0) as usize;
    let mut out = Vec::new();
    let nodes = doc
        .get("nodes")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let roots: Vec<usize> = match doc
        .get("scenes")
        .and_then(|s| s.get(scene))
        .and_then(|s| s.get("nodes"))
        .and_then(Value::as_array)
    {
        Some(roots) => roots
            .iter()
            .map(|r| r.as_u64().map(|r| r as usize))
            .collect::<Option<_>>()?,
        None => {
            let children: Vec<u64> = nodes
                .iter()
                .filter_map(|n| n.get("children")?.as_array())
                .flatten()
                .filter_map(Value::as_u64)
                .collect();
            (0..nodes.len())
                .filter(|n| !children.contains(&(*n as u64)))
                .collect()
        }
    };
    for r in roots {
        walk(&doc, bin, r, &IDENTITY, 0, &mut out)?;
    }
    Some(out)
}
