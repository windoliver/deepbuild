use super::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Point {
    pub position: [f64; 3],
    pub normal: [f64; 3],
    pub uv0: [f64; 2],
    pub tangent: [f64; 4],
}

pub fn material_points(
    c: &Checked,
    env: &Env<'_>,
    points: &[Point],
    clamps: bool,
) -> Result<Vec<BTreeMap<String, Vec<f64>>>, String> {
    if let Some(id) = c
        .order
        .iter()
        .find(|id| matches!(c.op.steps[*id].op.as_str(), "ddx@1" | "ddy@1" | "fwidth@1"))
    {
        return Err(format!(
            "step {id} takes a derivative, which a texel's own evaluation has no neighbours for"
        ));
    }
    let mut prog = Prog::new(c, env, [1, 1], BTreeMap::new())?;
    prog.clamps = clamps;
    let outputs: Vec<(String, Src)> =
        c.op.outputs
            .iter()
            .map(|(name, a)| (name.clone(), prog_src(&mut prog, a)))
            .collect();
    let steps = std::mem::take(&mut prog.steps);
    let mut regs = prog.base.clone();
    let mut out = Vec::with_capacity(points.len());
    for p in points {
        regs.copy_from_slice(&prog.base);
        prog.normal_at = Some(p.normal);
        prog.at = Some(*p);
        prog.discarded = false;
        prog.run(&steps, &mut regs, [0.5, 0.5], 0)?;
        out.push(
            outputs
                .iter()
                .map(|(name, s)| {
                    let v = prog.get(&regs, *s);
                    let n = v.l().n;
                    (name.clone(), as_l(v, Sc::F32, n).v[..n].to_vec())
                })
                .collect(),
        );
    }
    Ok(out)
}
