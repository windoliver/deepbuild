use serde_json::Value;

use super::{prism, Fault};
use crate::geom::{Mesh, V2};
use crate::params::{bad, num, pair};

pub(super) fn display_size(p: &Value) -> Result<(V2, f64), Fault> {
    let size = p
        .get("size")
        .and_then(pair)
        .filter(|s| s[0] > 0.0 && s[1] > 0.0)
        .ok_or_else(|| bad("size"))?;
    let bezel = num(p, "bezel", 0.01)?;
    if bezel < 0.0 || 2.0 * bezel >= size[0].min(size[1]) {
        return Err(bad("bezel"));
    }
    Ok((size, bezel))
}

const DISPLAY_DEPTH: f64 = 0.04;

pub(super) fn display(p: &Value) -> Result<Mesh, Fault> {
    let (size, bezel) = display_size(p)?;
    let (x, y) = (size[0] / 2.0, size[1] / 2.0);
    let rect = [[-x, -y], [x, -y], [x, y], [-x, y]];
    let mut m = prism(&rect, &[], |q, cap| {
        [
            q[0],
            q[1],
            if cap == 0 {
                -DISPLAY_DEPTH / 2.0
            } else {
                DISPLAY_DEPTH / 2.0
            },
        ]
    });
    m.parts
        .insert("body".into(), (0..m.triangles() as u32).collect());
    let from = m.triangles();
    let z = DISPLAY_DEPTH / 2.0 + 1e-4;
    let (sx, sy) = (x - bezel, y - bezel);
    m.polygon(
        &[[-sx, -sy, z], [sx, -sy, z], [sx, sy, z], [-sx, sy, z]],
        &[],
    );
    m.part("screen", from);
    Ok(m)
}
