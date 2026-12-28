use std::collections::BTreeMap;

use super::{as_l, prog_src, Env, Prog, L, V};
use crate::check::Checked;
use crate::graph::{From, Sc};

pub fn filters(
    c: &Checked,
    env: &Env<'_>,
    samples: &[([f64; 3], [f64; 2])],
) -> Result<Vec<[f64; 3]>, String> {
    let mut prog = Prog::new(c, env, [1, 1], BTreeMap::new())?;
    let filter =
        c.op.outputs
            .get("filter")
            .ok_or("a light function writes filter")?;
    let out = prog_src(&mut prog, filter);
    let steps = std::mem::take(&mut prog.steps);
    let port = |name: &str| {
        let handed = c.op.inputs.get(name).filter(|i| i.from == From::Port);
        handed.and_then(|_| prog.slots.get(name).copied())
    };
    let (dir, uv) = (port("dir"), port("uv"));
    let mut regs = prog.base.clone();
    let mut res = Vec::with_capacity(samples.len());
    for (d, u) in samples {
        regs.copy_from_slice(&prog.base);
        if let Some(i) = dir {
            regs[i] = V::N(Sc::F32, L::of(d));
        }
        if let Some(i) = uv {
            regs[i] = V::N(Sc::F32, L::of(u));
        }
        prog.discarded = false;
        prog.run(&steps, &mut regs, [0.5, 0.5], 0)?;
        let v = as_l(prog.get(&regs, out), Sc::F32, 3).v;
        res.push(match prog.discarded {
            true => [0.0; 3],
            false => [v[0], v[1], v[2]],
        });
    }
    Ok(res)
}
