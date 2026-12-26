use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::camera::Vec3;
use deep_canvas::document::Issue;
use deep_canvas::lens::Mapping;
use deep_canvas::refs;
use serde_json::{json, Map, Value};

use crate::lod;
use crate::scene::{
    apply, holds_nothing_3d, matmul, turn, Affine3, Camera, Layer3, Refused, Scene, Solid,
};

const FOV: f64 = 70.0;
const DEPTH: [f64; 2] = [0.01, 2.0];
const SECTIONS: [&str; 2] = ["items", "collections"];
const DRAWN_ELSEWHERE: [&str; 12] = [
    "camera@1",
    "light.sun@1",
    "light.point@1",
    "light.spot@1",
    "light.area@1",
    "light.probe@1",
    "sky@1",
    "puff@1",
    "cutaway@1",
    "effect@1",
    "particles@1",
    crate::volume::KIND,
];
const READS_A_PLACE: [&str; 17] = [
    "at/place/beside",
    "at/place/onto",
    "at/align/*/to",
    "at/fit/to",
    "params/along/curve",
    "params/anchor",
    "params/arc/to",
    "params/edges/of",
    "params/emit/anchor",
    "params/face",
    "params/from",
    "params/onto",
    "params/path",
    "params/points",
    "params/to",
    "params/trail/of",
    "params/view/through",
];

#[derive(Clone, Debug, PartialEq)]
pub struct Lens {
    pub camera: String,
    pub fov: f64,
    pub depth: [f64; 2],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Held {
    pub lens: Lens,
    pub layer: Layer3,
}

impl Layer3 {
    pub fn ids(&self) -> impl Iterator<Item = &String> {
        let solids = self.solids.iter().map(|s| &s.id);
        let lines = self.lines.iter().map(|l| &l.id);
        let points = self.points.iter().map(|p| &p.id);
        let labels = self.labels.iter().map(|l| &l.id);
        let images = self.images.iter().map(|i| &i.id);
        solids
            .chain(lines)
            .chain(points)
            .chain(labels)
            .chain(images)
    }
}

impl Scene {
    pub fn every_layer(&self) -> impl Iterator<Item = &Layer3> {
        let held = self
            .held
            .iter()
            .chain(self.views.iter().flat_map(|v| &v.held));
        self.layers.iter().chain(held.map(|h| &h.layer))
    }

    pub fn every_layer_mut(&mut self) -> impl Iterator<Item = &mut Layer3> {
        let views = self.views.iter_mut().flat_map(|v| &mut v.held);
        let held = self.held.iter_mut().chain(views);
        self.layers.iter_mut().chain(held.map(|h| &mut h.layer))
    }

    pub fn every_solid(&self) -> impl Iterator<Item = &Solid> {
        self.every_layer().flat_map(|l| &l.solids)
    }
}

fn frame(camera: &Camera) -> Affine3 {
    let ([c, s], right, up) = (camera.roll, camera.right, camera.up);
    [0, 1, 2].map(|k| {
        [
            right[k] * c + up[k] * s,
            up[k] * c - right[k] * s,
            -camera.forward[k],
            camera.eye[k],
        ]
    })
}

impl Lens {
    pub fn through(&self, camera: &Camera) -> Camera {
        Camera {
            perspective: true,
            scale: Mapping::Rectilinear.focal_px(self.fov, camera.size),
            near: self.depth[0],
            far: self.depth[1],
            leaves_out: None,
            ..camera.clone()
        }
    }
}

impl Held {
    pub fn seen(&self, by: &Camera) -> (Camera, Layer3) {
        let camera = self.lens.through(by);
        let mut layer = placed(&self.layer, &frame(by));
        let choices: Vec<lod::Choice> = (layer.solids.iter())
            .filter_map(|s| Some(lod::choose(&camera, s, s.lod.as_ref()?, None)))
            .collect();
        lod::resolve_layer(&camera, &mut layer, &mut choices.iter());
        (camera, layer)
    }

    pub(crate) fn keeping(&self, keep: Option<&BTreeSet<String>>) -> Held {
        let kept = |id: &str| {
            let owner = id.split_once('#').map_or(id, |(owner, _)| owner);
            keep.is_none_or(|k| k.contains(owner))
        };
        let keeps = crate::refresh::Keeps {
            solid: &kept,
            item: &kept,
            labels: true,
        };
        let mut layers = Vec::new();
        crate::refresh::layers(&mut layers, std::slice::from_ref(&self.layer), &keeps);
        Held {
            lens: self.lens.clone(),
            layer: layers.remove(0),
        }
    }

    pub(crate) fn settle(&mut self) {
        self.layer.fed.clear();
        self.layer.cycles.clear();
        for s in &mut self.layer.solids {
            (s.batch, s.row) = (0, 0);
        }
    }
}

fn placed(layer: &Layer3, by: &Affine3) -> Layer3 {
    let mut out = layer.clone();
    for s in &mut out.solids {
        s.model = matmul(by, &s.model);
    }
    for l in &mut out.lines {
        for s in &mut l.segments {
            (s.a, s.b) = (apply(by, s.a), apply(by, s.b));
        }
        l.points.iter_mut().for_each(|p| *p = apply(by, *p));
        if let Some(e) = &mut l.edges {
            let e = Arc::make_mut(e);
            e.model = matmul(by, &e.model);
        }
    }
    for p in &mut out.points {
        p.pos = apply(by, p.pos);
        if let Some(c) = &mut p.cloud {
            let c = Arc::make_mut(c);
            c.model = matmul(by, &c.model);
        }
    }
    for l in &mut out.labels {
        (l.pos, l.axes) = (apply(by, l.pos), l.axes.map(|a| turn(by, a)));
    }
    for i in &mut out.images {
        (i.pos, i.axes) = (apply(by, i.pos), i.axes.map(|a| turn(by, a)));
    }
    out
}

struct Fault {
    id: String,
    code: &'static str,
    path: String,
    what: String,
}

fn text<'a>(item: &'a Value, field: &str) -> Option<&'a str> {
    item.get(field).and_then(Value::as_str)
}

fn section<'a>(
    doc: &'a Map<String, Value>,
    name: &str,
) -> impl Iterator<Item = (&'a String, &'a Value)> {
    (doc.get(name).and_then(Value::as_object))
        .into_iter()
        .flatten()
}

fn named(doc: &Map<String, Value>) -> impl Iterator<Item = (&'static str, &String, &Value)> {
    SECTIONS.into_iter().flat_map(|name| {
        section(doc, name)
            .filter(|(_, v)| v.get("held").is_some_and(|h| !h.is_null()))
            .map(move |(id, v)| (name, id, v))
    })
}

fn lens(doc: &Map<String, Value>, held: &Value) -> Result<Lens, (&'static str, String, String)> {
    let bad = |field: &str, what: &str| ("out_of_range", field.to_string(), what.to_string());
    let fields = held.as_object().ok_or_else(|| bad("", "not an object"))?;
    let known = ["camera", "fov", "depth"];
    if let Some(name) = fields.keys().find(|k| !known.contains(&k.as_str())) {
        let what = "not a field of held".to_string();
        return Err(("unknown_field", format!("/{name}"), what));
    }
    let given = |name: &str| fields.get(name).filter(|v| !v.is_null());
    let camera = given("camera").and_then(Value::as_str);
    let item = camera.and_then(|c| doc.get("items")?.get(c));
    let Some(camera) = camera.filter(|_| item.and_then(|i| text(i, "kind")) == Some("camera@1"))
    else {
        let what = "names no camera of the document".to_string();
        return Err(("ref_unresolved", "/camera".into(), what));
    };
    let fov = given("fov").map_or(Some(FOV), Value::as_f64);
    let fov = (fov.filter(|f| *f > 0.0 && *f < 180.0))
        .ok_or_else(|| bad("/fov", "not an angle above 0 and below 180 degrees"))?;
    let depth = given("depth").map_or(Some(DEPTH), |d| {
        let [near, far] = d.as_array()?.as_slice() else {
            return None;
        };
        Some([near.as_f64()?, far.as_f64()?])
    });
    let depth = (depth.filter(|[near, far]| *near > 0.0 && far > near && far.is_finite()))
        .ok_or_else(|| {
            bad(
                "/depth",
                "not two distances in m, the first above 0 and below the second",
            )
        })?;
    Ok(Lens {
        camera: camera.to_string(),
        fov,
        depth,
    })
}

pub(crate) fn drawn_elsewhere(kind: &str) -> bool {
    let flat = deep_canvas_marks::scene::KINDS.contains(&kind);
    DRAWN_ELSEWHERE.contains(&kind) || flat && kind != "group@1" && !crate::contributed::draws(kind)
}

#[derive(Debug, Default)]
pub(crate) struct Holds {
    lenses: Vec<Lens>,
    of: BTreeMap<String, usize>,
    roots: BTreeSet<String>,
    seen_by: Option<(String, Camera)>,
}

impl Holds {
    fn read(doc: &Map<String, Value>) -> Result<Holds, Fault> {
        let mut out = Holds::default();
        for (name, id, v) in named(doc) {
            let lens = lens(doc, &v["held"]).map_err(|(code, field, what)| Fault {
                id: id.clone(),
                code,
                path: format!("{name}/{id}/held{field}"),
                what,
            })?;
            let at = out.lenses.iter().position(|l| *l == lens);
            let at = at.unwrap_or(out.lenses.len());
            if at == out.lenses.len() {
                out.lenses.push(lens);
            }
            if name == "items" {
                out.of.insert(id.clone(), at);
                out.roots.insert(id.clone());
                continue;
            }
            let collection = doc.get("collections").and_then(|c| c.get(id));
            let members = collection.and_then(|c| c.get("members")?.as_array());
            for m in members.into_iter().flatten().filter_map(Value::as_str) {
                out.of.entry(m.to_string()).or_insert(at);
            }
        }
        if out.lenses.is_empty() {
            return Ok(out);
        }
        let parent = |id: &str| text(doc.get("items")?.get(id)?, "parent");
        let up = |id: &str, of: &BTreeMap<String, usize>| {
            let mut at = parent(id);
            for _ in 0..64 {
                let p = at?;
                if let Some(k) = of.get(p) {
                    return Some(*k);
                }
                at = parent(p);
            }
            None
        };
        let members = out.of.iter().filter(|(id, k)| up(id, &out.of) != Some(**k));
        let roots: Vec<String> = members.map(|(id, _)| id.clone()).collect();
        out.roots.extend(roots);
        let children: Vec<(String, usize)> = section(doc, "items")
            .filter(|(id, _)| !out.of.contains_key(*id))
            .filter_map(|(id, _)| Some((id.clone(), up(id, &out.of)?)))
            .collect();
        out.of.extend(children);
        Ok(out)
    }

    pub(crate) fn of(doc: &Map<String, Value>) -> Result<Holds, Refused> {
        Holds::read(doc).map_err(|f| Refused {
            code: f.code,
            path: f.path,
        })
    }

    pub(crate) fn lens(&self, id: &str) -> Option<&Lens> {
        self.of.get(id).map(|k| &self.lenses[*k])
    }

    fn mixed<'a>(
        &self,
        doc: &'a Map<String, Value>,
        (id, item): (&str, &'a Value),
    ) -> Vec<(String, &'a str)> {
        let mut read = Vec::new();
        for field in READS_A_PLACE {
            refs::at_pattern(item, field, &format!("items/{id}"), &mut read);
        }
        let named = read.into_iter().filter_map(|(path, v)| {
            let name = v.as_str()?;
            Some((path, name.split_once('#').map_or(name, |(owner, _)| owner)))
        });
        let known = |name: &str| doc.get("items").is_some_and(|i| i.get(name).is_some());
        named
            .filter(|(_, name)| known(name) && self.lens(name) != self.lens(id))
            .collect()
    }

    pub(crate) fn see(&mut self, id: &str, camera: &Camera) {
        self.seen_by = Some((id.to_string(), camera.clone()));
    }

    pub(crate) fn ends_chain(&self, id: &str) -> bool {
        self.roots.contains(id)
    }

    pub(crate) fn in_world(&self, m: Affine3) -> Affine3 {
        match &self.seen_by {
            Some((_, camera)) => matmul(&frame(camera), &m),
            None => m,
        }
    }

    pub(crate) fn shown_at(&self, id: &str, p: Vec3) -> Vec3 {
        let (Some(lens), Some((seen_by, camera))) = (self.lens(id), &self.seen_by) else {
            return p;
        };
        match lens.through(camera).project(p) {
            Some([x, y, depth]) if lens.camera == *seen_by => camera.unproject(x, y, depth),
            _ => [0, 1, 2].map(|k| camera.eye[k] - camera.forward[k]),
        }
    }
}

pub(crate) fn slot(held: &mut Vec<Held>, lens: &Lens) -> usize {
    if let Some(k) = held.iter().position(|h| h.lens == *lens) {
        return k;
    }
    let layer = Layer3 {
        id: format!("#held{}", held.len()),
        ..Layer3::default()
    };
    held.push(Held {
        lens: lens.clone(),
        layer,
    });
    held.len() - 1
}

pub(crate) fn held_by<'a>(doc: &'a Value, camera: &str) -> Option<&'a str> {
    let held = |v: &Value| v["held"]["camera"].as_str() == Some(camera);
    let (_, id, _) = named(doc.as_object()?).find(|(_, _, v)| held(v))?;
    Some(id)
}

pub(crate) fn holds(doc: &Value) -> bool {
    let shown = |v: &&Value| v.get("visible") != Some(&Value::Bool(false));
    doc.as_object()
        .is_some_and(|doc| named(doc).any(|(_, _, v)| shown(&v)))
}

pub(crate) fn refusals(doc: &Value) -> Vec<Issue> {
    let Some(map) = doc.as_object() else {
        return Vec::new();
    };
    let issue = |id: &str, code, path: String, what: &str| {
        let actual = doc.pointer(&format!("/{path}")).cloned();
        Issue::error(code, id, path, actual.unwrap_or(json!(null)), what)
    };
    if named(map).next().is_none() {
        return Vec::new();
    }
    if holds_nothing_3d(doc) {
        let what = "held is a 3D item's, and this document is 2D";
        return named(map)
            .map(|(name, id, _)| issue(id, "out_of_range", format!("{name}/{id}/held"), what))
            .collect();
    }
    let holds = match Holds::read(map) {
        Ok(holds) => holds,
        Err(f) => return vec![issue(&f.id, f.code, f.path, &f.what)],
    };
    let mut out = Vec::new();
    for (id, item) in section(map, "items") {
        let kind = text(item, "kind").unwrap_or("");
        if holds.of.contains_key(id) && drawn_elsewhere(kind) {
            let what = format!("{id} is a {kind}, which draws on no surface a camera can hold");
            let own = item.get("held").is_some_and(|h| !h.is_null());
            let path = match own {
                true => format!("items/{id}/held"),
                false => format!("items/{id}/kind"),
            };
            out.push(issue(id, "out_of_range", path, &what));
        }
        for (path, named) in holds.mixed(map, (id, item)) {
            let what =
                format!("{id} reads the place of {named}, and a camera holds only one of them");
            out.push(issue(id, "out_of_range", path, &what));
        }
        let copied = item.pointer("/params/of").and_then(Value::as_array);
        let of = copied.into_iter().flatten().filter_map(Value::as_str);
        for (k, named) in of.enumerate() {
            let sequence = map["items"].get(named).and_then(|i| text(i, "kind"));
            if holds.of.contains_key(id) && sequence == Some("mesh.sequence@1") {
                let what = format!(
                    "{named} plays frame by frame, and its copies in {id}, which a camera holds, stand still"
                );
                out.push(issue(
                    id,
                    "out_of_range",
                    format!("items/{id}/params/of/{k}"),
                    &what,
                ));
            }
        }
    }
    out
}
