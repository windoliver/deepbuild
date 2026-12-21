use std::collections::BTreeMap;

use deep_canvas::schedule::Session as DocSession;
use deep_canvas_geo::{shapes, Atlas};
use deep_canvas_marks::data::geo;
use deep_canvas_motion::eval;
use deep_canvas_scene3d::pointer::{self, Ray};
use deep_canvas_scene3d::scene::{mapped, Scene};
use serde_json::{json, Map, Value};

use super::RowBox;
use crate::hub::Hub;

fn items_of(doc: &Value) -> Option<&Map<String, Value>> {
    doc.get("items").and_then(Value::as_object)
}

fn orders<'a>(items: &'a Map<String, Value>, id: &str) -> &'a str {
    let order = items.get(id).and_then(|item| item["order"].as_str());
    order.unwrap_or_default()
}

pub(crate) fn held<'a>(
    doc: &'a Value,
    row: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Option<&'a Value> {
    let (set, key) = row.split_once('#')?;
    let item = items_of(doc)?
        .get(set)
        .filter(|item| geo::is_regions(item))?;
    let shapes = &item["params"]["shapes"];
    let asset = shapes.as_str().map(|name| &doc["assets"][name]);
    let sha = asset.unwrap_or(shapes)["sha256"].as_str()?;
    let shapes = match shapes::read(sha) {
        Ok(shapes) => shapes,
        Err(_) => shapes::keep(sha, &read(sha)?).ok()?,
    };
    shapes.regions.iter().any(|r| r.key == key).then_some(item)
}

pub(crate) fn lon_lat(doc: &Value, map: &str, page: [f64; 2]) -> Option<[f64; 2]> {
    Atlas::read(map, doc.pointer(&format!("/items/{map}"))?)
        .ok()?
        .back(page)
}

pub(crate) fn place(doc: &Value, map: &str, at: [f64; 2], t: i64, flat: bool) -> Option<[f64; 3]> {
    if !flat {
        return mapped::place_of(doc, map, t, at);
    }
    let map = Atlas::read(map, doc.pointer(&format!("/items/{map}"))?).ok()?;
    let [x, y] = map.place(at[0], at[1])?;
    Some([x, y, 0.0])
}

pub(crate) fn geometry_rows(
    doc: &Value,
    ids: &[String],
    scene: impl FnOnce() -> Result<Scene, Value>,
) -> Option<Value> {
    let (items, map) = (items_of(doc)?, doc.as_object()?);
    let set = |id: &String| {
        items
            .get(id)
            .is_some_and(|item| geo::map_of(item, items).is_some())
    };
    if ids.is_empty() || !ids.iter().all(set) || !geo::in_space(map) {
        return None;
    }
    let scene = match scene() {
        Ok(scene) => scene,
        Err(refused) => return Some(refused),
    };
    let rows = ids.iter().map(|id| {
        let key = |row: &str| {
            Some(
                row.strip_prefix(id.as_str())?
                    .strip_prefix('#')?
                    .to_string(),
            )
        };
        let points = scene.layers.iter().flat_map(|l| &l.points);
        let labels = scene.layers.iter().flat_map(|l| &l.labels);
        let placed = points
            .map(|p| (&p.id, p.pos))
            .chain(labels.map(|l| (&l.id, l.pos)));
        let mut rows: Map<String, Value> = placed
            .filter_map(|(row, [x, y, z])| {
                Some((key(row)?, json!({"place": {"x": x, "y": y, "z": z}})))
            })
            .collect();
        let boxes = scene.layers.iter().flat_map(|l| &l.solids);
        for solid in boxes.filter(|s| s.shape == deep_canvas_scene3d::scene::Shape::Box) {
            let Some(key) = key(&solid.id) else { continue };
            let m = &solid.model;
            let base = [0, 1, 2].map(|r| m[r][3] - m[r][1] / 2.0);
            let height = (0..3).map(|r| m[r][1] * m[r][1]).sum::<f64>().sqrt();
            let place = json!({"x": base[0], "y": base[1], "z": base[2]});
            rows.insert(key, json!({"place": place, "height": height}));
        }
        let (mut positions, mut indices) = (Vec::new(), Vec::new());
        let solids = scene.layers.iter().flat_map(|l| &l.solids);
        for solid in solids.filter(|s| s.id == *id) {
            let Some(mesh) = &solid.mesh else { continue };
            let from = positions.len() as u32;
            positions.extend(mapped::vertices(solid));
            indices.extend(mesh.indices.iter().map(|i| i + from));
        }
        let mut row = json!({"id": id, "kind": "marks@1", "rows": rows});
        if !indices.is_empty() {
            row["positions"] = json!(positions);
            row["indices"] = json!(indices);
        }
        row
    });
    Some(json!({"items": rows.collect::<Vec<_>>()}))
}

impl Hub<'_> {
    fn region_sets(&self, doc: &Value, session: &DocSession, t: i64) -> BTreeMap<String, Value> {
        let Some(items) = items_of(doc) else {
            return BTreeMap::new();
        };
        let mut sets: BTreeMap<String, Value> = (items.iter())
            .filter(|(_, item)| geo::is_regions(item))
            .map(|(id, item)| (id.clone(), item.clone()))
            .collect();
        let program = crate::film::program_of(&self.sched, session);
        if let (Some(program), Some(map), false) = (program, doc.as_object(), sets.is_empty()) {
            let mut state = program.state();
            program.evaluate(t, eval::Validity::Full, &mut state);
            for (id, item) in eval::written_with(map, &program, &state, |id| sets.contains_key(id))
            {
                sets.entry(id).and_modify(|held| *held = item);
            }
        }
        sets
    }

    pub(crate) fn region_rows(
        &self,
        doc: &Value,
        session: &DocSession,
        t: i64,
        at: Option<[f64; 2]>,
    ) -> BTreeMap<String, Vec<RowBox>> {
        let Some(items) = items_of(doc) else {
            return BTreeMap::new();
        };
        let rows = |id: &String, item: &Value| {
            let (of, how) = ((id.as_str(), item, items), geo::How::default());
            let mut rows = geo::boxes(of, how).unwrap_or_default();
            if let Some(at) = at {
                let held = geo::picked(of, at, how).ok().flatten();
                rows.retain(|(key, _)| Some(key) == held.as_ref());
            }
            let named = |(key, b)| (format!("{id}#{key}"), b, None);
            rows.into_iter().map(named).collect()
        };
        (self.region_sets(doc, session, t).iter())
            .map(|(id, item)| (id.clone(), rows(id, item)))
            .collect()
    }

    pub(crate) fn region_at(
        &mut self,
        panel: &str,
        doc: &str,
        over: Option<&str>,
        (t, p): (i64, [f64; 2]),
    ) -> Option<String> {
        let shown = self.sessions.get(doc)?.document().cloned()?;
        let items = items_of(&shown)?;
        items.values().find(|item| geo::is_regions(item))?;
        let found: Vec<String> = if self.scopes.get(panel)?.scope.pose().flat {
            let page = self.scopes.get(panel)?.scope.page_point(p)?;
            let session = self.evaluated(&shown, t);
            let rows = self.region_rows(&shown, &session, t, Some(page));
            rows.into_values().flatten().map(|row| row.0).collect()
        } else {
            let ray = self.ray_at(panel, doc, (t, p))?;
            let sets = items.iter().filter(|(_, item)| geo::is_regions(item));
            sets.filter_map(|(id, _)| {
                Some(format!(
                    "{id}#{}",
                    mapped::region_under(&shown, id, t, &ray)?
                ))
            })
            .collect()
        };
        let order = |id: &str| {
            let id = id.split('#').next().unwrap_or_default();
            (orders(items, id).to_string(), id.to_string())
        };
        let found = found.into_iter().max_by_key(|row| order(row))?;
        over.is_none_or(|over| order(over) <= order(&found))
            .then_some(found)
    }

    pub(crate) fn ray_at(
        &mut self,
        panel: &str,
        doc: &str,
        (t, p): (i64, [f64; 2]),
    ) -> Option<Ray> {
        let (scene, _) = self.scene_at(panel, doc, t).ok()??;
        let px = self.frame_px(panel, &scene, p);
        Some(pointer::ray(&scene.camera, px))
    }
}
