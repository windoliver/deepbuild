use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::columns::baked::{Arrays, Baked, Steps};
use deep_canvas::columns::{self, Read};
use deep_canvas::document::Issue;
use deep_canvas::registry::lists::SealedEntry;
use serde_json::{json, Value};

use crate::geom::{add, cross, dot, spread, sub, unit, Chunk, Mesh, V3};
use crate::spec::{feed, p, Spec as KindSpec};

pub const KIND: &str = "mesh.logic@1";
pub const OUT_OF_RANGE: &str = "mesh.out_of_range";
pub const CHUNKS_MAX: u64 = 1_024;
pub const VERTICES_MAX: u64 = 65_536;
pub const INDICES_MAX: u64 = 196_608;
pub const MATERIALS_MAX: usize = 16;

pub const REBUILDS_EVERY_CHUNK: &str = "mesh_rebuilds_every_chunk";
pub const CLAMPS_INDEX: &str = "mesh_clamps_index";
pub const KEEPS_FIRST_BOUNDS: &str = "mesh_keeps_first_bounds";
pub const SKIN_READS_NEXT_STEP: &str = "skin_reads_next_step";
pub const REGISTERS_COLLIDER: &str = "mesh_registers_collider";
pub const PLANTED: [&str; 4] = [
    REBUILDS_EVERY_CHUNK,
    CLAMPS_INDEX,
    KEEPS_FIRST_BOUNDS,
    SKIN_READS_NEXT_STEP,
];

#[derive(Clone, Copy, PartialEq)]
enum Per {
    Vertex,
    Index,
    Count,
    Chunk,
}

pub struct Role {
    pub name: &'static str,
    pub ty: &'static str,
    width: usize,
    per: Per,
    pub required: bool,
}

pub const POSITIONS: usize = 0;
pub const NORMALS: usize = 1;
pub const UV0: usize = 2;
pub const COLORS: usize = 3;
pub const INDICES: usize = 4;
pub const COUNTS: usize = 5;
pub const BY_CHUNK: usize = 6;

const fn role(
    name: &'static str,
    ty: &'static str,
    width: usize,
    per: Per,
    required: bool,
) -> Role {
    Role {
        name,
        ty,
        width,
        per,
        required,
    }
}

pub const ROLES: [Role; 7] = [
    role("positions", "vec3", 3, Per::Vertex, true),
    role("normals", "vec3", 3, Per::Vertex, false),
    role("uv0", "vec2", 2, Per::Vertex, false),
    role("colors", "vec4", 4, Per::Vertex, false),
    role("indices", "i32", 1, Per::Index, true),
    role("counts", "i32", 1, Per::Count, true),
    role("by_chunk", "i32", 1, Per::Chunk, false),
];

#[derive(Clone, Debug, PartialEq)]
pub struct Spec {
    pub logic: String,
    pub chunks: usize,
    pub caps: [usize; 2],
    pub names: [Option<String>; 7],
    pub materials: Vec<String>,
}

impl Spec {
    pub fn read(item: &Value) -> Option<Spec> {
        let p = item.get("params")?;
        let whole = |name: &str, max: u64| {
            let n = p.get(name).and_then(Value::as_u64)?;
            (1..=max).contains(&n).then_some(n as usize)
        };
        let named = |v: Option<&Value>| v.and_then(Value::as_str).map(str::to_string);
        let material = p.get("material").or_else(|| item.get("material"));
        let by_chunk = material.and_then(|m| m.get("by_chunk"));
        let materials: Vec<String> = match material {
            Some(Value::String(m)) => vec![m.clone()],
            Some(m) => (m.get("of").and_then(Value::as_array).into_iter().flatten())
                .filter_map(|m| m.as_str().map(str::to_string))
                .collect(),
            None => Vec::new(),
        };
        let mut names: [Option<String>; 7] = Default::default();
        for (r, role) in ROLES.iter().enumerate() {
            names[r] = match r {
                BY_CHUNK => named(by_chunk),
                _ => named(p.get(role.name)),
            };
            if role.required && names[r].is_none() {
                return None;
            }
        }
        Some(Spec {
            logic: named(p.get("logic"))?,
            chunks: whole("chunks", CHUNKS_MAX)?,
            caps: [
                whole("max_vertices", VERTICES_MAX)?,
                whole("max_indices", INDICES_MAX)?,
            ],
            names,
            materials,
        })
    }

    pub fn form(&self, r: usize) -> Option<String> {
        self.names[r]
            .as_ref()
            .map(|n| format!("{}.{n}", self.logic))
    }

    fn per(&self, r: usize) -> usize {
        match ROLES[r].per {
            Per::Vertex => self.caps[0],
            Per::Index => self.caps[1],
            Per::Count => 2,
            Per::Chunk => 1,
        }
    }

    pub fn count(&self, r: usize) -> usize {
        self.chunks * self.per(r)
    }
}

pub fn forms(doc: &Value) -> BTreeSet<String> {
    let items = doc.get("items").and_then(Value::as_object);
    (items.into_iter().flatten())
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some(KIND))
        .filter_map(|(_, i)| Spec::read(i))
        .flat_map(|s| (0..ROLES.len()).filter_map(move |r| s.form(r)))
        .collect()
}

#[derive(Debug)]
struct Step {
    at: i64,
    changed: Vec<[usize; 2]>,
    runs: Vec<(usize, Vec<f64>)>,
}

#[derive(Debug)]
pub struct Bake {
    pub ty: String,
    pub count: usize,
    pub every: i64,
    pub linear: bool,
    width: usize,
    steps: Vec<Step>,
}

impl Bake {
    pub fn read(array: &Value) -> Option<Bake> {
        let ty = array.get("type")?.as_str()?;
        let width = match ty {
            "bool" | "i32" | "f64" => 1,
            "vec2" => 2,
            "vec3" => 3,
            "quat" | "vec4" => 4,
            _ => return None,
        };
        let number = |v: &Value| match v {
            Value::Bool(b) => f64::from(u8::from(*b)),
            v => v.as_f64().unwrap_or(f64::NAN),
        };
        let pair = |r: &Value| Some([r.get(0)?.as_u64()? as usize, r.get(1)?.as_u64()? as usize]);
        let run = |run: &Value| {
            let mut flat = Vec::new();
            for v in run.get(1).and_then(Value::as_array).into_iter().flatten() {
                let at = flat.len();
                flat.resize(at + width, f64::NAN);
                match v {
                    Value::Array(l) => {
                        for (o, x) in flat[at..].iter_mut().zip(l) {
                            *o = number(x);
                        }
                    }
                    v => flat[at] = number(v),
                }
            }
            let start = run.get(0).and_then(Value::as_u64).unwrap_or(0);
            (start as usize, flat)
        };
        let step = |s: &Value| Step {
            at: s.get("step").and_then(Value::as_i64).unwrap_or(0),
            changed: (s
                .get("changed")
                .and_then(Value::as_array)
                .into_iter()
                .flatten())
            .filter_map(pair)
            .collect(),
            runs: (s
                .get("values")
                .and_then(Value::as_array)
                .into_iter()
                .flatten())
            .map(run)
            .collect(),
        };
        Some(Bake {
            ty: ty.to_string(),
            count: array.get("count")?.as_u64()? as usize,
            every: array.get("every")?.as_i64()?.max(1),
            linear: array.get("linear").and_then(Value::as_bool) == Some(true),
            width,
            steps: (array.get("steps")?.as_array()?.iter()).map(step).collect(),
        })
    }

    pub fn of(array: &Baked) -> Bake {
        let size = array.elem.size();
        let width = array.elem.width();
        let run = |(start, bytes): &(u32, Vec<u8>)| {
            let mut flat = vec![0.0; bytes.len() / size * width];
            for (b, out) in bytes.chunks_exact(size).zip(flat.chunks_exact_mut(width)) {
                array.elem.numbers(b, out);
            }
            (*start as usize, flat)
        };
        let step = |s: &deep_canvas::columns::baked::BakedStep| Step {
            at: s.step,
            changed: (s.changed.iter())
                .map(|[a, b]| [*a as usize, *b as usize])
                .collect(),
            runs: s.runs.iter().map(run).collect(),
        };
        Bake {
            ty: array.elem.name().to_string(),
            count: array.count,
            every: array.every.max(1),
            linear: array.linear,
            width,
            steps: array.steps.iter().map(step).collect(),
        }
    }

    fn steps(&self) -> impl Iterator<Item = i64> + '_ {
        self.steps.iter().map(|s| s.at)
    }
}

pub type Bakes = [Option<Arc<Bake>>; 7];

pub fn bakes(spec: &Spec, find: impl Fn(&str) -> Option<Arc<Bake>>) -> Result<Bakes, usize> {
    let mut out: Bakes = Default::default();
    for (r, role) in ROLES.iter().enumerate() {
        let Some(form) = spec.form(r) else { continue };
        let bake = find(&form).ok_or(r)?;
        if bake.width != role.width || bake.count != spec.count(r) || bake.linear {
            return Err(r);
        }
        out[r] = Some(bake);
    }
    Ok(out)
}

pub fn read_bakes(arrays: Option<&Value>, spec: &Spec) -> Result<Bakes, usize> {
    bakes(spec, |form| Bake::read(arrays?.get(form)?).map(Arc::new))
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Excursion {
    pub chunk: u32,
    pub array: usize,
    pub index: usize,
    pub value: f64,
}

#[derive(Clone, Debug, Default)]
struct Slot {
    built: Option<i64>,
    drawn: Option<(Arc<Mesh>, u64)>,
    hidden: Option<Excursion>,
    revision: u64,
    first_bounds: Option<[V3; 2]>,
}

pub struct Piece {
    pub chunk: u32,
    pub mesh: Arc<Mesh>,
    pub shape: u64,
    pub material: Option<String>,
}

#[derive(Debug, Default)]
pub struct Held {
    step: Option<i64>,
    data: [Vec<f64>; 7],
    revs: Vec<i64>,
    slots: Vec<Slot>,
    bounded: Vec<u32>,
    ms: f64,
}

fn mix(h: u64, bits: u64) -> u64 {
    (h.rotate_left(5) ^ bits).wrapping_mul(0x517c_c1b7_2722_0a95)
}

fn slot_of(id: &str, chunk: usize) -> u64 {
    let h = id.bytes().fold(0x6d65_7368, |h, b| mix(h, u64::from(b)));
    spread(mix(h, chunk as u64))
}

impl Held {
    fn settle(&mut self, spec: &Spec, bakes: &Bakes, k: i64) {
        let whole = self.revs.len() == spec.chunks
            && (0..ROLES.len())
                .all(|r| self.data[r].len() == bakes[r].as_ref().map_or(0, |b| b.count * b.width));
        let from = self.step.filter(|s| *s <= k && whole);
        if from.is_none() {
            for (r, d) in self.data.iter_mut().enumerate() {
                d.clear();
                d.resize(bakes[r].as_ref().map_or(0, |b| b.count * b.width), 0.0);
            }
            self.revs = vec![-1; spec.chunks];
        }
        for (r, bake) in bakes.iter().enumerate() {
            let Some(bake) = bake else { continue };
            let per = spec.per(r);
            let since = |s: &&Step| s.at <= k && from.is_none_or(|f| s.at > f);
            for s in bake.steps.iter().filter(since) {
                for (start, values) in &s.runs {
                    let at = (start * bake.width).min(self.data[r].len());
                    let n = values.len().min(self.data[r].len() - at);
                    self.data[r][at..at + n].copy_from_slice(&values[..n]);
                }
                for [a, b] in s.changed.iter().filter(|[a, b]| a < b) {
                    for c in a / per..=((b - 1) / per).min(spec.chunks - 1) {
                        self.revs[c] = self.revs[c].max(s.at);
                    }
                }
            }
        }
        self.step = Some(k);
    }

    pub fn frame(
        &mut self,
        id: &str,
        spec: &Spec,
        bakes: &Bakes,
        t: i64,
        (planted, clock): (Option<&str>, Option<&dyn Fn() -> f64>),
    ) -> Vec<Piece> {
        let started = clock.map(|c| c());
        let mut rebuilt = false;
        let k = t.div_euclid(bakes[POSITIONS].as_ref().map_or(1, |b| b.every));
        self.settle(spec, bakes, k);
        self.slots.resize(spec.chunks, Slot::default());
        for c in 0..spec.chunks {
            let rev = match planted {
                Some(REBUILDS_EVERY_CHUNK) => k,
                _ => self.revs[c],
            };
            if self.slots[c].built == Some(rev) {
                continue;
            }
            let slot = &mut self.slots[c];
            slot.built = Some(rev);
            slot.revision += 1;
            slot.hidden = fault(spec, &self.data, c, planted);
            slot.drawn = None;
            rebuilt = true;
            if slot.hidden.is_some() {
                continue;
            }
            let Some((mut mesh, key, bounds)) = built(spec, &self.data, c) else {
                continue;
            };
            self.bounded.push(c as u32);
            let first = *slot.first_bounds.get_or_insert(bounds);
            let at = slot_of(id, c);
            mesh.chunk = Some(Chunk {
                item: id.into(),
                index: c as u32,
                slot: at,
                caps: [spec.caps[0] as u32, spec.caps[1] as u32],
                revision: slot.revision,
                bounds: match planted {
                    Some(KEEPS_FIRST_BOUNDS) => first,
                    _ => bounds,
                },
            });
            slot.drawn = Some((Arc::new(mesh), spread(mix(key, at))));
        }
        if let (Some(clock), Some(started), true) = (clock, started, rebuilt) {
            self.ms += clock() - started;
        }
        let material = |c: usize| match spec.names[BY_CHUNK] {
            Some(_) => spec.materials.get(self.data[BY_CHUNK][c] as usize).cloned(),
            None => spec.materials.first().cloned(),
        };
        (self.slots.iter().enumerate())
            .filter_map(|(c, s)| {
                let (mesh, shape) = s.drawn.clone()?;
                Some(Piece {
                    chunk: c as u32,
                    mesh,
                    shape,
                    material: material(c),
                })
            })
            .collect()
    }

    pub fn hidden(&self) -> impl Iterator<Item = &Excursion> + '_ {
        self.slots.iter().filter_map(|s| s.hidden.as_ref())
    }

    pub fn take(&mut self) -> (Vec<u32>, f64) {
        (
            std::mem::take(&mut self.bounded),
            std::mem::take(&mut self.ms),
        )
    }
}

fn fault(spec: &Spec, data: &[Vec<f64>; 7], c: usize, planted: Option<&str>) -> Option<Excursion> {
    let out = |array: usize, index: usize, value: f64| {
        Some(Excursion {
            chunk: c as u32,
            array,
            index,
            value,
        })
    };
    let counts = [data[COUNTS][2 * c], data[COUNTS][2 * c + 1]];
    for (j, n) in counts.iter().enumerate() {
        if !(0.0..=spec.caps[j] as f64).contains(n) {
            return out(COUNTS, 2 * c + j, *n);
        }
    }
    let [nv, ni] = counts.map(|n| n as usize);
    if spec.names[BY_CHUNK].is_some() {
        let m = data[BY_CHUNK][c];
        if !(0.0..spec.materials.len() as f64).contains(&m) {
            return out(BY_CHUNK, c, m);
        }
    }
    if planted != Some(CLAMPS_INDEX) {
        let at = c * spec.caps[1];
        let held = &data[INDICES][at..at + ni];
        if let Some(j) = held.iter().position(|v| !(0.0..nv as f64).contains(v)) {
            return out(INDICES, j, held[j]);
        }
    }
    for r in [POSITIONS, NORMALS, UV0, COLORS] {
        let w = ROLES[r].width;
        let at = c * spec.caps[0] * w;
        let Some(values) = data[r].get(at..at + nv * w) else {
            continue;
        };
        if let Some(j) = values.iter().position(|v| !v.is_finite()) {
            return out(r, j / w, values[j]);
        }
    }
    None
}

fn srgb(v: f64) -> f64 {
    deep_canvas::color::srgb_encode(v.clamp(0.0, 1.0))
}

fn rows<'a>(spec: &Spec, data: &'a [Vec<f64>; 7], c: usize, r: usize) -> Option<&'a [f64]> {
    let w = ROLES[r].width;
    let at = c * spec.caps[0] * w;
    data[r].get(at..at + data[COUNTS][2 * c] as usize * w)
}

fn built(spec: &Spec, data: &[Vec<f64>; 7], c: usize) -> Option<(Mesh, u64, [V3; 2])> {
    let (nv, ni) = (
        data[COUNTS][2 * c] as usize,
        data[COUNTS][2 * c + 1] as usize,
    );
    let ni = ni - ni % 3;
    if nv == 0 || ni == 0 {
        return None;
    }
    let held = rows(spec, data, c, POSITIONS)?;
    let at = c * spec.caps[1];
    let last = (nv - 1) as f64;
    let indices: Vec<u32> = (data[INDICES][at..at + ni].iter())
        .map(|v| v.clamp(0.0, last) as u32)
        .collect();
    let mut key = indices.iter().fold(nv as u64, |h, i| mix(h, u64::from(*i)));
    for r in [POSITIONS, NORMALS, UV0, COLORS] {
        let values = rows(spec, data, c, r).unwrap_or_default();
        key = values
            .iter()
            .fold(mix(key, r as u64), |h, v| mix(h, v.to_bits()));
    }
    let positions: Vec<V3> = held.as_chunks::<3>().0.to_vec();
    let mut bounds = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];
    for p in &positions {
        for k in 0..3 {
            bounds[0][k] = bounds[0][k].min(p[k]);
            bounds[1][k] = bounds[1][k].max(p[k]);
        }
    }
    let normals: Vec<V3> = match rows(spec, data, c, NORMALS) {
        Some(given) => given.as_chunks::<3>().0.iter().map(|n| unit(*n)).collect(),
        None => {
            let mut sums = vec![[0.0; 3]; nv];
            for t in indices.as_chunks::<3>().0 {
                let [i, j, l] = t.map(|i| i as usize);
                let face = cross(
                    sub(positions[j], positions[i]),
                    sub(positions[l], positions[i]),
                );
                for v in [i, j, l] {
                    sums[v] = add(sums[v], face);
                }
            }
            sums.into_iter().map(unit).collect()
        }
    };
    let uv0: Vec<[f64; 2]> = match rows(spec, data, c, UV0) {
        Some(given) => given.as_chunks::<2>().0.to_vec(),
        None => Vec::new(),
    };
    let mut attributes = BTreeMap::new();
    if let Some(colors) = rows(spec, data, c, COLORS) {
        for (k, name) in ["color.r", "color.g", "color.b"].into_iter().enumerate() {
            let channel: Vec<f64> = colors.chunks(4).map(|rgba| srgb(rgba[k])).collect();
            attributes.insert(name.to_string(), channel);
        }
    }
    let mesh = Mesh {
        positions,
        normals,
        faces: vec![0; ni / 3],
        indices,
        uv0,
        attributes,
        ..Mesh::default()
    };
    Some((mesh, key, bounds))
}

pub fn excursions(spec: &Spec, bakes: &Bakes) -> Vec<(i64, Excursion)> {
    let steps: BTreeSet<i64> = (bakes.iter().flatten())
        .flat_map(|b| b.steps())
        .chain([0])
        .collect();
    let mut held = Held::default();
    let mut was = vec![false; spec.chunks];
    let mut out = Vec::new();
    for s in steps {
        held.settle(spec, bakes, s);
        for c in (0..spec.chunks).filter(|c| held.revs[*c] == s || s == 0) {
            let now = fault(spec, &held.data, c, None);
            if let Some(e) = now.filter(|_| !was[c]) {
                out.push((s, e));
            }
            was[c] = now.is_some();
        }
    }
    out
}

fn meshes(doc: &Value) -> impl Iterator<Item = (&String, &Value)> {
    let items = doc.get("items").and_then(Value::as_object);
    (items.into_iter().flatten())
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some(KIND))
}

fn out_of_range(id: &str, path: String, chunk: u32, index: usize, value: f64, step: i64) -> Issue {
    Issue {
        severity: "warning",
        ..Issue::error(
            OUT_OF_RANGE,
            id,
            path,
            json!({"item": id, "chunk": chunk, "index": index, "value": value, "step": step}),
            "a count, an index or a value a logic item wrote is out of range; what it would draw hides while it lasts",
        )
    }
}

fn raised(doc: &Value, id: &str, item: &Value) -> Vec<Issue> {
    let arrays = doc.get("arrays");
    if let Some(skin) = Skin::read(id, item) {
        let path = format!("items/{id}/params/skin/positions");
        let Some(array) = arrays.and_then(|a| a.get(skin.form())) else {
            return Vec::new();
        };
        let origin = skin
            .target(doc, array)
            .map_or([0.0; 3], |t| Skin::origin(&t.1));
        return (columns::excursions_by(array, |e| far(e, origin)).into_iter())
            .map(|(step, row, value)| out_of_range(id, path.clone(), 0, row, value, step))
            .collect();
    }
    let Some(spec) = Spec::read(item) else {
        return Vec::new();
    };
    let Ok(bakes) = read_bakes(arrays, &spec) else {
        return Vec::new();
    };
    (excursions(&spec, &bakes).into_iter())
        .map(|(step, e)| {
            let path = format!("items/{id}/params/{}", ROLES[e.array].name);
            out_of_range(id, path, e.chunk, e.index, e.value, step)
        })
        .collect()
}

pub fn raised_at(doc: &Value, t: i64) -> Vec<Issue> {
    let mut out = Vec::new();
    for (id, item) in meshes(doc) {
        let form = match Skin::read(id, item) {
            Some(skin) => Some(skin.form()),
            None => Spec::read(item).and_then(|s| s.form(POSITIONS)),
        };
        let array = form.and_then(|f| doc.get("arrays")?.get(f));
        let every = array.and_then(|a| a.get("every")?.as_i64()).unwrap_or(1);
        let k = t.div_euclid(every.max(1));
        let begins = |i: &Issue| i.actual.get("step").and_then(Value::as_i64) == Some(k);
        out.extend(raised(doc, id, item).into_iter().filter(begins));
    }
    out
}

fn refusal(id: &str, at: &str, actual: Value, what: &str) -> Issue {
    Issue::error("bad_column", id, at.to_string(), actual, what)
}

pub fn check(doc: &Value, entries: &[SealedEntry]) -> Vec<Issue> {
    let null = Value::Null;
    let arrays = doc.get("arrays").unwrap_or(&null);
    let worlds = doc.get("worlds").unwrap_or(&null);
    let source =
        |id: &str, at: &str, form: &str| columns::source((arrays, worlds), entries, id, at, form);
    let mut issues = Vec::new();
    for (id, item) in meshes(doc) {
        let before = issues.len();
        let path = format!("items/{id}/params");
        if let Some(skin) = Skin::read(id, item) {
            let at = format!("{path}/skin/positions");
            match source(id, &at, &skin.form()) {
                Ok(array) => issues.extend(skin.refusals(doc, id, &at, array)),
                Err(issue) => issues.push(*issue),
            }
        } else if let Some(spec) = Spec::read(item) {
            if spec.materials.len() > MATERIALS_MAX {
                let at = format!("items/{id}/material/of");
                let what = "a mesh from logic names at most 16 materials by chunk";
                issues.push(Issue::error(
                    "out_of_range",
                    id,
                    at,
                    json!(spec.materials.len()),
                    what,
                ));
            }
            for (r, role) in ROLES.iter().enumerate() {
                let Some(form) = spec.form(r) else { continue };
                let at = match r {
                    BY_CHUNK => format!("items/{id}/material/by_chunk"),
                    _ => format!("{path}/{}", role.name),
                };
                let array = match source(id, &at, &form) {
                    Ok(array) => array,
                    Err(issue) => {
                        issues.push(*issue);
                        continue;
                    }
                };
                let ty = array
                    .get("type")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let count = array.get("count").and_then(Value::as_u64).unwrap_or(0);
                let wanted = spec.count(r) as u64;
                if ty != role.ty && !(r == COLORS && ty == "quat") {
                    let actual = json!({"array": form, "type": ty, "expected": role.ty});
                    let what = "a mesh from logic reads this array as another type";
                    issues.push(refusal(id, &at, actual, what));
                } else if count != wanted {
                    let actual = json!({"array": form, "count": count, "expected": wanted});
                    let what = "the array's count isn't the count the mesh's chunks and caps fix";
                    issues.push(refusal(id, &at, actual, what));
                } else if array.get("linear").and_then(Value::as_bool) == Some(true) {
                    let actual = json!({"array": form, "interpolate": "linear"});
                    let what = "a mesh from logic draws each step's values held, never a blend";
                    issues.push(refusal(id, &at, actual, what));
                }
            }
        } else {
            let what = "a mesh from logic names its logic item, 1 to 1,024 chunks, at most 65,536 vertices and 196,608 indices a chunk, and its positions, indices and counts arrays, or a skin";
            let actual = item.get("params").cloned().unwrap_or(Value::Null);
            issues.push(Issue::error("out_of_range", id, path, actual, what));
        }
        if issues.len() == before {
            issues.extend(raised(doc, id, item));
        }
    }
    issues
}

const SKIN_REACH: f64 = 10_000.0;
const LATTICES: [&str; 3] = ["plate@1", "tube@1", "ball@1"];

fn far(element: &[f64], origin: V3) -> Option<f64> {
    if let Some(x) = element.iter().copied().find(|x| !x.is_finite()) {
        return Some(x);
    }
    let off = |(x, o): &(&f64, f64)| (*x - o).abs();
    let d2: f64 = element
        .iter()
        .zip(origin)
        .map(|at| off(&at) * off(&at))
        .sum();
    let worst = element
        .iter()
        .zip(origin)
        .max_by(|a, b| off(a).total_cmp(&off(b)));
    worst
        .filter(|_| d2 > SKIN_REACH * SKIN_REACH)
        .map(|(x, _)| *x)
}

pub struct Skin {
    pub logic: String,
    pub positions: String,
    own: String,
    item: Option<String>,
    material: Option<String>,
    lattice: Option<Value>,
}

type Target = (String, Value, bool);

impl Skin {
    pub fn read(id: &str, item: &Value) -> Option<Skin> {
        let skin = item.get("params")?.get("skin")?;
        let named = |k: &str| skin.get(k).and_then(Value::as_str).map(str::to_string);
        Some(Skin {
            logic: named("logic")?,
            positions: named("positions")?,
            own: id.to_string(),
            item: named("item").filter(|i| i != "auto"),
            material: named("material"),
            lattice: skin.get("lattice").filter(|l| !l.is_null()).cloned(),
        })
    }

    pub fn form(&self) -> String {
        format!("{}.{}", self.logic, self.positions)
    }

    fn first(array: &dyn Steps) -> Vec<V3> {
        let read = Read::whole(&json!({"as": "f64"}), "vec3");
        let mapped = read.and_then(|r| columns::mapped(&r, array, 0, None));
        mapped.map_or(Vec::new(), |m| m.values.as_chunks::<3>().0.to_vec())
    }

    fn built_for(&self, doc: &Value, first: &[V3]) -> Option<Value> {
        let lattice = self.lattice.as_ref()?;
        let side = |v: &Value| v.as_u64().filter(|n| (2..=4_096).contains(n));
        let apart = |a: usize, b: usize| {
            let d = first.get(a).zip(first.get(b)).map(|(p, q)| sub(*q, *p));
            let len = d.map_or(0.0, |d| deep_canvas::ops::sqrt(dot(d, d)));
            if len > 0.0 {
                len
            } else {
                1.0
            }
        };
        let radius = lattice.get("tube").and_then(Value::as_f64);
        let mut item = if let Some(radius) = radius.filter(|r| *r > 0.0) {
            json!({"kind": "tube@1", "params": {"path": first, "radius": radius}})
        } else if let Some(detail) = lattice.get("ball").and_then(Value::as_u64) {
            json!({"kind": "ball@1", "params": {"tessellation": "geodesic", "detail": detail}})
        } else {
            let grid = lattice.get("plate")?.as_array()?;
            let (nu, nv) = (side(grid.first()?)?, side(grid.get(1)?)?);
            let size = [
                apart(0, 1) * (nu - 1) as f64,
                apart(0, nu as usize) * (nv - 1) as f64,
            ];
            json!({"kind": "plate@1", "params": {"grid": [nu - 1, nv - 1], "size": size, "two_sided": true}})
        };
        let own = doc.get("items").and_then(|i| i.get(&self.own));
        for kept in ["layer", "order"] {
            if let Some(v) = own.and_then(|o| o.get(kept)) {
                item[kept] = v.clone();
            }
        }
        if let Some(m) = &self.material {
            item["material"] = json!(m);
        }
        Some(item)
    }

    fn target(&self, doc: &Value, array: &dyn Steps) -> Option<Target> {
        match &self.item {
            Some(id) => Some((id.clone(), doc.get("items")?.get(id)?.clone(), false)),
            None => {
                let built = self.built_for(doc, &Skin::first(array))?;
                Some((format!("{}.auto", self.own), built, true))
            }
        }
    }

    fn origin(item: &Value) -> V3 {
        let pos = item.get("at").and_then(|a| a.get("pos")?.as_array());
        let part = |k: usize| pos.and_then(|p| p.get(k)?.as_f64()).unwrap_or(0.0);
        [part(0), part(1), part(2)]
    }

    fn lattice(doc: &Value, (id, item, _): &Target) -> Option<(&'static str, u64)> {
        let kind = LATTICES
            .into_iter()
            .find(|k| item.get("kind") == Some(&json!(k)))?;
        if kind == "tube@1" {
            let path = item.get("params")?.get("path")?.as_array()?;
            return Some((kind, path.len() as u64));
        }
        let built = crate::build::built(doc, id, item, &Default::default(), 0.0);
        let welded = built.ok()?.mesh?.welded();
        Some((kind, welded.iter().max().map_or(0, |m| u64::from(*m) + 1)))
    }

    fn refusals(&self, doc: &Value, id: &str, at: &str, array: &Value) -> Vec<Issue> {
        let form = self.form();
        let ty = array
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if ty != "vec3" {
            let actual = json!({"array": form, "type": ty, "expected": "vec3"});
            let what = "a skin from logic reads a vec3 array of particle positions";
            return vec![refusal(id, at, actual, what)];
        }
        let count = array.get("count").and_then(Value::as_u64).unwrap_or(0);
        let item = format!("items/{id}/params/skin/item");
        let target = self.target(doc, array);
        match target.as_ref().and_then(|t| Skin::lattice(doc, t)) {
            Some((_, lattice)) if lattice == count => Vec::new(),
            Some((kind, lattice)) => {
                let on = target.map(|t| t.0);
                let actual = json!({"array": form, "count": count, "item": on, "kind": kind, "lattice": lattice});
                let what =
                    "the array's count isn't the count of the lattice the skinned item is built on";
                vec![refusal(id, &item, actual, what)]
            }
            None if self.item.is_none() => {
                let at = format!("items/{id}/params/skin/lattice");
                let what = "a skin whose item is auto says the lattice the core builds: {plate: [nu, nv]}, {tube: radius} or {ball: detail}";
                let actual = self.lattice.clone().unwrap_or(Value::Null);
                vec![Issue::error("out_of_range", id, at, actual, what)]
            }
            None => {
                let what = "a skin from logic draws on a plate, a tube or a ball of the document, built on the array's lattice";
                vec![Issue::error(
                    "ref_unresolved",
                    id,
                    item,
                    json!(self.item),
                    what,
                )]
            }
        }
    }
}

pub fn skins(doc: &Value) -> BTreeSet<String> {
    meshes(doc)
        .filter_map(|(id, i)| Skin::read(id, i).map(|s| s.form()))
        .collect()
}

pub fn write_skins(doc: &mut Value, logic: Option<&Arrays>, t: i64) {
    let mut writes = Vec::new();
    for (id, item) in meshes(doc) {
        let Some(skin) = Skin::read(id, item) else {
            continue;
        };
        let form = skin.form();
        let array: &dyn Steps = match logic.and_then(|l| l.get(&form)) {
            Some(b) => b,
            None => match doc.get("arrays").and_then(|a| a.get(&form)) {
                Some(a) => a,
                None => continue,
            },
        };
        let Some(target) = skin.target(doc, array) else {
            continue;
        };
        let Some((kind, _)) = Skin::lattice(doc, &target) else {
            continue;
        };
        let read = Read::whole(&json!({"as": "f64"}), "vec3");
        let Some(m) = read.and_then(|r| columns::mapped(&r, array, t, None)) else {
            continue;
        };
        let origin = Skin::origin(&target.1);
        let lost = m.hidden.iter().any(|h| *h);
        let hidden = lost || m.values.chunks(3).any(|p| far(p, origin).is_some());
        let positions: Vec<Value> = m.values.chunks(3).map(|p| json!(p)).collect();
        writes.push((target, kind == "tube@1", hidden, positions));
    }
    let Some(items) = doc.get_mut("items").and_then(Value::as_object_mut) else {
        return;
    };
    for ((id, built, auto), path, hidden, positions) in writes {
        if auto {
            items.entry(id.clone()).or_insert(built);
        }
        let Some(item) = items.get_mut(&id).and_then(Value::as_object_mut) else {
            continue;
        };
        if hidden {
            item.insert("visible".into(), Value::Bool(false));
            continue;
        }
        item.remove("at");
        item.remove("parent");
        if path {
            if let Some(params) = item.get_mut("params").and_then(Value::as_object_mut) {
                params.insert("path".into(), Value::Array(positions));
            }
        } else {
            item.insert("skin".into(), json!({ "positions": positions }));
        }
    }
}

pub fn drawn_at(doc: &Value, id: &str, item: &Value, t: i64) -> Vec<(u32, Vec<V3>, Vec<u32>)> {
    let Some(spec) = Spec::read(item) else {
        return Vec::new();
    };
    let Ok(bakes) = read_bakes(doc.get("arrays"), &spec) else {
        return Vec::new();
    };
    let pos = item.get("at").and_then(|a| a.get("pos")?.as_array());
    let off = |k: usize| pos.and_then(|p| p.get(k)?.as_f64()).unwrap_or(0.0);
    let placed = |p: &V3| [p[0] + off(0), p[1] + off(1), p[2] + off(2)];
    (Held::default()
        .frame(id, &spec, &bakes, t, (None, None))
        .iter())
    .map(|piece| {
        let positions = piece.mesh.positions.iter().map(placed).collect();
        (piece.chunk, positions, piece.mesh.indices.clone())
    })
    .collect()
}

pub fn colliders(doc: &Value) -> Vec<(String, Value)> {
    let mut out = Vec::new();
    for (id, item) in meshes(doc) {
        for (chunk, vertices, indices) in drawn_at(doc, id, item, 0) {
            let triangles: Vec<&[u32]> = indices.chunks(3).collect();
            let shape = json!({"kind": "mesh", "vertices": vertices, "triangles": triangles});
            out.push((format!("{id}.chunk{chunk}"), shape));
        }
    }
    out
}

pub(crate) fn spec() -> KindSpec {
    let param =
        |name, ty, from: Value, to: Value| p(name, ty, "", Value::Null, "geometry", from, to);
    let name = |name, from: Value, to: Value| param(name, "name", from, to);
    let fixed = |name, ty| param(name, ty, Value::Null, Value::Null);
    let skin = json!({"logic": feed::LOGIC, "positions": "positions", "item": "auto", "lattice": {"tube": 0.1}});
    KindSpec {
        kind: KIND,
        module: "scene3d",
        params: vec![
            param("logic", "ID", json!(feed::LOGIC), json!("feed2")),
            fixed("chunks", "u16"),
            fixed("max_vertices", "u32"),
            fixed("max_indices", "u32"),
            name("positions", json!("positions"), json!("positions2")),
            name("normals", Value::Null, json!("normals")),
            name("uv0", Value::Null, json!("uvs")),
            name("colors", Value::Null, json!("tints")),
            name("indices", json!("indices"), json!("indices2")),
            name("counts", json!("counts"), json!("counts2")),
            param("skin", "{logic, positions, item}", Value::Null, skin)
                .takes("{logic: ID, positions: name, item?: ID, material?: ID, lattice?: {plate: [u16, u16]} | {tube: m} | {ball: u16}}"),
        ],
        reads: None,
        fixture: json!({
            feed::LOGIC: feed::logic(),
            "feed2": feed::logic(),
            "it": {"kind": KIND, "params": {"logic": feed::LOGIC, "chunks": 1, "max_vertices": 4, "max_indices": 6,
                   "positions": "positions", "indices": "indices", "counts": "counts"}},
        }),
    }
}

#[cfg(test)]
mod tests;
