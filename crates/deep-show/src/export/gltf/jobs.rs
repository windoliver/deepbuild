use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use deep_canvas::base64;
use deep_canvas_scene3d::gltf::decoded;
use serde_json::{json, Map, Value};

use super::profile::{self, Engine};
use super::write::{Gltf, Role, View};

const MAPS: [&str; 5] = ["base_color", "normal", "metallic", "roughness", "emission"];
const KINDS: [&str; 5] = ["unwrap", "bake", "pack", "tangents", "simplify"];
const PACK: &str = "deep-pack@1.0.0";

const RESOLVE: &str = r#"
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { DEEP_JOB_PACKAGE: dir, DEEP_JOB_KIND: kind, DEEP_JOB_TOOL: tool, DEEP_JOB_PARAMS: given } = process.env;
const kinds = {};
const tools = [];
const deep = new Proxy({}, { get: (_, k) => (k === 'registerJob' ? async (n, d) => { kinds[n] = d; } : k === 'registerJobTool' ? async (n, d) => { tools.push({ kind: n, ...d }); } : async () => undefined) });
await (await import(pathToFileURL(join(dir, 'index.ts')).href)).default(deep);
const held = tools.find((t) => t.kind === kind && t.tool === tool);
const schema = kinds[kind]?.schema;
if (!held || !schema || typeof held.run?.dir !== 'string') {
  process.stderr.write(`${dir} registers no ${tool} of ${kind} that runs as its own files`);
  process.exit(2);
}
const params = JSON.parse(given);
for (const [n, p] of Object.entries(schema.params?.properties ?? {})) if (!(n in params) && p !== null && typeof p === 'object' && 'default' in p) params[n] = p.default;
const many = Object.entries(schema.inputs ?? {}).filter(([, d]) => d?.many === true).map(([n]) => n);
process.stdout.write(JSON.stringify({ node: process.execPath, dir: join(dir, held.run.dir), entry: held.run.entry, params, many, takes: Object.keys(schema.inputs ?? {}), makes: Object.keys(kinds[kind].outputs) }));
"#;

pub(super) struct Job {
    id: String,
    kind: String,
    tool: String,
    params: Value,
    input: Vec<String>,
    out: Vec<String>,
}

pub(super) struct Textures {
    size: Option<u64>,
    maps: Vec<String>,
    uv: u64,
}

pub(super) struct Ask {
    jobs: Vec<Job>,
    levels: Vec<u64>,
    textures: Option<Textures>,
}

fn textures_of(t: &Value) -> Result<Textures, String> {
    let size = match t.get("size") {
        None => None,
        Some(s) => Some(
            s.as_u64()
                .filter(|s| *s > 0)
                .ok_or("gltf.textures.size is the maps' size in pixels")?,
        ),
    };
    let maps: Vec<String> = t
        .get("maps")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|m| m.as_str().filter(|m| MAPS.contains(m)).map(str::to_string))
        .collect::<Option<_>>()
        .filter(|m: &Vec<String>| !m.is_empty())
        .ok_or_else(|| format!("gltf.textures.maps lists maps of {}", MAPS.join(", ")))?;
    let uv = match t.get("uv").and_then(Value::as_str) {
        Some("uv0") => 0,
        Some("uv1") => 1,
        _ => return Err("gltf.textures.uv is uv0 or uv1".into()),
    };
    Ok(Textures { size, maps, uv })
}

fn job_of(id: &str, j: &Value) -> Result<Job, String> {
    let word = |k: &str| {
        j.get(k)
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| format!("gltf.jobs.{id}.{k} is a word"))
    };
    let ids = |k: &str| {
        match j.get(k) {
            Some(Value::String(one)) => Some(vec![one.clone()]),
            Some(Value::Array(many)) => many
                .iter()
                .map(|v| v.as_str().map(str::to_string))
                .collect::<Option<Vec<String>>>()
                .filter(|v| !v.is_empty()),
            _ => None,
        }
        .ok_or_else(|| format!("gltf.jobs.{id}.{k} is an ID or a list of IDs"))
    };
    let kind = word("kind")?;
    if !KINDS.contains(&kind.as_str()) {
        return Err(format!(
            "gltf.jobs.{id}.kind is {kind}: an export runs {}, and each output's textures and compress say how its file is encoded",
            KINDS.join(", ")
        ));
    }
    Ok(Job {
        id: id.to_string(),
        kind,
        tool: word("tool")?,
        params: j.get("params").cloned().unwrap_or_else(|| json!({})),
        input: ids("input")?,
        out: ids("out")?,
    })
}

pub(super) fn ask(o: &Map<String, Value>) -> Result<Option<Ask>, String> {
    let levels = match o.get("lods") {
        Some(l) if l.get("from").and_then(Value::as_str) == Some("jobs") => l
            .get("levels")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|v| v.get("triangles").and_then(Value::as_u64))
            .collect::<Option<Vec<u64>>>()
            .filter(|v| !v.is_empty())
            .ok_or("gltf.lods.levels lists each level as {triangles}")?,
        _ => Vec::new(),
    };
    let textures = match o.get("textures") {
        Some(t) if t.get("maps").is_some() => Some(textures_of(t)?),
        _ => None,
    };
    let Some(jobs) = o.get("jobs") else {
        if !levels.is_empty() || textures.is_some() {
            return Err("gltf.lods.from jobs and gltf.textures.maps read gltf.jobs' outputs, and it names no job".into());
        }
        return Ok(None);
    };
    let mut jobs = jobs
        .as_object()
        .ok_or("gltf.jobs is {ID: {kind, tool, input, out, params}}")?
        .iter()
        .map(|(id, j)| job_of(id, j))
        .collect::<Result<Vec<Job>, String>>()?;
    let parts = ["roughness", "metallic"].map(str::to_string);
    let asked = textures
        .as_ref()
        .is_some_and(|t| parts.iter().all(|m| t.maps.contains(m)));
    let baked = |j: &Job| j.kind == "bake" && parts.iter().all(|m| j.out.contains(m));
    if asked && jobs.iter().any(baked) && !jobs.iter().any(|j| j.kind == "pack") {
        jobs.push(Job {
            id: "pack".into(),
            kind: "pack".into(),
            tool: PACK.into(),
            params: json!({"orm": {"r": 1, "g": "roughness", "b": "metallic"}}),
            input: parts.to_vec(),
            out: vec!["orm".into()],
        });
    }
    Ok(Some(Ask {
        jobs,
        levels,
        textures,
    }))
}

fn of_kind<'a>(ask: &'a Ask, kind: &str) -> Option<&'a Job> {
    ask.jobs.iter().find(|j| j.kind == kind)
}

fn jobs_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/jobs")
}

fn package_of(job: &Job) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::fs::read_dir(jobs_dir())
        .ok()?
        .filter_map(|e| Some(e.ok()?.path()))
        .collect();
    dirs.sort();
    dirs.into_iter().find(|d| {
        std::fs::read(d.join("deepbuild.json"))
            .ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .is_some_and(|m| {
                m["job_tools"].as_array().is_some_and(|t| {
                    t.iter()
                        .any(|t| t["kind"] == job.kind.as_str() && t["tool"] == job.tool.as_str())
                })
            })
    })
}

struct Resolved {
    node: PathBuf,
    dir: PathBuf,
    entry: String,
    params: Value,
    many: Vec<String>,
    takes: Vec<String>,
    makes: Vec<String>,
}

fn resolved(job: &Job) -> Result<Resolved, String> {
    let package = package_of(job).ok_or_else(|| {
        format!(
            "no package under packages/jobs registers {} for {}",
            job.tool, job.kind
        )
    })?;
    let out = Command::new("node")
        .args(["--input-type=module", "-e", RESOLVE])
        .env("DEEP_JOB_PACKAGE", &package)
        .env("DEEP_JOB_KIND", &job.kind)
        .env("DEEP_JOB_TOOL", &job.tool)
        .env("DEEP_JOB_PARAMS", job.params.to_string())
        .output()
        .map_err(|e| format!("node, which reads the job package, didn't start: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    let r: Value = serde_json::from_slice(&out.stdout)
        .map_err(|e| format!("the job package's registration isn't JSON: {e}"))?;
    let text = |k: &str| r[k].as_str().unwrap_or_default().to_string();
    let list = |k: &str| {
        r[k].as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect()
    };
    Ok(Resolved {
        node: PathBuf::from(text("node")),
        dir: PathBuf::from(text("dir")),
        entry: text("entry"),
        params: r["params"].clone(),
        many: list("many"),
        takes: list("takes"),
        makes: list("makes"),
    })
}

struct Made {
    name: String,
    bytes: Vec<u8>,
}

fn ran(
    job: &Job,
    tool: &Resolved,
    doc: &Value,
    held: &BTreeMap<String, Made>,
) -> Result<BTreeMap<String, Vec<u8>>, String> {
    let mut inputs = Map::new();
    let mut give = |name: &str, bytes: &[u8]| {
        let text = base64::encode(bytes);
        let given = match tool.many.iter().any(|m| m == name) {
            true => json!([text]),
            false => json!(text),
        };
        inputs.insert(name.to_string(), given);
    };
    if job.params["from"] == "document" && tool.takes.iter().any(|t| t == "document") {
        give(
            "document",
            &serde_json::to_vec(doc).map_err(|e| e.to_string())?,
        );
    }
    for id in &job.input {
        let made = &held[id];
        if !tool.takes.contains(&made.name) {
            return Err(format!(
                "{} takes {}, and {id} is a {}",
                job.tool,
                tool.takes.join(", "),
                made.name
            ));
        }
        give(&made.name, &made.bytes);
    }
    let given = serde_json::to_vec(&json!({"params": tool.params, "inputs": inputs}))
        .map_err(|e| e.to_string())?;
    let mut child = Command::new(&tool.node)
        .arg(tool.dir.join(&tool.entry))
        .current_dir(&tool.dir)
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .env("HOME", &tool.dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{} didn't start: {e}", job.tool))?;
    let mut stdin = child.stdin.take().expect("stdin is piped");
    let writer = std::thread::spawn(move || stdin.write_all(&given));
    let out = child
        .wait_with_output()
        .map_err(|e| format!("{} didn't finish: {e}", job.tool))?;
    let _ = writer.join();
    if !out.status.success() {
        return Err(format!(
            "{} exited {}: {}",
            job.tool,
            out.status,
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    let answer: Value = serde_json::from_slice(&out.stdout)
        .map_err(|e| format!("{} answered no JSON: {e}", job.tool))?;
    for said in ["refused", "failed"] {
        if let Some(why) = answer[said].as_str() {
            return Err(format!("{} {said}: {why}", job.tool));
        }
    }
    if !answer["blocked"].is_null() {
        return Err(format!("{} holds the run: {}", job.tool, answer["blocked"]));
    }
    answer["outputs"]
        .as_object()
        .ok_or_else(|| format!("{} wrote no {{outputs}}", job.tool))?
        .iter()
        .map(|(n, b)| {
            let bytes = b.as_str().and_then(base64::decode);
            Some((n.clone(), bytes?))
        })
        .collect::<Option<_>>()
        .ok_or_else(|| format!("{} wrote an output that isn't base64", job.tool))
}

pub(super) struct Chain {
    made: BTreeMap<String, Vec<u8>>,
    items: Vec<String>,
    lod0: Option<Vec<u8>>,
    material: String,
    pub receipt: Map<String, Value>,
}

fn job_failed(job: &Job, why: String) -> Value {
    json!({"outcome": "failed", "code": "asset.job", "job": job.id, "kind": job.kind, "tool": job.tool, "why": why})
}

pub(super) fn run(
    ask: &Ask,
    doc: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    evidence: &Path,
) -> Result<Chain, Value> {
    let refuse = |why: String| json!({"code": "bad_gltf", "why": why});
    let mut held: BTreeMap<String, Made> = BTreeMap::new();
    for (job, id) in ask
        .jobs
        .iter()
        .flat_map(|j| j.input.iter().map(move |i| (j, i)))
    {
        if ask.jobs.iter().any(|j| j.out.contains(id)) {
            continue;
        }
        let sha = doc
            .pointer(&format!("/assets/{id}/sha256"))
            .and_then(Value::as_str)
            .ok_or_else(|| {
                refuse(format!(
                    "gltf.jobs.{}.input is {id}: neither an asset of the document nor another job's out",
                    job.id
                ))
            })?;
        let bytes = read(sha).ok_or_else(|| {
            refuse(format!(
                "gltf.jobs.{}.input: asset {id}'s file isn't in the evidence store",
                job.id
            ))
        })?;
        held.insert(
            id.clone(),
            Made {
                name: "mesh".into(),
                bytes,
            },
        );
    }
    let mut made: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut receipt = Map::new();
    let mut left: Vec<&Job> = ask.jobs.iter().collect();
    while !left.is_empty() {
        let Some(at) = left
            .iter()
            .position(|j| j.input.iter().all(|i| held.contains_key(i)))
        else {
            return Err(job_failed(
                left[0],
                "it reads the out of a job that waits on it".into(),
            ));
        };
        let job = left.remove(at);
        let failed = |why: String| job_failed(job, why);
        let tool = resolved(job).map_err(failed)?;
        let outputs = ran(job, &tool, doc, &held).map_err(failed)?;
        for id in &job.out {
            let name = match (tool.makes.contains(id), job.out.len()) {
                (true, _) => id,
                (false, 1) => &tool.makes[0],
                _ => {
                    return Err(failed(format!(
                        "its out names {id}, and {} makes {}",
                        job.kind,
                        tool.makes.join(", ")
                    )))
                }
            };
            let bytes = outputs
                .get(name)
                .ok_or_else(|| failed(format!("{} wrote no {name}", job.tool)))?;
            held.insert(
                id.clone(),
                Made {
                    name: name.clone(),
                    bytes: bytes.clone(),
                },
            );
        }
        let mut kept = Map::new();
        for (name, bytes) in outputs {
            let sha = crate::evidence::put(evidence, &bytes)
                .map_err(|e| failed(format!("its output {name} isn't kept: {e}")))?;
            kept.insert(name.clone(), json!(sha));
            made.insert(format!("{}.{name}", job.id), bytes);
        }
        receipt.insert(
            job.id.clone(),
            json!({"kind": job.kind, "tool": job.tool, "outputs": kept}),
        );
    }
    let mesh_of = |job: &Job| {
        job.input
            .iter()
            .filter_map(|i| held.get(i))
            .find(|m| m.name == "mesh")
            .map(|m| &m.bytes)
    };
    let meshes: BTreeMap<String, &Vec<u8>> = ask
        .jobs
        .iter()
        .filter_map(mesh_of)
        .map(|b| (super::sha(b), b))
        .collect();
    let items: Vec<String> = doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, item)| {
            item.pointer("/params/sha256")
                .and_then(Value::as_str)
                .is_some_and(|s| meshes.contains_key(s))
        })
        .map(|(id, _)| id.clone())
        .collect();
    let lod0 = of_kind(ask, "simplify")
        .or_else(|| of_kind(ask, "bake"))
        .and_then(mesh_of)
        .or_else(|| {
            let sha = doc["items"][items.first()?]["params"]["sha256"].as_str()?;
            meshes.get(sha).copied()
        })
        .cloned();
    let material = items
        .first()
        .map(|i| {
            doc["items"][i]["material"]
                .as_str()
                .unwrap_or(i)
                .to_string()
        })
        .unwrap_or_default();
    Ok(Chain {
        made,
        items,
        lod0,
        material,
        receipt,
    })
}

fn component_size(c: u64) -> usize {
    match c {
        5120 | 5121 => 1,
        5122 | 5123 => 2,
        _ => 4,
    }
}

fn copied(
    g: &mut Gltf,
    file: &decoded::File,
    a: usize,
    mesh: usize,
    position: bool,
) -> Option<usize> {
    let acc = file.doc.pointer(&format!("/accessors/{a}"))?.clone();
    let view = file.doc.pointer(&format!(
        "/bufferViews/{}",
        acc.get("bufferView")?.as_u64()?
    ))?;
    let at = |v: &Value, k: &str| v.get(k).and_then(Value::as_u64).unwrap_or(0) as usize;
    let size = component_size(acc.get("componentType")?.as_u64()?)
        * decoded::width_of(acc.get("type")?.as_str()?)?;
    let stride = view
        .get("byteStride")
        .and_then(Value::as_u64)
        .map_or(size, |s| s as usize);
    let (base, count, padded) = (
        at(view, "byteOffset") + at(&acc, "byteOffset"),
        at(&acc, "count"),
        size.div_ceil(4) * 4,
    );
    let mut bytes = Vec::with_capacity(count * padded);
    for i in 0..count {
        bytes.extend_from_slice(file.bin.get(base + i * stride..base + i * stride + size)?);
        bytes.resize(bytes.len() + padded - size, 0);
    }
    let accessors = g
        .json
        .entry("accessors")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("accessors is an array");
    let accessor = accessors.len();
    let mut out = acc;
    let o = out.as_object_mut()?;
    o.remove("byteOffset");
    o.insert("bufferView".into(), json!(g.views.len()));
    accessors.push(out);
    g.views.push(View {
        bytes,
        role: Role::Vertex { position },
        stride: padded,
        count,
        mesh: Some(mesh),
        accessor,
    });
    Some(accessor)
}

fn mesh_from(
    g: &mut Gltf,
    bytes: &[u8],
    mesh: usize,
    at: usize,
    material: Option<usize>,
) -> Result<(Value, usize), String> {
    let file = decoded::open(bytes).map_err(|e| e.to_string())?;
    let prims = file
        .doc
        .pointer(&format!("/meshes/{mesh}/primitives"))
        .and_then(Value::as_array)
        .cloned()
        .ok_or_else(|| format!("the chain's mesh file holds no mesh {mesh}"))?;
    let (mut out, mut triangles) = (Vec::new(), 0);
    for (k, p) in prims.iter().enumerate() {
        let mut attributes = Map::new();
        for (n, a) in p["attributes"].as_object().into_iter().flatten() {
            let a = a
                .as_u64()
                .and_then(|a| copied(g, &file, a as usize, at, n == "POSITION"));
            attributes.insert(
                n.clone(),
                json!(a.ok_or_else(|| format!(
                    "the chain's mesh {mesh} attribute {n} doesn't read"
                ))?),
            );
        }
        let indices = file.primitive(mesh, k).map_err(|e| e.to_string())?.indices;
        triangles += indices.len() / 3;
        let mut prim =
            json!({"attributes": attributes, "mode": p.get("mode").cloned().unwrap_or(json!(4))});
        if !indices.is_empty() {
            prim["indices"] = json!(profile::push_indices(g, indices, at));
        }
        if let Some(m) = material {
            prim["material"] = json!(m);
        }
        out.push(prim);
    }
    Ok((json!({"primitives": out}), triangles))
}

fn placed(g: &mut Gltf, key: &str, at: Option<usize>, v: Value) -> usize {
    match at {
        Some(i) => {
            g.json[key][i] = v;
            i
        }
        None => pushed(g, key, v),
    }
}

fn png_size(b: &[u8]) -> Option<[u64; 2]> {
    let word = |at: usize| {
        Some(u64::from(u32::from_be_bytes(
            b.get(at..at + 4)?.try_into().ok()?,
        )))
    };
    (b.get(12..16)? == b"IHDR").then_some(())?;
    Some([word(16)?, word(20)?])
}

fn pushed(g: &mut Gltf, key: &str, v: Value) -> usize {
    let list = g
        .json
        .entry(key)
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("a glTF list is an array");
    list.push(v);
    list.len() - 1
}

#[derive(Default)]
pub(super) struct Images {
    maps: Vec<(String, usize)>,
}

pub(super) struct Dressed {
    pub gltf: Gltf,
    pub lods: Map<String, Value>,
    pub warnings: Vec<Value>,
    images: Images,
}

impl Chain {
    fn output(&self, job: &Job, name: &str) -> Option<&[u8]> {
        self.made
            .get(&format!("{}.{name}", job.id))
            .map(Vec::as_slice)
            .filter(|b| !b.is_empty())
    }

    fn material(
        &self,
        g: &mut Gltf,
        t: &Textures,
        ask: &Ask,
        engine: &Engine,
        d: &mut Images,
    ) -> Result<Value, String> {
        let bake = of_kind(ask, "bake")
            .ok_or("gltf.textures.maps are a bake job's, and gltf.jobs has none")?;
        let pack = of_kind(ask, "pack");
        let has = |m: &str| t.maps.iter().any(|x| x == m);
        let mut wanted: Vec<(&str, Option<&Job>)> = ["base_color", "normal", "emission"]
            .into_iter()
            .filter(|m| has(m))
            .map(|m| (m, Some(bake)))
            .collect();
        if has("metallic") || has("roughness") {
            match engine.word("textures.orm").unwrap_or("rgb") {
                "separate" => wanted.extend([("roughness", Some(bake)), ("metallic", Some(bake))]),
                "mask_map" => wanted.push(("mask_map", pack)),
                _ => wanted.push(("orm", pack)),
            }
        }
        let mut m = json!({"name": self.material, "pbrMetallicRoughness": {}});
        for (map, job) in wanted {
            let png = job.and_then(|j| self.output(j, map)).ok_or_else(|| {
                format!(
                    "the {} profile's {map} map is no job's output in gltf.jobs",
                    engine.name
                )
            })?;
            if let Some(size) = t.size.filter(|s| png_size(png) != Some([*s, *s])) {
                return Err(format!(
                    "the {map} map isn't a {size}x{size} PNG, as gltf.textures.size says"
                ));
            }
            g.views.push(View {
                bytes: png.to_vec(),
                role: Role::Other,
                stride: 0,
                count: 0,
                mesh: None,
                accessor: usize::MAX,
            });
            let image = pushed(
                g,
                "images",
                json!({"bufferView": g.views.len() - 1, "mimeType": "image/png"}),
            );
            let info =
                json!({"index": pushed(g, "textures", json!({"source": image})), "texCoord": t.uv});
            match map {
                "base_color" => m["pbrMetallicRoughness"]["baseColorTexture"] = info,
                "orm" => m["pbrMetallicRoughness"]["metallicRoughnessTexture"] = info,
                "normal" => m["normalTexture"] = info,
                "emission" => {
                    m["emissiveTexture"] = info;
                    m["emissiveFactor"] = json!([1.0, 1.0, 1.0]);
                }
                other => m["extras"][format!("{other}Texture")] = info,
            }
            d.maps.push((map.to_string(), image));
        }
        Ok(m)
    }

    pub(super) fn dress(
        &self,
        base: &Gltf,
        ask: &Ask,
        engine: &Engine,
        node_of: &BTreeMap<String, usize>,
    ) -> Result<Dressed, String> {
        let mut g = base.clone();
        let mut images = Images::default();
        let mut lods = Map::new();
        if ask.textures.is_none() && ask.levels.is_empty() {
            return Ok(Dressed {
                gltf: g,
                lods,
                warnings: Vec::new(),
                images,
            });
        }
        if self.items.is_empty() {
            return Err(
                "no item of the document places the asset the chain's mesh comes from".into(),
            );
        }
        let node = |item: &str| {
            node_of
                .get(item)
                .copied()
                .ok_or_else(|| format!("item {item} has no node in the file"))
        };
        let first = node(&self.items[0])?;
        let mesh_of = |g: &Gltf, n: usize| g.json["nodes"][n]["mesh"].as_u64().map(|m| m as usize);
        let was = mesh_of(&g, first)
            .and_then(|m| g.json["meshes"][m]["primitives"][0]["material"].as_u64());
        let material = match &ask.textures {
            Some(t) => {
                let m = self.material(&mut g, t, ask, engine, &mut images)?;
                Some(placed(&mut g, "materials", was.map(|m| m as usize), m))
            }
            None => None,
        };
        let simplify = of_kind(ask, "simplify");
        if !ask.levels.is_empty() && simplify.is_none() {
            return Err(
                "gltf.lods.from jobs reads a simplify job's levels, and gltf.jobs has none".into(),
            );
        }
        let lod0 = self
            .lod0
            .as_deref()
            .ok_or("the chain names no mesh to dress: a simplify or bake job reads one")?;
        let asked = ask.levels.len().saturating_sub(1);
        let (levels, warnings) = match engine.reads_levels() || asked == 0 {
            true => (asked, Vec::new()),
            false => (
                0,
                self.items
                    .iter()
                    .map(|item| engine.levels_left_out(item))
                    .collect(),
            ),
        };
        let count = |g: &Gltf| {
            g.json
                .get("meshes")
                .and_then(Value::as_array)
                .map_or(0, Vec::len)
        };
        for item in &self.items {
            let n = node(item)?;
            let name = g.json["nodes"][n]["name"]
                .as_str()
                .unwrap_or(item)
                .to_string();
            let old = mesh_of(&g, n);
            let at = old.unwrap_or(count(&g));
            let (mut zero, full) = mesh_from(&mut g, lod0, 0, at, material)?;
            zero["name"] = json!(name);
            let zero = placed(&mut g, "meshes", old, zero);
            g.json["nodes"][n]["mesh"] = json!(zero);
            let mut counts = vec![full];
            let mut meshes = Vec::new();
            for k in 0..levels {
                let lods = simplify
                    .and_then(|j| self.output(j, "lods"))
                    .unwrap_or_default();
                let at = count(&g);
                let (mut mesh, triangles) = mesh_from(&mut g, lods, k, at, material)?;
                mesh["name"] = json!(format!("{name}_LOD{}", k + 1));
                meshes.push(pushed(&mut g, "meshes", mesh));
                counts.push(triangles);
            }
            if let Some((k, (t, cap))) = counts
                .iter()
                .zip(&ask.levels)
                .enumerate()
                .find(|(_, (t, cap))| **t as u64 > **cap)
            {
                return Err(format!("LOD{k} of the chain holds {t} triangles, past gltf.lods.levels[{k}].triangles {cap}"));
            }
            if levels > 0 {
                profile::levels_beside(&mut g, n, &name, &meshes);
                lods.insert(item.clone(), json!(counts));
            }
        }
        Ok(Dressed {
            gltf: g,
            lods,
            warnings,
            images,
        })
    }
}

impl Dressed {
    pub(super) fn files_row(&self, names: &[String]) -> Map<String, Value> {
        self.images
            .maps
            .iter()
            .filter_map(|(map, image)| {
                let file = names
                    .iter()
                    .find(|n| n.ends_with(&format!("_{image}.png")))?;
                Some((map.clone(), json!(file)))
            })
            .collect()
    }

    pub(super) fn maps_row(&self, g: &Gltf) -> Option<Value> {
        (!self.images.maps.is_empty()).then(|| {
            let rows: Map<String, Value> = self
                .images
                .maps
                .iter()
                .map(|(map, image)| {
                    let view = g.json["images"][image]["bufferView"].as_u64().unwrap_or(0) as usize;
                    (
                        map.clone(),
                        json!({"image": image, "sha256": super::sha(&g.views[view].bytes)}),
                    )
                })
                .collect();
            Value::Object(rows)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(width: u32, tag: u8) -> Vec<u8> {
        let head: &[u8] = &[0x89, b'P', b'N', b'G', 13, 10, 26, 10, 0, 0, 0, 13];
        [
            head,
            b"IHDR",
            &width.to_be_bytes(),
            &width.to_be_bytes(),
            &[tag],
        ]
        .concat()
    }

    fn asked(v: Value) -> Ask {
        ask(v.as_object().expect("an object"))
            .expect("asked")
            .expect("jobs")
    }

    #[test]
    fn a_job_whose_tool_fails_fails_the_export_naming_the_job() {
        let a = asked(
            json!({"jobs": {"lods": {"kind": "simplify", "tool": "meshoptimizer@1.3.1", "params": {}, "input": "chest", "out": "lods"}}}),
        );
        let scratch = std::env::temp_dir().join(format!("deep-jobs-{}", std::process::id()));
        let failed = run(
            &a,
            &json!({"items": {}, "assets": {"chest": {"sha256": "ab"}}}),
            &|_| Some(b"no glb".to_vec()),
            &scratch,
        )
        .err()
        .expect("the job fails");
        assert_eq!(
            (failed["code"].as_str(), failed["job"].as_str()),
            (Some("asset.job"), Some("lods")),
            "{failed}"
        );
    }

    #[test]
    fn a_separate_profile_gets_distinct_roughness_and_metallic_images_and_no_orm() {
        let a = asked(json!({
            "textures": {"size": 4, "maps": ["metallic", "roughness"], "uv": "uv0"},
            "jobs": {
                "bake": {"kind": "bake", "tool": "deep-bake@1.0.0", "input": "chest", "out": ["metallic", "roughness"]},
                "pack": {"kind": "pack", "tool": "deep-pack@1.0.0", "input": ["roughness", "metallic"], "out": "orm"}
            }
        }));
        let made = BTreeMap::from([
            ("bake.roughness".to_string(), png(4, 1)),
            ("bake.metallic".to_string(), png(4, 2)),
            ("pack.orm".to_string(), png(4, 3)),
        ]);
        let chain = Chain {
            made,
            items: Vec::new(),
            lod0: None,
            material: "wood".into(),
            receipt: Map::new(),
        };
        let engine = Engine {
            name: "planted".into(),
            row: json!({"textures": {"format": "png", "orm": "separate"}}),
        };
        let mut g = Gltf {
            json: Map::new(),
            views: Vec::new(),
        };
        let mut images = Images::default();
        chain
            .material(
                &mut g,
                a.textures.as_ref().expect("textures"),
                &a,
                &engine,
                &mut images,
            )
            .expect("dressed");
        let maps: BTreeMap<&str, usize> =
            images.maps.iter().map(|(m, i)| (m.as_str(), *i)).collect();
        let bytes = |m: &str| {
            maps.get(m).map(|i| {
                g.views[g.json["images"][i]["bufferView"].as_u64().unwrap_or(0) as usize]
                    .bytes
                    .clone()
            })
        };
        assert_eq!(
            maps.keys().copied().collect::<Vec<_>>(),
            ["metallic", "roughness"]
        );
        assert_eq!(
            (bytes("roughness"), bytes("metallic")),
            (Some(png(4, 1)), Some(png(4, 2)))
        );
    }
}
