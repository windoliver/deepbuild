use deep_canvas::ops;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;

use crate::gltf::planted;
use crate::gltf::skinned::{quat_mul, Local, Skeleton};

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
    let named = program
        .motion
        .channels
        .iter()
        .filter_map(|c| bone_of(&c.target.owner, item));
    match named.into_iter().find(|bone| skeleton.bone(bone).is_none()) {
        Some(bone) => Err(format!("ref_unresolved: {bone}")),
        None => Ok(()),
    }
}

pub fn apply(program: &Program, t: i64, item: &str, skeleton: &Skeleton, locals: &mut [Local]) {
    let on: Vec<usize> = (program.motion.channels.iter().enumerate())
        .filter(|(_, c)| bone_of(&c.target.owner, item).is_some())
        .map(|(k, _)| k)
        .collect();
    if on.is_empty() {
        return;
    }
    let mut state = program.state();
    program.evaluate_local(t, Validity::Full, &mut state);
    for k in on {
        let channel = &program.motion.channels[k];
        let Some(n) = bone_of(&channel.target.owner, item).and_then(|b| skeleton.bone(b)) else {
            continue;
        };
        let (Some(Local::Trs(trs)), [at, field], Some(&[x, y, z])) = (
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
        match (field.as_str(), add) {
            ("rot", true) => trs.r = quat_mul(trs.r, euler_quat([x, y, z])),
            ("rot", false) => trs.r = euler_quat([x, y, z]),
            ("pos", true) => trs.t = [trs.t[0] + x, trs.t[1] + y, trs.t[2] + z],
            ("pos", false) => trs.t = [x, y, z],
            ("scale", true) => trs.s = [trs.s[0] * x, trs.s[1] * y, trs.s[2] * z],
            ("scale", false) => trs.s = [x, y, z],
            _ => {}
        }
    }
}
