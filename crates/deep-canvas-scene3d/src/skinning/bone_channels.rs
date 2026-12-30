use deep_canvas::ops;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;

use crate::gltf::planted;
use crate::gltf::skinned::{quat_mul, Local, Skeleton};

use super::solve::euler_degrees;

fn turn(axis: usize, degrees: f64) -> [f64; 4] {
    let half = ops::rad(degrees) / 2.0;
    let mut q = [0.0, 0.0, 0.0, ops::cos(half)];
    q[axis] = ops::sin(half);
    q
}

pub fn euler_quat(deg: [f64; 3]) -> [f64; 4] {
    quat_mul(quat_mul(turn(2, deg[2]), turn(1, deg[1])), turn(0, deg[0]))
}

fn adds(add: bool) -> bool {
    match add {
        true => !planted("bone_channel_add_replaces"),
        false => planted("bone_channel_replace_adds"),
    }
}

fn bone_of<'a>(owner: &'a str, item: &str) -> Option<&'a str> {
    owner.strip_prefix(item)?.strip_prefix('#')
}

pub fn resolved(program: &Program, item: &str, skeleton: &Skeleton) -> Result<(), String> {
    let channels = program.motion.channels.iter().map(|c| &c.target.owner);
    let numbers = program.fields.iter().filter_map(|f| match &f.path[..] {
        [owner, at, rot, _] if f.item.is_none() && at == "at" && rot == "rot" => Some(owner),
        _ => None,
    });
    let mut named = channels.chain(numbers).filter_map(|o| bone_of(o, item));
    match named.find(|bone| skeleton.bone(bone).is_none()) {
        Some(bone) => Err(format!("ref_unresolved: {bone}")),
        None => Ok(()),
    }
}

fn written(program: &Program, item: &str, skeleton: &Skeleton) -> Vec<(usize, usize, usize)> {
    let rigged: Vec<Vec<&String>> = (program.motion.drivers.iter())
        .filter(|d| d.vars.iter().any(|(_, v)| v.owner.contains('#')))
        .map(|d| {
            std::iter::once(&d.target.owner)
                .chain(&d.target.field)
                .collect()
        })
        .collect();
    let numbers = program.fields.iter().filter(|f| f.item.is_none());
    let numbers = numbers.filter(|f| !rigged.iter().any(|r| r.iter().copied().eq(&f.path)));
    let numbers = numbers.filter_map(|f| match f.path.as_slice() {
        [owner, at, rot, k] if at == "at" && rot == "rot" => {
            let n = skeleton.bone(bone_of(owner, item)?)?;
            Some((n, k.parse::<usize>().ok().filter(|k| *k < 4)?, f.slot))
        }
        _ => None,
    });
    numbers.collect()
}

fn turned(q: [f64; 4], current: [f64; 4]) -> [f64; 4] {
    let len = ops::sqrt(q.iter().map(|x| x * x).sum::<f64>());
    match len > 0.0 && len.is_finite() {
        true => q.map(|x| x / len),
        false => current,
    }
}

pub fn apply(program: &Program, t: i64, item: &str, skeleton: &Skeleton, locals: &mut [Local]) {
    let on: Vec<usize> = (program.motion.channels.iter().enumerate())
        .filter(|(_, c)| bone_of(&c.target.owner, item).is_some())
        .map(|(k, _)| k)
        .collect();
    let numbers = written(program, item, skeleton);
    if on.is_empty() && numbers.is_empty() {
        return;
    }
    let mut state = program.state();
    program.evaluate_local(t, Validity::Full, &mut state);
    for k in on {
        let channel = &program.motion.channels[k];
        let Some(n) = bone_of(&channel.target.owner, item).and_then(|b| skeleton.bone(b)) else {
            continue;
        };
        let (Some(Local::Trs(trs)), [at, field], Some(values)) = (
            locals.get_mut(n),
            channel.target.field.as_slice(),
            program.channel_values(&state, k),
        ) else {
            continue;
        };
        if at != "at" {
            continue;
        }
        let add = adds(channel.add);
        match (field.as_str(), add, values) {
            ("rot", true, &[x, y, z, w]) => {
                trs.r = quat_mul(trs.r, turned([x, y, z, w], [0.0, 0.0, 0.0, 1.0]))
            }
            ("rot", false, &[x, y, z, w]) => trs.r = turned([x, y, z, w], trs.r),
            ("rot", true, &[x, y, z]) => trs.r = quat_mul(trs.r, euler_quat([x, y, z])),
            ("rot", false, &[x, y, z]) => trs.r = euler_quat([x, y, z]),
            ("pos", true, &[x, y, z]) => trs.t = [trs.t[0] + x, trs.t[1] + y, trs.t[2] + z],
            ("pos", false, &[x, y, z]) => trs.t = [x, y, z],
            ("scale", true, &[x, y, z]) => trs.s = [trs.s[0] * x, trs.s[1] * y, trs.s[2] * z],
            ("scale", false, &[x, y, z]) => trs.s = [x, y, z],
            _ => {}
        }
    }
    let mut driven: Vec<(usize, [Option<f64>; 4])> = Vec::new();
    for (n, k, slot) in numbers {
        let Some(&v) = state.slots.get(slot) else {
            continue;
        };
        match driven.iter_mut().find(|(m, _)| *m == n) {
            Some((_, q)) => q[k] = Some(v),
            None => driven.push((n, std::array::from_fn(|j| (j == k).then_some(v)))),
        }
    }
    for (n, q) in driven {
        let Some(Local::Trs(trs)) = locals.get_mut(n) else {
            continue;
        };
        trs.r = match q[3] {
            Some(_) => turned(std::array::from_fn(|k| q[k].unwrap_or(trs.r[k])), trs.r),
            None => {
                let e = euler_degrees(trs.r);
                euler_quat(std::array::from_fn(|k| q[k].unwrap_or(e[k])))
            }
        };
    }
}
