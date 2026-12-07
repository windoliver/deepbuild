//! #4236: bodies the document writes into each other. Before its first step, physics.audit reads
//! every pair of shape uses the world's collision groups let collide, as the world is written; a
//! pair deeper than `penetration.max` fails as `penetration` at step 0, naming both bodies and the
//! depth, with a fix that moves one of the two out along the contact's normal by the depth: the
//! dynamic one of a dynamic and a static body, else the later in canonical order. The fix is a
//! patch only for a body no joint holds and no channel places; for any other it is text. Every
//! bake's issues carry the same reading as the warning `physics.overlap`.

use serde_json::{json, Value};

use crate::doc::{BodyKind, World};

pub const OVERLAP: &str = "physics.overlap";

/// m: the depth past which the lint names a pair, physics.audit's default `penetration.max`.
pub const MAX: f64 = 0.01;

/// Two bodies written `depth` m into each other, `a` before `b` in canonical order, and the move
/// that clears it.
#[derive(Clone, Debug, PartialEq)]
pub struct Written {
    pub a: String,
    pub b: String,
    pub depth: f64,
    /// The body the fix moves, and its move, m.
    pub mover: String,
    pub by: [f64; 3],
    pub patch: Result<Vec<Value>, String>,
}

/// Whether the document leaves bodies `a` and `b` out of each other's contacts: a joint joins them
/// with `collide_connected` off.
pub fn joined(w: &World, a: &str, b: &str) -> bool {
    w.joints.values().any(|j| {
        let (x, y) = (j.a.body.as_deref(), j.b.body.as_deref());
        !j.collide_connected && ((x == Some(a) && y == Some(b)) || (x == Some(b) && y == Some(a)))
    })
}

/// The pair `a`, `b` read `depth` m deep, `normal` the contact's unit normal pointing from `a`
/// toward `b`.
pub fn written(w: &World, a: &str, b: &str, depth: f64, normal: [f64; 3]) -> Written {
    let (a, b, normal) = if a <= b {
        (a, b, normal)
    } else {
        (b, a, normal.map(|x| -x))
    };
    let dynamic = |id: &str| {
        w.bodies
            .get(id)
            .is_some_and(|x| x.kind == BodyKind::Dynamic)
    };
    let (mover, sign) = if dynamic(a) && !dynamic(b) {
        (a, -1.0)
    } else {
        (b, 1.0)
    };
    let by = normal.map(|x| sign * x * depth);
    Written {
        a: a.into(),
        b: b.into(),
        depth,
        mover: mover.into(),
        by,
        patch: patch(w, mover, by),
    }
}

fn patch(w: &World, id: &str, by: [f64; 3]) -> Result<Vec<Value>, String> {
    if let Some((j, _)) = w.joints.iter().find(|(_, j)| {
        [&j.a.body, &j.b.body]
            .iter()
            .any(|e| e.as_deref() == Some(id))
    }) {
        return Err(format!(
            "joint {j} holds it, and moving it alone would pull the joint apart"
        ));
    }
    let Some(body) = w.bodies.get(id) else {
        return Err("it is not a body of the world".into());
    };
    if let Some(x) = &body.follow {
        return Err(format!("a channel places it, by {x}"));
    }
    let p = body.pose.pos;
    let pos = [p[0] + by[0], p[1] + by[1], p[2] + by[2]];
    let value = if w.dimensions == 2 {
        json!([pos[0], pos[1]])
    } else {
        json!(pos)
    };
    Ok(vec![
        json!({"op": "set", "path": format!("bodies/{id}/pose/pos"), "value": value}),
    ])
}

impl Written {
    pub fn what(&self, step: u64, max: f64) -> String {
        let (a, b, d) = (&self.a, &self.b, self.depth);
        let when = if step == 0 {
            "as the document writes them, before the first step".to_string()
        } else {
            format!("as step {step} activates them")
        };
        format!(
            "{a} and {b} are written {d:.4} m into each other {when}, past penetration.max {max} m, so the solver pushes them apart with speed no input gave"
        )
    }

    pub fn fix(&self) -> Value {
        match &self.patch {
            Ok(ops) => json!(ops),
            Err(why) => {
                let [x, y, z] = self.by;
                json!(format!(
                    "Move {} by [{x:.4}, {y:.4}, {z:.4}] m, {:.4} m along the contact's normal, by hand: no patch is given, since {why}",
                    self.mover, self.depth
                ))
            }
        }
    }

    pub fn issue(&self, max: f64) -> Value {
        json!({"check": OVERLAP, "code": OVERLAP, "severity": "warning", "ids": [self.a, self.b],
               "path": format!("bodies/{}/pose/pos", self.mover), "measured": self.depth, "limit": max,
               "t": Value::Null, "what": self.what(0, max), "fix": self.fix()})
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn world(bodies: Value, joints: Value) -> World {
        let cube = json!({"kind": "box", "half": [0.5, 0.5, 0.5]});
        crate::doc::read(
            &json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
            "gravity": [0, -9.81, 0], "seed": 1, "mode": "dynamic",
            "capacity": {"bodies": 8, "shapes": 8, "joints": 4, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
            "shapes": {"cube": cube}, "bodies": bodies, "joints": joints}),
        )
        .expect("the world reads")
    }

    fn body(kind: &str, pos: [f64; 3]) -> Value {
        json!({"kind": kind, "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": pos}})
    }

    fn moved(o: &Written, w: &World) -> [f64; 3] {
        let ops = o.patch.as_ref().expect("a patch");
        let to = ops[0]["value"].as_array().expect("a point");
        let from = w.bodies[&o.mover].pose.pos;
        [0, 1, 2].map(|i| to[i].as_f64().unwrap() - from[i])
    }

    /// Whatever the depth and the normal, the patch moves the mover out by the depth along the
    /// normal, away from the other body: the dynamic one of a dynamic and a static body, whichever
    /// is named first, else the later.
    #[test]
    fn the_patch_moves_the_mover_out_by_the_depth_along_the_normal() {
        let normals = [
            [0.0, 1.0, 0.0],
            [1.0, 0.0, 0.0],
            [0.0, 0.6, 0.8],
            [-0.48, 0.6, -0.64],
        ];
        for depth in [0.011, 0.2, 0.5, 1.3] {
            for n in normals {
                for (a, b, kind_a, kind_b, mover) in [
                    ("a", "b", "dynamic", "static", "a"),
                    ("a", "b", "static", "dynamic", "b"),
                    ("a", "b", "dynamic", "dynamic", "b"),
                ] {
                    let w = world(
                        json!({a: body(kind_a, [0.0, 0.3, 0.0]), b: body(kind_b, [0.2, -1.0, 0.4])}),
                        json!({}),
                    );
                    let away = if mover == a { -1.0 } else { 1.0 };
                    let want = n.map(|v| away * v * depth);
                    for (x, y, toward) in [(a, b, n), (b, a, n.map(|v| -v))] {
                        let o = written(&w, x, y, depth, toward);
                        assert_eq!(
                            (o.a.as_str(), o.b.as_str(), o.mover.as_str()),
                            (a, b, mover)
                        );
                        let got = moved(&o, &w);
                        assert!(
                            (0..3).all(|i| (got[i] - want[i]).abs() < 1e-12),
                            "{kind_a}/{kind_b} {depth} m along {n:?}: moved {got:?}, not {want:?}"
                        );
                    }
                }
            }
        }
    }

    /// A body a joint holds gets its fix as text that names the joint.
    #[test]
    fn a_held_body_gets_text_naming_its_joint() {
        let w = world(
            json!({"cube": body("dynamic", [0.0, 0.5, 0.0]), "lid": body("dynamic", [0.0, 0.0, 0.0])}),
            json!({"hold": {"kind": "hinge", "a": "world", "b": "lid",
                "frame_a": {"anchor": [-1, 0, 0], "axis": [0, 0, 1]}, "frame_b": {"anchor": [-1, 0, 0], "axis": [0, 0, 1]}}}),
        );
        let o = written(&w, "cube", "lid", 0.2, [0.0, -1.0, 0.0]);
        assert_eq!(o.mover, "lid");
        let fix = o.fix();
        let text = fix.as_str().expect("text");
        assert!(text.contains("joint hold holds it"), "{text}");
    }
}
