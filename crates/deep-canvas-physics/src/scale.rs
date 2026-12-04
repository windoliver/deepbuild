use std::f64::consts::PI;

use deep_canvas::ops;
use serde_json::{json, Value};

use crate::check::fix;
use crate::doc::{matrix, Body, BodyKind, Shape, World};

pub const INERTIA_SCALE: &str = "physics.inertia_scale";

pub const MOST_INERTIA_SCALE: f64 = 10.0;

const AXES: [&str; 3] = ["x", "y", "z"];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Planted {
    #[default]
    None,
    AboveZeroOnly,
    OwnCentre,
}

type V = [f64; 3];
type M = [V; 3];

struct Piece {
    volume: f64,
    per_kg: V,
    turn: M,
    at: V,
    density: Option<f64>,
}

fn mul(a: &M, b: &M) -> M {
    [0, 1, 2].map(|i| [0, 1, 2].map(|j| (0..3).map(|k| a[i][k] * b[k][j]).sum()))
}

fn apply(m: &M, v: V) -> V {
    [0, 1, 2].map(|i| (0..3).map(|j| m[i][j] * v[j]).sum())
}

fn solid(shape: &Shape) -> Option<(f64, V)> {
    match *shape {
        Shape::Sphere { radius: r } => Some((4.0 / 3.0 * PI * r * r * r, [0.4 * r * r; 3])),
        Shape::Box { half: [x, y, z] } => Some((
            8.0 * x * y * z,
            [
                (y * y + z * z) / 3.0,
                (x * x + z * z) / 3.0,
                (x * x + y * y) / 3.0,
            ],
        )),
        Shape::Cylinder {
            half_height: h,
            radius: r,
        } => {
            let across = r * r / 4.0 + h * h / 3.0;
            Some((2.0 * PI * r * r * h, [across, r * r / 2.0, across]))
        }
        Shape::Capsule {
            half_height: h,
            radius: r,
        } => {
            let (tube, ends) = (2.0 * PI * r * r * h, 4.0 / 3.0 * PI * r * r * r);
            let (t, e) = (tube / (tube + ends), ends / (tube + ends));
            let across = t * (r * r / 4.0 + h * h / 3.0) + e * (0.4 * r * r + h * h + 0.75 * h * r);
            Some((
                tube + ends,
                [across, t * r * r / 2.0 + e * 0.4 * r * r, across],
            ))
        }
        _ => None,
    }
}

fn pieces(w: &World, b: &Body) -> Option<Vec<Piece>> {
    let mut out = Vec::new();
    for u in &b.shapes {
        let density = u
            .material
            .as_ref()
            .and_then(|m| w.contact_materials.get(m))
            .map_or(w.defaults.density, |m| m.density);
        let (r, t) = (matrix(&u.offset.rot), u.offset.pos);
        let children = match w.shapes.get(&u.shape)? {
            Shape::Compound { children } => children
                .iter()
                .map(|(id, pose)| {
                    let at = apply(&r, pose.pos);
                    (
                        id,
                        mul(&r, &matrix(&pose.rot)),
                        [0, 1, 2].map(|i| at[i] + t[i]),
                    )
                })
                .collect(),
            _ => vec![(&u.shape, r, t)],
        };
        for (id, turn, at) in children {
            let (volume, per_kg) = solid(w.shapes.get(id)?)?;
            out.push(Piece {
                volume,
                per_kg,
                turn,
                at,
                density,
            });
        }
    }
    (!out.is_empty()).then_some(out)
}

fn shapes_moments(w: &World, b: &Body, planted: Planted) -> Option<V> {
    let pieces = pieces(w, b)?;
    let total: f64 = pieces.iter().map(|p| p.volume).sum();
    let masses = pieces
        .iter()
        .map(|p| match b.mass {
            Some(m) => Some(m * p.volume / total),
            None => p.density.map(|d| d * p.volume),
        })
        .collect::<Option<Vec<f64>>>()?;
    let mass: f64 = masses.iter().sum();
    if mass <= 0.0 {
        return None;
    }
    let own = [0, 1, 2].map(|i| {
        pieces
            .iter()
            .zip(&masses)
            .map(|(p, m)| m * p.at[i])
            .sum::<f64>()
            / mass
    });
    let centre = match (planted, b.centre_of_mass) {
        (Planted::OwnCentre, _) | (_, None) => own,
        (_, Some(written)) => written,
    };
    Some([0, 1, 2].map(|i| {
        pieces
            .iter()
            .zip(&masses)
            .map(|(p, m)| {
                let turned: f64 = (0..3)
                    .map(|k| p.turn[i][k] * p.turn[i][k] * p.per_kg[k])
                    .sum();
                let d = [0, 1, 2].map(|j| p.at[j] - centre[j]);
                let off: f64 = (0..3).filter(|j| *j != i).map(|j| d[j] * d[j]).sum();
                m * (turned + off)
            })
            .sum()
    }))
}

fn shown(x: f64) -> f64 {
    if x == 0.0 || !x.is_finite() {
        return x;
    }
    let place = ops::powi(10.0, 3 - ops::log10(x.abs()).floor() as i32);
    (x * place).round() / place
}

pub fn issues(w: &World, planted: Planted) -> Vec<Value> {
    let mut out = Vec::new();
    if planted == Planted::AboveZeroOnly {
        return out;
    }
    for (id, b) in &w.bodies {
        let Some(written) = b.inertia.filter(|_| b.kind == BodyKind::Dynamic) else {
            continue;
        };
        let Some(shapes) = shapes_moments(w, b, planted) else {
            continue;
        };
        for (axis, (i, s)) in AXES.iter().zip(written.into_iter().zip(shapes)) {
            if s <= 0.0 {
                continue;
            }
            let ratio = i / s;
            if ratio <= MOST_INERTIA_SCALE && ratio >= 1.0 / MOST_INERTIA_SCALE {
                continue;
            }
            let what = format!(
                "body {id}'s written inertia about its {axis} axis, {} kg·m², is {} times the {} kg·m² its shapes give at its mass, outside 1:10 to 10:1, so it turns as no body of its shapes would",
                shown(i),
                shown(ratio),
                shown(s)
            );
            out.push(
                json!({"check": "document.validate", "code": INERTIA_SCALE, "severity": "warning",
                "ids": [id], "path": format!("bodies/{id}/inertia"), "axis": axis, "actual": i,
                "written": i, "shapes": s, "ratio": ratio, "t": Value::Null, "what": what,
                "fix": fix(INERTIA_SCALE)}),
            );
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use super::*;
    use crate::check::check;
    use crate::{caps, roles};

    fn world(shapes: Value, bodies: Value, materials: Value) -> World {
        let doc = json!({"kind": "physics.world@1",
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 16, "particles": 0},
            "contact_materials": materials, "shapes": shapes, "bodies": bodies});
        check(&doc, caps::asked(&doc), &roles::TABLE).expect("the check takes the world")
    }

    fn raised_under(planted: Planted, shapes: Value, body: Value) -> Vec<(String, f64, f64)> {
        issues(&world(shapes, json!({"b": body}), json!({})), planted)
            .iter()
            .map(|i| {
                assert_eq!(
                    (&i["code"], &i["ids"], &i["severity"]),
                    (&json!(INERTIA_SCALE), &json!(["b"]), &json!("warning"))
                );
                let f = |k: &str| i[k].as_f64().unwrap();
                (
                    i["axis"].as_str().unwrap().to_string(),
                    f("shapes"),
                    f("ratio"),
                )
            })
            .collect()
    }

    fn raised(shapes: Value, body: Value) -> Vec<(String, f64, f64)> {
        raised_under(Planted::None, shapes, body)
    }

    fn near(a: f64, b: f64) -> bool {
        (a - b).abs() <= b.abs() * 0.01
    }

    fn ball(i: f64) -> Vec<(String, f64, f64)> {
        raised(
            json!({"s": {"kind": "sphere", "radius": 0.1}}),
            json!({"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1, "inertia": [i, i, i]}),
        )
    }

    #[test]
    fn a_coin_written_a_thousand_times_its_moments_is_flagged_on_each_axis() {
        let shapes = json!({"s": {"kind": "cylinder", "radius": 0.02, "half_height": 0.005}});
        let body = json!({"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 0.005, "inertia": [0.001, 0.001, 0.001]});
        let got = raised(shapes.clone(), body.clone());
        let want = [
            ("x", 5.42e-7, 1846.0),
            ("y", 1.0e-6, 1000.0),
            ("z", 5.42e-7, 1846.0),
        ];
        assert_eq!(got.len(), 3, "{got:?}");
        for ((axis, s, r), (a, ws, wr)) in got.iter().zip(want) {
            assert!(axis == a && near(*s, ws) && near(*r, wr), "{got:?}");
        }
        assert_eq!(raised_under(Planted::AboveZeroOnly, shapes, body), []);
    }

    #[test]
    fn a_ball_far_above_or_below_its_moments_is_flagged_and_its_own_is_not() {
        let ratios = |i: f64| ball(i).iter().map(|(_, _, r)| *r).collect::<Vec<f64>>();
        assert!(ratios(3.48).len() == 3 && ratios(3.48).iter().all(|r| near(*r, 870.0)));
        assert!(ratios(0.000004).len() == 3 && ratios(0.000004).iter().all(|r| near(*r, 0.001)));
        assert_eq!(ball(0.004), []);
        assert_eq!(ball(0.00667), []);
    }

    #[test]
    fn a_disc_written_as_a_ring_and_a_box_written_its_own_are_within_the_factor() {
        let disc = json!({"s": {"kind": "cylinder", "radius": 0.1, "half_height": 0.005}});
        let ring = json!({"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1, "inertia": [0.005, 0.01, 0.005]});
        assert_eq!(raised(disc, ring), []);
        let boxed = json!({"s": {"kind": "box", "half": [0.1, 0.2, 0.3]}});
        let own = json!({"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 3, "inertia": [0.13, 0.1, 0.05]});
        assert_eq!(raised(boxed, own), []);
    }

    #[test]
    fn a_compound_with_a_written_centre_is_read_about_that_point() {
        let shapes = json!({
            "ball": {"kind": "sphere", "radius": 0.1},
            "needle": {"kind": "box", "half": [0.001, 0.5, 0.001]},
            "both": {"kind": "compound", "children": [{"shape": "ball"}, {"shape": "needle"}]}
        });
        let body = json!({"kind": "dynamic", "shapes": [{"shape": "both"}], "mass": 1,
            "centre_of_mass": [0, 0.49, 0], "inertia": [0.2442, 0.004, 0.2442]});
        assert_eq!(raised(shapes.clone(), body.clone()), []);
        let own = raised_under(Planted::OwnCentre, shapes, body);
        let axes: Vec<&str> = own.iter().map(|(a, _, _)| a.as_str()).collect();
        assert_eq!(axes, ["x", "z"], "{own:?}");
        assert!(own.iter().all(|(_, _, r)| near(*r, 59.9)), "{own:?}");
    }

    #[test]
    fn two_shapes_far_apart_are_read_about_their_shared_centre() {
        let shapes = json!({"s": {"kind": "sphere", "radius": 0.1}});
        let body = |i: [f64; 3]| {
            json!({"kind": "dynamic", "shapes": [
                {"shape": "s", "offset": {"pos": [-1, 0, 0]}}, {"shape": "s", "offset": {"pos": [1, 0, 0]}}
            ], "mass": 2, "inertia": i})
        };
        assert_eq!(raised(shapes.clone(), body([0.008, 2.008, 2.008])), []);
        let each = raised(shapes, body([0.008, 0.008, 0.008]));
        let axes: Vec<&str> = each.iter().map(|(a, _, _)| a.as_str()).collect();
        assert_eq!(axes, ["y", "z"], "{each:?}");
    }

    #[test]
    fn a_density_weighs_a_body_that_writes_no_mass() {
        let w = world(
            json!({"s": {"kind": "box", "half": [0.05, 0.05, 0.05]}}),
            json!({"b": {"kind": "dynamic", "shapes": [{"shape": "s", "contact_material": "steel"}], "inertia": [1.67, 1.67, 1.67]}}),
            json!({"steel": {"density": 1000}}),
        );
        let ratios: Vec<f64> = issues(&w, Planted::None)
            .iter()
            .map(|i| i["ratio"].as_f64().unwrap())
            .collect();
        assert!(
            ratios.len() == 3 && ratios.iter().all(|r| near(*r, 1000.0)),
            "{ratios:?}"
        );
    }

    #[test]
    fn a_body_without_inertia_or_not_dynamic_is_not_read() {
        let s = json!({"s": {"kind": "sphere", "radius": 0.1}});
        let unwritten = json!({"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1});
        assert_eq!(raised(s.clone(), unwritten), []);
        let w = world(
            s,
            json!({"b": {"kind": "static", "shapes": [{"shape": "s"}]}}),
            json!({}),
        );
        let mut held = w.clone();
        held.bodies.get_mut("b").unwrap().inertia = Some([3.48; 3]);
        assert_eq!(issues(&held, Planted::None), Vec::<Value>::new());
    }
}
