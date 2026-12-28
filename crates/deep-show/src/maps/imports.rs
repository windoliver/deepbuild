use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::document::Issue;
use deep_canvas::schedule::{Canonical, Hasher};
use deep_canvas_scene3d::gltf;
use serde_json::{json, Map, Value};

use crate::hub::Hub;

pub const IDS_IN_FILE_ORDER: &str = "ids_in_file_order";
pub const OVERRIDE_DROPPED_SILENTLY: &str = "override_dropped_silently";
pub const OVERRIDE_REPOINTED: &str = "override_repointed";
pub const UNNAMED_BY_INDEX: &str = "unnamed_by_index";
pub const REKEYS_EVERY_IMPORT: &str = "rekeys_every_import";
pub const PLANTED: [&str; 5] = [
    IDS_IN_FILE_ORDER,
    OVERRIDE_DROPPED_SILENTLY,
    OVERRIDE_REPOINTED,
    UNNAMED_BY_INDEX,
    REKEYS_EVERY_IMPORT,
];

struct Entry {
    raw: String,
    name: Option<String>,
    parent: Option<usize>,
    transform: String,
    geometry: String,
    material: String,
    clip: String,
    walked: Option<usize>,
}

struct Removed {
    name: Option<String>,
    update: String,
    at: usize,
}

struct Line {
    entries: Arc<Vec<Entry>>,
    ids: Vec<String>,
    removed: BTreeMap<String, Removed>,
}

#[derive(Default)]
pub(crate) struct Imports {
    read: BTreeMap<String, Arc<Vec<Entry>>>,
    lines: BTreeMap<(String, String), Line>,
    kept: BTreeMap<(String, String, String), (Vec<String>, bool)>,
    made: i64,
}

fn mesh_assets(doc: &Value) -> impl Iterator<Item = (&str, &str)> {
    let assets = doc.get("assets").and_then(Value::as_object);
    assets
        .into_iter()
        .flatten()
        .filter(|(_, a)| a["kind"] == "mesh")
        .filter_map(|(n, a)| Some((n.as_str(), a.get("sha256")?.as_str()?)))
}

fn asset_of<'a>(doc: &'a Value, item: &'a Value) -> Option<(&'a str, &'a str)> {
    let named = item.pointer("/params/sha256")?.as_str()?;
    let mut held = mesh_assets(doc);
    held.find(|(n, sha)| *n == named || *sha == named)
}

fn placed<'a>(doc: &'a Value, name: &'a str) -> impl Iterator<Item = (&'a str, &'a Value)> {
    let items = doc.get("items").and_then(Value::as_object);
    items.into_iter().flatten().filter_map(move |(id, item)| {
        let ours = item["kind"] == "mesh.asset@1" && asset_of(doc, item)?.0 == name;
        ours.then_some((id.as_str(), item))
    })
}

fn entries(
    bytes: &[u8],
    sha: &str,
    scene: usize,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Option<(Vec<Entry>, usize)> {
    let held = gltf::held(bytes, sha, read).ok()?;
    let imported = gltf::import_lines(bytes, sha, scene, read, true).ok()?;
    let mut geometry = vec![String::new(); held.len()];
    let mut material = vec![String::new(); held.len()];
    let mut walked = vec![None; held.len()];
    for (w, node) in imported.nodes.iter().enumerate() {
        let mut g = Hasher::new("deep-show.import.geometry");
        let mut m = Hasher::new("deep-show.import.material");
        for p in &node.primitives {
            g.bytes(&p.mesh.canonical_bytes());
            let made = p.material.and_then(|i| imported.materials.get(i));
            m.text(&made.map_or_else(String::new, |x| x.params.to_string()));
            for lobe in made.into_iter().flat_map(|x| &x.lobes) {
                m.text(lobe.output)
                    .text(&lobe.input)
                    .text(&lobe.map.to_string());
            }
        }
        if node.index < held.len() {
            geometry[node.index] = g.finish().hex();
            material[node.index] = m.finish().hex();
            walked[node.index] = Some(w);
        }
    }
    let primitives: usize = imported.nodes.iter().map(|n| n.primitives.len()).sum();
    let out = held
        .into_iter()
        .enumerate()
        .map(|(i, h)| Entry {
            raw: h.id,
            name: h.name,
            parent: h.parent,
            transform: format!("{:?}", h.local),
            geometry: std::mem::take(&mut geometry[i]),
            material: std::mem::take(&mut material[i]),
            clip: h.clip,
            walked: walked[i],
        })
        .collect();
    Some((out, primitives + imported.images.len()))
}

fn same(a: &Entry, b: &Entry) -> [bool; 4] {
    [
        a.transform == b.transform,
        a.geometry == b.geometry,
        a.material == b.material,
        a.clip == b.clip,
    ]
}

fn matched(before: &[Entry], was: &[String], after: &[Entry]) -> Vec<String> {
    let mut ids = vec![String::new(); after.len()];
    let mut walk: Vec<Option<usize>> = vec![None];
    while let Some(up) = walk.pop() {
        let above = up.map(|p| ids[p].clone());
        let joined = |segment: &str| match &above {
            Some(a) => format!("{a}/{segment}"),
            None => segment.to_string(),
        };
        let segment = |i: usize| match &above {
            Some(a) => was[i].strip_prefix(&format!("{a}/")).map(str::to_string),
            None => Some(was[i].clone()),
        };
        let old: Vec<(usize, String)> = (0..before.len())
            .filter(|&i| before[i].parent.map(|p| &was[p]) == above.as_ref())
            .filter_map(|i| Some((i, segment(i)?)))
            .collect();
        let new: Vec<usize> = (0..after.len())
            .filter(|&i| after[i].parent == up)
            .collect();
        let key = |e: &Entry| e.name.clone().unwrap_or_default();
        let shared = |i: usize| {
            let k = key(&after[i]);
            k.is_empty() || new.iter().filter(|&&j| key(&after[j]) == k).count() > 1
        };
        let mut free: Vec<usize> = (0..old.len()).collect();
        for &i in new.iter().filter(|&&i| !shared(i)) {
            let k = key(&after[i]);
            if let Some(at) = free.iter().position(|&o| old[o].1 == k) {
                ids[i] = joined(&old[free.remove(at)].1);
            }
        }
        for &i in &new {
            if !ids[i].is_empty() {
                continue;
            }
            let k = key(&after[i]);
            let mut best: Option<(usize, [bool; 5])> = None;
            for (at, &o) in free.iter().enumerate() {
                if key(&before[old[o].0]) != k {
                    continue;
                }
                let [t, g, m, _] = same(&before[old[o].0], &after[i]);
                let score = [g, g && m, g && t, m, m && t];
                if (g || m) && best.is_none_or(|(_, b)| score > b) {
                    best = Some((at, score));
                }
            }
            if let Some((at, _)) = best {
                ids[i] = joined(&old[free.remove(at)].1);
            }
        }
        let mut used: BTreeSet<String> = old.iter().map(|(_, s)| s.clone()).collect();
        for &i in &new {
            if ids[i].is_empty() {
                let k = key(&after[i]);
                let segment = match !shared(i) && !used.contains(&k) {
                    true => k,
                    false => (0..)
                        .map(|n| format!("{k}~{n}"))
                        .find(|s| !used.contains(s))
                        .unwrap_or_default(),
                };
                used.insert(segment.clone());
                ids[i] = joined(&segment);
            }
            walk.push(Some(i));
        }
    }
    ids
}

fn compare(before: &[Entry], was: &[String], after: &[Entry], ids: &[String]) -> Value {
    let at: BTreeMap<&str, usize> = was
        .iter()
        .enumerate()
        .map(|(i, id)| (id.as_str(), i))
        .collect();
    let now: BTreeSet<&str> = ids.iter().map(String::as_str).collect();
    let added: Vec<&String> = ids
        .iter()
        .filter(|id| !at.contains_key(id.as_str()))
        .collect();
    let removed: Vec<&String> = was.iter().filter(|id| !now.contains(id.as_str())).collect();
    let changed: Vec<Value> = ids
        .iter()
        .enumerate()
        .filter_map(|(i, id)| {
            let kept = same(&before[*at.get(id.as_str())?], &after[i]);
            let what: Vec<&str> = ["transform", "geometry", "material", "clip"]
                .into_iter()
                .zip(kept)
                .filter_map(|(w, s)| (!s).then_some(w))
                .collect();
            (!what.is_empty()).then(|| json!({"id": id, "what": what}))
        })
        .collect();
    json!({"added": added, "removed": removed, "changed": changed})
}

impl Hub<'_> {
    fn first_ids(&self, after: &[Entry]) -> Vec<String> {
        match self.planted_as(IDS_IN_FILE_ORDER) {
            true => (after.iter())
                .map(|e| e.walked.map_or_else(|| e.raw.clone(), |w| w.to_string()))
                .collect(),
            false => after.iter().map(|e| e.raw.clone()).collect(),
        }
    }

    fn import_key(&mut self, sha: &str, scene: usize) -> String {
        let mut h = Hasher::new("deep-show.import");
        h.text(gltf::IMPORTER).text(sha).int(scene as i64);
        if self.planted_as(REKEYS_EVERY_IMPORT) {
            self.media.imports.made += 1;
            h.int(self.media.imports.made);
        }
        h.finish().hex()
    }

    pub(crate) fn import_assets(
        &mut self,
        doc: Option<&Value>,
        issues: &mut Vec<Issue>,
        reply: &mut Map<String, Value>,
    ) {
        let Some((doc, Some(doc_id))) = doc.map(|d| (d, d.get("id").and_then(Value::as_str)))
        else {
            return;
        };
        let named: Vec<(String, String)> = mesh_assets(doc)
            .map(|(n, s)| (n.to_string(), s.to_string()))
            .collect();
        let lines = &mut self.media.imports.lines;
        lines.retain(|(d, n), _| d != doc_id || named.iter().any(|(m, _)| m == n));
        if named.is_empty() {
            return;
        }
        let root = self.scenario.evidence.clone();
        let read = |s: &str| crate::evidence::read(&root, s);
        let mut out = Vec::new();
        for (name, sha) in named {
            let Some(bytes) = read(&sha) else { continue };
            let scene = placed(doc, &name)
                .find_map(|(_, i)| i.pointer("/params/node/scene")?.as_u64())
                .unwrap_or(0) as usize;
            let key = self.import_key(&sha, scene);
            let (after, decoded) = match self.media.imports.read.get(&key) {
                Some(e) => (e.clone(), 0),
                None => {
                    let Some((e, n)) = entries(&bytes, &sha, scene, &read) else {
                        continue;
                    };
                    let e = Arc::new(e);
                    self.media.imports.read.insert(key.clone(), e.clone());
                    (e, n)
                }
            };
            let line_key = (doc_id.to_string(), name.clone());
            let kept_key = (doc_id.to_string(), name.clone(), sha.clone());
            let line = self.media.imports.lines.remove(&line_key);
            let by_index = self.planted_as(UNNAMED_BY_INDEX) || self.planted_as(IDS_IN_FILE_ORDER);
            let ids = match (self.media.imports.kept.get(&kept_key), &line) {
                (Some((ids, _)), _) => ids.clone(),
                (None, Some(l)) if !by_index => matched(&l.entries, &l.ids, &after),
                (None, _) => self.first_ids(&after),
            };
            let raw = ids.iter().zip(after.iter()).all(|(id, e)| *id == e.raw);
            self.media
                .imports
                .kept
                .entry(kept_key)
                .or_insert((ids.clone(), raw));
            let paths: Vec<Value> = (ids.iter().enumerate())
                .map(|(i, id)| json!({"id": id, "path": format!("/nodes/{i}")}))
                .collect();
            let mut entry = json!({"asset": name, "sha256": sha, "key": key, "decoded": decoded,
                                   "ids": paths});
            let mut removed = BTreeMap::new();
            if let Some(l) = line {
                entry["compare"] = compare(&l.entries, &l.ids, &after, &ids);
                removed = l.removed;
                for (i, id) in l.ids.iter().enumerate() {
                    let name = l.entries[i].name.clone();
                    let gone = Removed {
                        name,
                        update: sha.clone(),
                        at: i,
                    };
                    removed.insert(id.clone(), gone);
                }
                removed.retain(|id, _| !ids.contains(id));
            }
            let silent =
                self.planted_as(OVERRIDE_DROPPED_SILENTLY) || self.planted_as(OVERRIDE_REPOINTED);
            for (item, it) in placed(doc, &name).filter(|_| !silent) {
                let overrides = it.pointer("/params/overrides").and_then(Value::as_object);
                for (id, r) in (overrides.into_iter().flatten())
                    .filter_map(|(id, _)| Some((id, removed.get(id)?)))
                {
                    let path = format!("items/{item}/params/overrides/{id}");
                    let actual = json!({"state": "detached", "name": r.name, "update": r.update});
                    let what = "an override on an import ID an update of the asset removed: it is kept and draws on nothing until it names an ID the asset holds";
                    let detached = Issue::error("detached", item, path, actual, what);
                    issues.push(Issue {
                        severity: "warning",
                        ..detached
                    });
                }
            }
            out.push(entry);
            let line = Line {
                entries: after,
                ids,
                removed,
            };
            self.media.imports.lines.insert(line_key, line);
        }
        reply.insert("imports".into(), Value::Array(out));
    }

    pub(crate) fn kept_imports(&self, doc: &Value) -> Option<Value> {
        let doc_id = doc.get("id")?.as_str()?;
        let items = doc.get("items")?.as_object()?;
        if !items.values().any(|it| it["kind"] == "mesh.asset@1") {
            return None;
        }
        let mut out = doc.clone();
        let mut changed = false;
        for (item, it) in items {
            let Some((name, sha)) = asset_of(doc, it).filter(|_| it["kind"] == "mesh.asset@1")
            else {
                continue;
            };
            let params = &mut out["items"][item]["params"];
            if params["sha256"] != sha {
                params["sha256"] = json!(sha);
                changed = true;
            }
            let kept_key = (doc_id.to_string(), name.to_string(), sha.to_string());
            let Some((ids, raw)) = self.media.imports.kept.get(&kept_key) else {
                continue;
            };
            if !raw {
                params["import_ids"] = json!(ids);
                changed = true;
            }
            let line = self
                .media
                .imports
                .lines
                .get(&(doc_id.to_string(), name.to_string()));
            let (Some(line), Some(overrides)) = (
                line.filter(|_| self.planted_as(OVERRIDE_REPOINTED)),
                params.get("overrides").and_then(Value::as_object),
            ) else {
                continue;
            };
            let repointed: Map<String, Value> = overrides
                .iter()
                .map(
                    |(id, v)| match line.removed.get(id).filter(|_| !ids.contains(id)) {
                        Some(r) => (
                            ids.get(r.at).cloned().unwrap_or_else(|| id.clone()),
                            v.clone(),
                        ),
                        None => (id.clone(), v.clone()),
                    },
                )
                .collect();
            params["overrides"] = Value::Object(repointed);
            changed = true;
        }
        changed.then_some(out)
    }
}
