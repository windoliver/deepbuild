use std::sync::Arc;

use serde_json::{Map, Value};

use crate::geom::{add, sub, unit, Mesh, V3};
use crate::lod::Lod;
use crate::scene::{Refused, Scene, Shape, Solid};

#[derive(Clone, Debug)]
pub struct Dented {
    pub mesh: Arc<Mesh>,
    pub shape: Shape,
    pub lod: Option<Arc<Lod>>,
}

impl PartialEq for Dented {
    fn eq(&self, other: &Dented) -> bool {
        self.shape == other.shape
    }
}

fn read(item: &Value) -> Option<Option<Vec<V3>>> {
    let row = |v: &Value| {
        Some([
            v.get(0)?.as_f64()?,
            v.get(1)?.as_f64()?,
            v.get(2)?.as_f64()?,
        ])
    };
    let rows = item.get("dent")?.get("offsets").and_then(Value::as_array);
    Some(rows.and_then(|a| a.iter().map(row).collect()))
}

fn applied(mesh: &Mesh, offsets: &[V3]) -> Mesh {
    let (group, groups) = crate::skin::smoothed_together(mesh, &mesh.welded());
    let old = crate::skin::face_sums(mesh, &group, groups);
    let mut out = Mesh {
        lods: Vec::new(),
        rounded_as: None,
        ..mesh.clone()
    };
    for (p, o) in out.positions.iter_mut().zip(offsets) {
        *p = add(*p, *o);
    }
    let new = crate::skin::face_sums(&out, &group, groups);
    for (normal, g) in out.normals.iter_mut().zip(&group) {
        let (was, is) = (old[*g], new[*g]);
        if was != is && was != [0.0; 3] && is != [0.0; 3] {
            *normal = unit(add(*normal, sub(unit(is), unit(was))));
        }
    }
    out
}

fn shape_of(was: u64, offsets: &[V3]) -> u64 {
    let mut h = deep_canvas::schedule::Hasher::new("scene3d.dent");
    h.text(&was.to_string());
    let bytes: Vec<u8> = offsets
        .iter()
        .flatten()
        .flat_map(|x| x.to_le_bytes())
        .collect();
    h.bytes(&bytes);
    let key = h.finish().0;
    u64::from_le_bytes(std::array::from_fn(|k| key[k]))
}

pub(crate) fn onto(
    solids: &mut [Solid],
    (id, item, doc): (&str, &Value, &Map<String, Value>),
) -> Result<(), Refused> {
    let refused = || Refused {
        code: "out_of_range",
        path: format!("items/{id}/dent/offsets"),
    };
    let Some(offsets) = read(item) else {
        return Ok(());
    };
    let offsets = offsets.ok_or_else(refused)?;
    let mut rest = offsets.as_slice();
    for s in solids {
        let (Some(mesh), Shape::Built(was)) = (&s.mesh, s.shape) else {
            return Err(refused());
        };
        let count = mesh.positions.len();
        let own = match count == offsets.len() {
            true => &offsets[..],
            false => {
                let (own, after) = rest.split_at_checked(count).ok_or_else(refused)?;
                rest = after;
                own
            }
        };
        if s.skin.is_some() || s.sway.is_some() {
            return Err(refused());
        }
        let hash = shape_of(was, own);
        let mesh = Arc::new(applied(mesh, own));
        let path = format!("items/{id}");
        let lod = crate::scene::lod_of(item, &path, mesh.bounds(), Some((&mesh, hash)), doc)?;
        s.dent = Some(Arc::new(Dented {
            mesh,
            shape: Shape::Built(hash),
            lod,
        }));
    }
    match rest.is_empty() || rest.len() == offsets.len() {
        true => Ok(()),
        false => Err(refused()),
    }
}

pub fn drawn(scene: &Scene) -> Option<Scene> {
    let dented = |s: &Solid| s.dent.is_some();
    let sources = scene.sources.iter().flat_map(|s| s.iter());
    let mut layers = scene.every_layer().chain(sources);
    if !layers.any(|l| l.solids.iter().any(dented)) {
        return None;
    }
    let mut out = scene.clone();
    let mut sources = out.sources.take();
    for s in (out.every_layer_mut())
        .chain(sources.iter_mut().flat_map(Arc::make_mut))
        .flat_map(|l| &mut l.solids)
    {
        if let Some(d) = s.dent.take() {
            s.mesh = Some(d.mesh.clone());
            s.shape = d.shape;
            s.lod.clone_from(&d.lod);
        }
    }
    out.sources = sources;
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene::{evaluate, Labels};
    use serde_json::json;

    const DEEP: f64 = 0.5;
    const MIDDLE: usize = 12;

    fn scene(more: Value) -> Result<Scene, Refused> {
        let mut panel = json!({"kind": "plate@1", "order": "a1", "at": {"rot": [90, 0, 0]},
            "params": {"grid": [4, 4], "size": [2, 2], "paint": {"fill": {"role": "accent"}}}});
        for (key, value) in more.as_object().into_iter().flatten() {
            panel[key] = value.clone();
        }
        let doc = json!({"size": [400, 400], "camera": "cam", "items": {"panel": panel,
            "red": {"kind": "material@1", "params": {"base_color": [1, 0, 0, 1]}},
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 0, 5], "target": [0, 0, 0], "fov": 40}}}});
        let look = crate::look::Look3::read(&json!({"roles": {"accent": "#1aa3c8"}})).unwrap();
        evaluate(&doc, 0, &look, &mut Labels::new())
    }

    fn dented(vertices: usize) -> Value {
        let mut offsets = vec![[0.0; 3]; vertices];
        offsets[MIDDLE] = [0.0, -DEEP, 0.0];
        json!({"dent": {"offsets": offsets}})
    }

    fn mesh(scene: &Scene) -> &Mesh {
        scene.layers[0].solids[0].mesh.as_ref().expect("a mesh")
    }

    #[test]
    fn a_dent_moves_what_is_drawn_and_a_pick_still_meets_the_panel_as_built() {
        let (plain, dented) = (scene(json!({})).unwrap(), scene(dented(25)).unwrap());
        let picked = |s: &Scene| crate::hit::hits(s, [200.5, 200.5], &["panel"]);
        assert_eq!(picked(&plain).len(), 1, "the pick meets the panel");
        assert_eq!(picked(&dented), picked(&plain), "a pick");
        assert_eq!(mesh(&dented), mesh(&plain), "the mesh every check reads");

        assert_eq!(
            drawn(&plain),
            None,
            "a scene with no dent draws as it stands"
        );
        let shown = drawn(&dented).expect("a dented scene draws a mesh of its own");
        let (was, is) = (mesh(&plain), mesh(&shown));
        for (v, (a, b)) in was.positions.iter().zip(&is.positions).enumerate() {
            let sunk = if v == MIDDLE { DEEP } else { 0.0 };
            assert_eq!(*b, [a[0], a[1] - sunk, a[2]], "vertex {v}");
        }
        assert_eq!(is.normals[0], was.normals[0], "a corner no dent reaches");
        let beside = is.normals[MIDDLE + 1];
        assert!(
            beside[0] < -0.1,
            "a normal beside the dent leans into it: {beside:?}"
        );
        let shape = |s: &Scene| s.layers[0].solids[0].shape;
        assert_ne!(
            shape(&shown),
            shape(&plain),
            "the renderer keeps them apart"
        );
    }

    #[test]
    fn a_dent_reaches_a_panel_drawn_in_two_materials_and_one_of_another_count_is_refused() {
        let mut split = dented(25);
        split["materials"] = json!({"top": "red"});
        let whole = scene(json!({})).unwrap();
        let named = mesh(&whole).parts.contains_key("top");
        assert!(named, "the part: {:?}", mesh(&whole).parts.keys());
        let shown = drawn(&scene(split).unwrap()).expect("it draws dented");
        for s in &shown.layers[0].solids {
            let at = s.mesh.as_ref().expect("a mesh").positions[MIDDLE];
            assert_eq!(at[1], -DEEP, "{:?}", s.shape);
        }
        let refused = scene(dented(24)).expect_err("24 offsets for 25 vertices");
        assert_eq!(refused.path, "items/panel/dent/offsets");
    }

    #[test]
    fn a_dented_parts_corners_are_read_from_its_own_shape_not_from_the_whole_as_built() {
        use crate::rounding::{sharp_corners, RoundedAs};
        let panel = Arc::new(mesh(&scene(json!({})).unwrap()).clone());
        let part = Mesh {
            rounded_as: Some(RoundedAs::of(&panel)),
            ..Mesh::clone(&panel)
        };
        let sunk_by = |deep: f64| {
            let mut offsets = vec![[0.0; 3]; 25];
            offsets[MIDDLE] = [0.0, -deep, 0.0];
            sharp_corners(&applied(&part, &offsets))
        };
        assert_eq!(sunk_by(0.01), [false; 25], "a shallow dent stays round");
        assert!(sunk_by(DEEP)[MIDDLE], "the bottom of a deep one is sharp");
    }

    #[test]
    fn a_dent_reaches_a_panel_the_camera_holds() {
        let mut panel = dented(25);
        panel["held"] = json!({"camera": "cam", "fov": 40, "depth": [0.05, 10]});
        panel["at"] = json!({"pos": [0, 0, -5], "rot": [90, 0, 0]});
        let scene = scene(panel).unwrap();
        let middle = |s: &Scene| {
            let mesh = s.held[0].layer.solids[0].mesh.as_ref();
            mesh.expect("a mesh").positions[MIDDLE][1]
        };
        assert_eq!(middle(&scene), 0.0, "the mesh every check reads");
        let shown = drawn(&scene).expect("a held panel draws dented");
        assert_eq!(middle(&shown), -DEEP);
    }
}
