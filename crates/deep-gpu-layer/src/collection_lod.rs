use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::Arc;

use deep_canvas_scene3d::geom::{Mesh, V3};
use deep_canvas_scene3d::lod::{bands_at, largest_scale, Inset, Mask, Show, OF};
use deep_canvas_scene3d::scene::{Scene, Shape, Solid};
use serde_json::{json, Value};

use crate::merge::{content_key, place};
use crate::refusal::Refusal;

pub type Bands = (Vec<Show>, Option<u32>);

struct Proxy {
    mesh: Arc<Mesh>,
    hash: u64,
    keys: BTreeMap<String, String>,
}

struct Collection {
    name: String,
    members: BTreeSet<String>,
    below_px: f64,
    margin: f64,
    keys: BTreeMap<String, String>,
    proxy: Option<Proxy>,
}

#[derive(Default)]
pub struct Collections {
    list: Vec<Collection>,
    ignores_edits: bool,
}

impl Collections {
    pub fn of(
        doc: &Value,
        assets: &BTreeMap<String, PathBuf>,
        ignores_edits: bool,
    ) -> Result<Collections, Refusal> {
        let mut list = Vec::new();
        let empty = serde_json::Map::new();
        let all = doc["collections"].as_object().unwrap_or(&empty);
        for (name, c) in all {
            let Some(lod) = c.get("lod").filter(|l| !l.is_null()) else {
                continue;
            };
            let path = format!("collections/{name}/lod");
            let bad = |k: &str| Refusal::new("out_of_range", format!("{path}/{k}"));
            let below_px = lod["below_px"]
                .as_f64()
                .filter(|v| v.is_finite() && *v > 0.0)
                .ok_or_else(|| bad("below_px"))?;
            let margin = match lod.get("margin") {
                None | Some(Value::Null) => 0.1,
                Some(m) => m
                    .as_f64()
                    .filter(|m| (0.0..1.0).contains(m))
                    .ok_or_else(|| bad("margin"))?,
            };
            let job = lod["proxy"].as_str().ok_or_else(|| bad("proxy"))?;
            let members: BTreeSet<String> = c["members"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|m| Some(m.as_str()?.to_string()))
                .collect();
            let keys = members
                .iter()
                .map(|m| (m.clone(), content_key(&doc["items"][m])))
                .collect();
            let proxy = match assets.get(job) {
                Some(file) => Some(proxy_of(file).map_err(|p| bad(&format!("proxy: {p}")))?),
                None => None,
            };
            list.push(Collection {
                name: name.clone(),
                members,
                below_px,
                margin,
                keys,
                proxy,
            });
        }
        Ok(Collections {
            list,
            ignores_edits,
        })
    }

    pub fn apply(&self, scene: &mut Scene) -> Vec<Bands> {
        (self.list.iter())
            .map(|c| {
                let bands = self.choose(c, scene);
                draw(scene, c, &bands);
                bands
            })
            .collect()
    }

    pub fn follow(&self, scene: &mut Scene, chosen: &[Bands]) {
        for (c, bands) in self.list.iter().zip(chosen) {
            draw(scene, c, bands);
        }
    }

    pub fn rows(&self, chosen: &[Bands]) -> Vec<Value> {
        (self.list.iter().zip(chosen))
            .map(|(c, (bands, blend))| {
                json!({
                    "collection": c.name,
                    "bands": bands.iter().map(|b| b.name()).collect::<Vec<_>>(),
                    "blend": blend.map(|l| json!({"level": l, "of": OF})),
                    "stale": self.stale(c),
                })
            })
            .collect()
    }

    fn stale(&self, c: &Collection) -> bool {
        match &c.proxy {
            None => true,
            Some(_) if self.ignores_edits => false,
            Some(p) => p.keys != c.keys,
        }
    }

    fn choose(&self, c: &Collection, scene: &Scene) -> Bands {
        let drawn = c.members.iter().all(|m| scene.camera.draws(m));
        match bounds(scene, &c.members) {
            Some([lo, hi]) if !self.stale(c) && drawn => {
                let centre = [0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0);
                let side = (0..3).map(|k| hi[k] - lo[k]).fold(0.0, f64::max);
                let camera = &scene.camera;
                let size = side * camera.px_per_m(camera.to_view(centre)[2]);
                let (bands, blend) = bands_at(&[(c.below_px, Show::Proxy)], c.margin, size);
                let blend = blend.filter(|_| bands.len() == 2);
                (bands, blend)
            }
            _ => (vec![Show::Full], None),
        }
    }
}

fn draw(scene: &mut Scene, c: &Collection, (bands, blend): &Bands) {
    if let Some(p) = c.proxy.as_ref().filter(|_| bands.contains(&Show::Proxy)) {
        swap(scene, c, p, *blend);
    }
}

fn proxy_of(file: &PathBuf) -> Result<Proxy, String> {
    let bytes = std::fs::read(file).map_err(|e| e.to_string())?;
    let mesh = deep_canvas_scene3d::gltf::mesh(&bytes, &json!(0))?;
    let doc: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    let keys = doc
        .pointer("/meshes/0/primitives/0/extras/members")
        .and_then(Value::as_array)
        .ok_or("a merge job's output, with extras.members")?
        .iter()
        .filter_map(|m| {
            Some((
                m["item"].as_str()?.to_string(),
                m["key"].as_str()?.to_string(),
            ))
        })
        .collect();
    let sha = crate::frames::hex(&bytes);
    let hash = u64::from_str_radix(&sha[..16], 16).map_err(|e| e.to_string())?;
    Ok(Proxy {
        mesh: Arc::new(mesh),
        hash,
        keys,
    })
}

fn bounds(scene: &Scene, members: &BTreeSet<String>) -> Option<[V3; 2]> {
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for s in scene.layers.iter().flat_map(|l| &l.solids) {
        if !members.contains(&s.id) {
            continue;
        }
        let [a, b] = s
            .mesh
            .as_ref()
            .map_or([[-0.5; 3], [0.5; 3]], |m| m.bounds());
        for corner in 0..8 {
            let p = [0, 1, 2].map(|k| if corner & (1 << k) == 0 { a[k] } else { b[k] });
            let w = place(&s.model, p);
            for k in 0..3 {
                lo[k] = lo[k].min(w[k]);
                hi[k] = hi[k].max(w[k]);
            }
        }
    }
    lo[0].is_finite().then_some([lo, hi])
}

fn swap(scene: &mut Scene, c: &Collection, p: &Proxy, blend: Option<u32>) {
    let mask = |lower: bool| {
        blend.map(|level| Mask {
            level,
            lower,
            pair: true,
        })
    };
    let members = (scene.layers.iter().flat_map(|l| &l.solids))
        .filter(|s| c.members.contains(&s.id) && !s.cast_only && blend.is_some());
    let farthest_off = members
        .map(|s| s.inset.m * largest_scale(&s.model))
        .fold(0.0, f64::max);
    let mut proxy: Option<Solid> = None;
    for layer in &mut scene.layers {
        let mut at = None;
        for (k, s) in layer.solids.iter_mut().enumerate() {
            if !c.members.contains(&s.id) {
                continue;
            }
            if proxy.is_none() {
                let mut d = s.clone();
                d.id.clone_from(&c.name);
                d.shape = Shape::Built(p.hash);
                d.mesh = Some(p.mesh.clone());
                d.model = [
                    [1.0, 0.0, 0.0, 0.0],
                    [0.0, 1.0, 0.0, 0.0],
                    [0.0, 0.0, 1.0, 0.0],
                ];
                d.lod = None;
                d.maps = None;
                d.stroke = None;
                d.cast_only = false;
                d.inset = Inset {
                    m: farthest_off,
                    beside_another_level: blend.is_some(),
                };
                d.mask = mask(true);
                proxy = Some(d);
                at = Some(k);
            }
            s.mask = mask(false);
            s.inset.beside_another_level = blend.is_some();
        }
        if blend.is_none() {
            layer.solids.retain(|s| !c.members.contains(&s.id));
        }
        if let (Some(d), Some(_)) = (&proxy, at) {
            layer.solids.push(d.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Labels};

    fn two_balls_seen_from(distance: f64) -> Scene {
        let item = |kind: &str, params: Value| json!({"kind": kind, "layer": "main", "order": "a1", "params": params});
        let cam = json!({"projection": "perspective", "position": [0, 0, distance], "target": [0, 0, 0], "fov": 40});
        let ball = || item("ball@1", json!({"radius": 1}));
        let doc = json!({"profile": "scene", "size": [320, 240], "camera": "cam", "layers": {"main": {"writer": "a", "order": "a0"}},
                         "items": {"cam": item("camera@1", cam), "left": ball(), "right": ball()}});
        let look = Look3::read(&json!({"roles": {"ink": "#202020", "muted": "#808080"}}))
            .expect("the look reads");
        evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates")
    }

    fn names(scene: &Scene) -> Vec<&str> {
        let solids = scene.layers.iter().flat_map(|l| &l.solids);
        solids.map(|s| s.id.as_str()).collect()
    }

    #[test]
    fn a_moment_draws_a_collection_the_way_its_frame_does() {
        let mut near = two_balls_seen_from(9.0);
        let mesh = near.layers[0].solids[0].mesh.clone();
        let pair = Collection {
            name: "pair".to_string(),
            members: ["left", "right"].map(str::to_string).into(),
            below_px: 60.0,
            margin: 0.0,
            keys: BTreeMap::new(),
            proxy: Some(Proxy {
                mesh: mesh.expect("a ball's mesh"),
                hash: 1,
                keys: BTreeMap::new(),
            }),
        };
        let collections = Collections {
            list: vec![pair],
            ..Collections::default()
        };
        let chosen = collections.apply(&mut near);
        let [mut alone, mut moment] = [30.0, 30.0].map(two_balls_seen_from);
        collections.apply(&mut alone);
        collections.follow(&mut moment, &chosen);
        assert_eq!(names(&alone), ["pair"]);
        assert_eq!(names(&moment), ["left", "right"]);
    }
}
