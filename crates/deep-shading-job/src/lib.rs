use deep_canvas_loop::count::{self, Counts, Edge, Opts, Prim, V3};
use deep_canvas_scene3d::gltf::{self, Raw};
use serde_json::{json, Map, Value};

pub const DEFECTS: [&str; 6] = [
    "non_manifold_edges",
    "non_manifold_vertices",
    "inconsistent_edges",
    "flipped_faces",
    "degenerate_faces",
    "boundary_edges",
];
const IDS: usize = 8;
const OPTS: Opts<'static> = Opts {
    weld: 0.00001,
    degenerate_area: 1e-12,
    normal_max: 30.0,
    corner_max: 30.0,
    planted: None,
};

struct Placed {
    node: String,
    prims: Vec<Prim>,
}

struct Part {
    name: String,
    prims: Vec<Prim>,
    counts: Counts,
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn point(w: &[[f64; 4]; 3], p: V3) -> V3 {
    [0, 1, 2].map(|r| w[r][0] * p[0] + w[r][1] * p[1] + w[r][2] * p[2] + w[r][3])
}

fn normal(w: &[[f64; 4]; 3], n: V3) -> V3 {
    let column = |c: usize| [w[0][c], w[1][c], w[2][c]];
    let [a, b, c] = [column(0), column(1), column(2)];
    let k = [cross(b, c), cross(c, a), cross(a, b)];
    [0, 1, 2].map(|r| k[0][r] * n[0] + k[1][r] * n[1] + k[2][r] * n[2])
}

fn fault(f: gltf::Fault) -> String {
    f.strip_prefix("params/sha256: ").unwrap_or(&f).to_string()
}

pub fn probe(glb: &[u8]) -> Result<gltf::Imported, String> {
    let scene = gltf::import(glb, "", 0, &|_| None).map_err(fault)?;
    match scene.dropped_primitives.first() {
        Some((p, why)) => Err(format!("primitive {p} isn't triangles ({why})")),
        None => Ok(scene),
    }
}

fn placed(glb: &[u8], scene: &gltf::Imported) -> Result<Vec<Placed>, String> {
    scene
        .nodes
        .iter()
        .map(|n| {
            let read = gltf::primitives(glb, &json!(n.index)).map_err(fault)?;
            let prims = read
                .primitives
                .into_iter()
                .enumerate()
                .map(|(p, raw)| match raw {
                    Raw::Triangles {
                        positions,
                        normals,
                        indices,
                    } => Ok(Prim {
                        positions: positions.iter().map(|x| point(&n.world, *x)).collect(),
                        normals: normals
                            .map(|ns| ns.iter().map(|x| normal(&n.world, *x)).collect()),
                        indices,
                    }),
                    Raw::Unread(why) => {
                        Err(format!("node {} primitive {p} isn't read ({why})", n.name))
                    }
                })
                .collect::<Result<_, _>>()?;
            Ok(Placed {
                node: n.name.clone(),
                prims,
            })
        })
        .collect()
}

fn parts(name: &str, placed: Vec<Placed>, each: bool) -> Vec<Part> {
    let groups: Vec<(String, Vec<Placed>)> = if each {
        placed
            .into_iter()
            .map(|p| (p.node.clone(), vec![p]))
            .collect()
    } else {
        vec![(name.to_string(), placed)]
    };
    groups
        .into_iter()
        .map(|(name, group)| {
            let prims: Vec<Prim> = group.into_iter().flat_map(|g| g.prims).collect();
            let counts = count::count(&prims.iter().collect::<Vec<_>>(), &OPTS);
            Part {
                name,
                prims,
                counts,
            }
        })
        .collect()
}

impl Part {
    fn face(&self, f: usize) -> String {
        let mut f = f;
        for (p, prim) in self.prims.iter().enumerate() {
            let n = prim.indices.len() / 3;
            if f < n {
                return format!("{p}:{f}");
            }
            f -= n;
        }
        String::new()
    }

    fn vertex(&self, w: u32) -> String {
        let mut i = self.counts.first[w as usize];
        for (p, prim) in self.prims.iter().enumerate() {
            if i < prim.positions.len() {
                return format!("{p}:{i}");
            }
            i -= prim.positions.len();
        }
        String::new()
    }

    fn edges(&self, es: &[Edge]) -> Vec<String> {
        es.iter()
            .take(IDS)
            .map(|e| format!("{}/{}", self.vertex(e[0]), self.vertex(e[1])))
            .collect()
    }

    fn named(&self, defect: &str) -> (usize, Vec<String>) {
        let c = &self.counts;
        let faces = |fs: &[usize]| fs.iter().take(IDS).map(|f| self.face(*f)).collect();
        match defect {
            "non_manifold_edges" => (
                c.non_manifold_edges.len(),
                self.edges(&c.non_manifold_edges),
            ),
            "non_manifold_vertices" => (
                c.non_manifold_vertices.len(),
                c.non_manifold_vertices
                    .iter()
                    .take(IDS)
                    .map(|v| self.vertex(*v))
                    .collect(),
            ),
            "inconsistent_edges" => (
                c.inconsistent_edges.len(),
                self.edges(&c.inconsistent_edges),
            ),
            "flipped_faces" => (c.flipped_faces.len(), faces(&c.flipped_faces)),
            "degenerate_faces" => (c.degenerate_faces.len(), faces(&c.degenerate_faces)),
            _ => (c.boundary_edges.len(), self.edges(&c.boundary_edges)),
        }
    }
}

fn files(call: &Value, key: &str) -> Result<Vec<(String, Vec<u8>, bool)>, String> {
    call[key]
        .as_array()
        .ok_or(format!("{key} is no list"))?
        .iter()
        .map(|f| {
            let name = f["name"]
                .as_str()
                .ok_or(format!("a file of {key} has no name"))?;
            let glb = f["glb"]
                .as_str()
                .and_then(deep_canvas::base64::decode)
                .ok_or(format!("{name} holds no base64 .glb"))?;
            Ok((name.to_string(), glb, f["each"].as_bool() == Some(true)))
        })
        .collect()
}

fn counted(counts: [usize; DEFECTS.len()]) -> Map<String, Value> {
    DEFECTS
        .iter()
        .zip(counts)
        .map(|(d, n)| (d.to_string(), json!(n)))
        .collect()
}

struct Measured {
    input: [usize; DEFECTS.len()],
    output: Option<[usize; DEFECTS.len()]>,
    added: Vec<Value>,
}

impl Measured {
    fn add(&mut self, name: &str, read: Vec<Placed>, each: bool) {
        let most = self.output.get_or_insert([0; DEFECTS.len()]);
        for part in parts(name, read, each) {
            for (k, d) in DEFECTS.iter().enumerate() {
                let (n, ids) = part.named(d);
                most[k] = most[k].max(n);
                if n > self.input[k] {
                    self.added.push(json!({"output": name, "part": part.name, "defect": d, "input": self.input[k], "count": n, "ids": ids}));
                }
            }
        }
    }
}

pub fn defects(call: &Value) -> Result<Value, String> {
    let outputs = files(call, "outputs")?;
    let mut input = [0usize; DEFECTS.len()];
    for (name, glb, _) in files(call, "inputs")? {
        let read = probe(&glb)
            .and_then(|scene| placed(&glb, &scene))
            .map_err(|why| format!("the input {name} isn't read: {why}"))?;
        for part in parts(&name, read, false) {
            for (k, d) in DEFECTS.iter().enumerate() {
                input[k] += part.named(d).0;
            }
        }
    }
    let mut measured = Measured {
        input,
        output: None,
        added: Vec::new(),
    };
    let first_measured = call["plant"].as_str() == Some("measure-before-probe");
    if first_measured {
        for (name, glb, each) in &outputs {
            let read = probe(glb)
                .and_then(|scene| placed(glb, &scene))
                .unwrap_or_default();
            measured.add(name, read, *each);
        }
    }
    let mut scenes = Vec::new();
    for (name, glb, each) in &outputs {
        match probe(glb) {
            Ok(scene) => scenes.push((name, glb, *each, scene)),
            Err(why) => {
                return Ok(json!({
                    "refused": {"output": name, "why": why},
                    "input": counted(input),
                    "output": measured.output.map(counted),
                }))
            }
        }
    }
    if !first_measured {
        for (name, glb, each, scene) in scenes {
            let read = placed(glb, &scene)
                .map_err(|why| format!("the output {name} isn't read: {why}"))?;
            measured.add(name, read, each);
        }
    }
    Ok(json!({
        "input": counted(input),
        "output": measured.output.map(counted),
        "added": measured.added,
    }))
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    #[no_mangle]
    pub extern "C" fn deep_shading_alloc(len: usize) -> *mut u8 {
        let mut v = Vec::<u8>::with_capacity(len);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_shading_free(ptr: *mut u8, len: usize) {
        drop(Vec::from_raw_parts(ptr, 0, len));
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_shading_defects(ptr: *mut u8, len: usize) -> u64 {
        let bytes = Vec::from_raw_parts(ptr, len, len);
        let answer = serde_json::from_slice::<serde_json::Value>(&bytes)
            .map_err(|e| format!("the call isn't JSON: {e}"))
            .and_then(|call| crate::defects(&call));
        let mut out = match answer {
            Ok(v) => [vec![0u8], v.to_string().into_bytes()].concat(),
            Err(why) => [vec![1u8], why.into_bytes()].concat(),
        };
        out.shrink_to_fit();
        let mut b = out.into_boxed_slice();
        let (p, n) = (b.as_mut_ptr(), b.len());
        std::mem::forget(b);
        ((p as u64) << 32) | n as u64
    }
}
