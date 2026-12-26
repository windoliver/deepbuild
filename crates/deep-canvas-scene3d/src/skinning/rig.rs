use deep_canvas::document::packs::{postfix, ExprStep};
use deep_canvas::ops;
use serde_json::{json, Map, Value};

use super::solve::{
    add, aimed, cross, dot, euler_degrees, from_euler_degrees, inverse, length, limited, linear,
    mixed, origin, point, reached, scaled, sub, swing, unit, Aim, Bounds, Joints, V3,
};
use super::Around;
use crate::gltf::planted;
use crate::gltf::skinned::{mul, quat_mul, Local, Skeleton, M34};

enum Target {
    Item(String),
    Bone(usize),
    Camera,
}

struct Read {
    bone: usize,
    world: bool,
    group: usize,
    k: usize,
}

enum Kind {
    Limit(Bounds),
    Look(Target, Aim),
    Reach([usize; 3], Target, Target),
    Drive(usize, usize, usize, Vec<ExprStep>, Vec<(String, Read)>),
}

struct Solver {
    id: String,
    kind: Kind,
    writes: Vec<usize>,
    reads: Vec<(usize, bool)>,
    keys: Vec<(i64, f64)>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Pass {
    All,
    Limits,
    Rest,
}

type Kept<'a> = Option<&'a std::cell::RefCell<crate::contributed::Memo>>;

fn kept(memo: Kept<'_>, id: &str, now: V3, read: bool) -> V3 {
    let Some(mut memo) = memo.and_then(|m| m.try_borrow_mut().ok()) else {
        return now;
    };
    let memo = &mut memo.kept;
    let was = memo.get(id).copied();
    match (read, was) {
        (false, Some((v, _))) => {
            memo.insert(id.to_string(), (v, true));
            now
        }
        (false, None) => now,
        (true, Some((v, true))) => {
            memo.insert(id.to_string(), (now, false));
            v
        }
        (true, _) => {
            memo.insert(id.to_string(), (now, false));
            now
        }
    }
}

fn bone_in(skeleton: &Skeleton, item: &str, address: &str) -> Option<Result<usize, String>> {
    let (owner, bone) = address.split_once('#')?;
    Some(match owner == item {
        true => skeleton.bone(bone).ok_or(format!("ref_unresolved: {bone}")),
        false => Err(format!("ref_unresolved: {bone}")),
    })
}

fn target_of(
    skeleton: &Skeleton,
    item: &str,
    v: Option<&Value>,
    at: &str,
) -> Result<Target, String> {
    let text = v
        .and_then(Value::as_str)
        .ok_or(format!("out_of_range: {at}"))?;
    match bone_in(skeleton, item, text) {
        Some(bone) => Ok(Target::Bone(bone?)),
        None if text == "camera" => Ok(Target::Camera),
        None => Ok(Target::Item(text.to_string())),
    }
}

fn range(v: Option<&Value>) -> Option<(f64, f64)> {
    let pair = v?.as_array()?;
    Some((pair.first()?.as_f64()?, pair.get(1)?.as_f64()?))
}

fn vector(v: Option<&Value>, default: V3) -> V3 {
    let list = v.and_then(Value::as_array);
    let at = |k: usize| list.and_then(|l| l.get(k)?.as_f64());
    match (at(0), at(1), at(2)) {
        (Some(x), Some(y), Some(z)) => [x, y, z],
        _ => default,
    }
}

fn keys_of(
    doc: &Map<String, Value>,
    v: Option<&Value>,
    at: &str,
) -> Result<Vec<(i64, f64)>, String> {
    let Some(v) = v else {
        return Ok(vec![(0, 1.0)]);
    };
    if let Some(n) = v.as_f64() {
        return Ok(vec![(0, n)]);
    }
    let bad = || format!("out_of_range: {at}");
    let keys = v.get("keys").and_then(Value::as_object).ok_or_else(bad)?;
    let rate = doc
        .get("transport")
        .and_then(deep_canvas::document::frame_rate_of);
    let ctx = deep_canvas::grammar::TimeContext {
        frame_rate: rate.unwrap_or((60, 1)),
        ..Default::default()
    };
    let mut out = Vec::new();
    for key in keys.values() {
        let text = key.get("t").and_then(Value::as_str).ok_or_else(bad)?;
        let time = deep_canvas::grammar::Time::parse(text).map_err(|_| bad())?;
        let t = time.resolve(&ctx).map_err(|_| bad())?;
        out.push((t, key.get("value").and_then(Value::as_f64).ok_or_else(bad)?));
    }
    out.sort_by_key(|k| k.0);
    Ok(out)
}

fn influence(keys: &[(i64, f64)], p: i64) -> f64 {
    let after = keys.iter().position(|k| k.0 > p);
    match after {
        Some(0) => keys[0].1,
        None => keys.last().map_or(1.0, |k| k.1),
        Some(i) => {
            let ((t0, v0), (t1, v1)) = (keys[i - 1], keys[i]);
            v0 + (v1 - v0) * (p - t0) as f64 / (t1 - t0) as f64
        }
    }
}

fn read_of(skeleton: &Skeleton, item: &str, path: &str) -> Option<Result<Read, String>> {
    let rest = path.strip_prefix("items/")?;
    let (address, field) = rest.split_once('/')?;
    let bone = match bone_in(skeleton, item, address)? {
        Ok(b) => b,
        Err(e) => return Some(Err(e)),
    };
    let parts: Vec<&str> = field.split('/').collect();
    let group = |g: &str| ["pos", "rot", "scale"].iter().position(|x| *x == g);
    let read = match parts.as_slice() {
        [space @ ("world" | "at"), g, k] => group(g)
            .zip(k.parse::<usize>().ok().filter(|k| *k < 3))
            .map(|(group, k)| Read {
                bone,
                world: *space == "world",
                group,
                k,
            }),
        _ => None,
    };
    Some(read.ok_or(format!("out_of_range: {path}")))
}

fn solvers(
    around: &Around<'_, '_>,
    item: &str,
    skeleton: &Skeleton,
) -> Result<Vec<Solver>, String> {
    let doc = around.doc;
    let mut out = Vec::new();
    let prefix = format!("{item}#");
    let section = |name: &str| {
        doc.get(name)
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
    };
    for (id, c) in section("constraints") {
        let Some(owner) = c
            .get("owner")
            .and_then(Value::as_str)
            .filter(|o| o.starts_with(&prefix))
        else {
            continue;
        };
        let at = format!("constraints/{id}");
        let bone = bone_in(skeleton, item, owner).expect("prefixed")?;
        let target = |name: &str| target_of(skeleton, item, c.get(name), &format!("{at}/{name}"));
        let kind = match c.get("kind").and_then(Value::as_str) {
            Some("limit") => {
                let rot = c
                    .get("rot")
                    .and_then(Value::as_array)
                    .filter(|r| r.len() == 3);
                let rot = rot.ok_or(format!("out_of_range: {at}/rot"))?;
                Kind::Limit([0, 1, 2].map(|k| range(rot.get(k))))
            }
            Some("look_at") => {
                let limits = c.get("limits");
                Kind::Look(
                    target("target")?,
                    Aim {
                        axis: vector(c.get("axis"), [0.0, 0.0, 1.0]),
                        up: vector(c.get("up"), [0.0, 1.0, 0.0]),
                        yaw: range(limits.and_then(|l| l.get("yaw"))),
                        pitch: range(limits.and_then(|l| l.get("pitch"))),
                    },
                )
            }
            Some("reach2") => {
                let chain = c
                    .get("chain")
                    .and_then(Value::as_array)
                    .filter(|l| l.len() == 3);
                let chain = chain.ok_or(format!("out_of_range: {at}/chain"))?;
                let mut bones = [0; 3];
                for (k, b) in chain.iter().enumerate() {
                    let text = b.as_str().unwrap_or_default();
                    bones[k] = bone_in(skeleton, item, text)
                        .ok_or(format!("out_of_range: {at}/chain"))??;
                }
                Kind::Reach(bones, target("target")?, target("pole")?)
            }
            _ => return Err(format!("out_of_range: {at}/kind")),
        };
        let mut reads = Vec::new();
        let mut writes = vec![bone];
        if let Kind::Reach(chain, t, pole) = &kind {
            writes = vec![chain[0], chain[1]];
            for p in [t, pole] {
                if let Target::Bone(b) = p {
                    reads.push((*b, true));
                }
            }
        }
        if let Kind::Look(Target::Bone(b), _) = &kind {
            reads.push((*b, true));
        }
        let keys = keys_of(doc, c.get("influence"), &format!("{at}/influence"))?;
        out.push(Solver {
            id: id.clone(),
            kind,
            writes,
            reads,
            keys,
        });
    }
    for (id, d) in section("drivers") {
        let vars = d.get("vars").and_then(Value::as_object);
        let reads_bones = vars
            .into_iter()
            .flatten()
            .any(|(_, v)| v.as_str().is_some_and(|v| v.contains('#')));
        if !reads_bones {
            continue;
        }
        let at = format!("drivers/{id}");
        let target = d.get("target").and_then(Value::as_str).unwrap_or_default();
        let Some(write) = read_of(skeleton, item, target).filter(|_| target.contains(&prefix))
        else {
            let owned = vars
                .into_iter()
                .flatten()
                .any(|(_, v)| v.as_str().is_some_and(|v| v.contains(&prefix)));
            match owned {
                true => return Err(format!("out_of_range: {at}/target")),
                false => continue,
            }
        };
        let write = write?;
        let mut read = Vec::new();
        for (name, v) in vars.into_iter().flatten() {
            let path = v.as_str().unwrap_or_default();
            let r = read_of(skeleton, item, path)
                .ok_or(format!("out_of_range: {at}/vars/{name}"))??;
            read.push((name.clone(), r));
        }
        let text = d.get("expr").and_then(Value::as_str).unwrap_or_default();
        let ops = postfix(text).map_err(|_| format!("out_of_range: {at}/expr"))?;
        let reads = read.iter().map(|(_, r)| (r.bone, r.world)).collect();
        out.push(Solver {
            id: id.clone(),
            writes: vec![write.bone],
            reads,
            kind: Kind::Drive(write.bone, write.group, write.k, ops, read),
            keys: vec![(0, 1.0)],
        });
    }
    Ok(out)
}

fn above(skeleton: &Skeleton, upper: usize, mut n: usize) -> bool {
    while let Some(p) = skeleton.parent[n] {
        if p == upper {
            return true;
        }
        n = p;
    }
    false
}

fn after(skeleton: &Skeleton, first: &Solver, then: &Solver, same: bool) -> bool {
    let feeds = |w: usize| {
        then.reads
            .iter()
            .any(|(r, world)| *r == w || (*world && above(skeleton, w, *r)))
            || (!same && then.writes.iter().any(|v| above(skeleton, w, *v)))
    };
    first.writes.iter().any(|w| feeds(*w))
}

fn scheduled(skeleton: &Skeleton, list: Vec<Solver>) -> Result<Vec<Solver>, String> {
    let names = |s: &Solver| {
        let mut bones: Vec<usize> = s.writes.clone();
        if let Kind::Reach(chain, ..) = &s.kind {
            bones = chain.to_vec();
        }
        bones
            .iter()
            .map(|b| skeleton.bones[*b].id.clone())
            .collect::<Vec<_>>()
            .join(", ")
    };
    for s in &list {
        let below = |r: usize| s.writes.iter().any(|w| above(skeleton, *w, r));
        let own = (s.reads.iter()).any(|(r, world)| s.writes.contains(r) || (*world && below(*r)));
        let item_wide =
            planted("bones_scheduled_per_item") && s.reads.iter().any(|(_, world)| *world);
        if own || item_wide {
            return Err(format!("cycle: {}", names(s)));
        }
    }
    let mut left: Vec<Option<Solver>> = list.into_iter().map(Some).collect();
    let mut out = Vec::new();
    while left.iter().any(Option::is_some) {
        let ready = (0..left.len()).find(|&i| {
            let Some(s) = &left[i] else {
                return false;
            };
            !left
                .iter()
                .enumerate()
                .any(|(j, o)| j != i && o.as_ref().is_some_and(|o| after(skeleton, o, s, false)))
        });
        let Some(i) = ready else {
            let stuck: Vec<String> = left.iter().flatten().map(names).collect();
            return Err(format!("cycle: {}", stuck.join(", ")));
        };
        out.push(left[i].take().expect("found"));
    }
    Ok(out)
}

fn world_of(model: &M34, worlds: &[M34], n: usize) -> M34 {
    mul(model, &worlds[n])
}

fn euler_of(m: &M34) -> V3 {
    let col = |c: usize| unit([m[0][c], m[1][c], m[2][c]]).unwrap_or([0.0; 3]);
    let (x, y, z) = (col(0), col(1), col(2));
    [
        ops::deg(ops::atan2(y[2], z[2])),
        ops::deg(ops::asin((-x[2]).clamp(-1.0, 1.0))),
        ops::deg(ops::atan2(x[1], x[0])),
    ]
}

fn value_of(read: &Read, locals: &[Local], worlds: &[M34], model: &M34) -> f64 {
    let m = world_of(model, worlds, read.bone);
    let column = |c: usize| length([m[0][c], m[1][c], m[2][c]]);
    match (read.world, read.group, &locals[read.bone]) {
        (true, 0, _) => origin(&m)[read.k],
        (true, 1, _) => euler_of(&m)[read.k],
        (true, _, _) => column(read.k),
        (false, 0, Local::Trs(l)) => l.t[read.k],
        (false, 1, Local::Trs(l)) => euler_degrees(l.r)[read.k],
        (false, _, Local::Trs(l)) => l.s[read.k],
        (false, _, Local::Matrix(_)) => f64::NAN,
    }
}

fn evaluated(ops_list: &[ExprStep], vars: &[(String, f64)]) -> f64 {
    let mut stack: Vec<f64> = Vec::new();
    for step in ops_list {
        match step {
            ExprStep::Num(n) => stack.push(*n),
            ExprStep::Name(n) => {
                stack.push(vars.iter().find(|(v, _)| v == n).map_or(f64::NAN, |v| v.1))
            }
            ExprStep::Neg => {
                let v = stack.pop().unwrap_or(f64::NAN);
                stack.push(-v);
            }
            ExprStep::Bin(op) => {
                let (b, a) = (
                    stack.pop().unwrap_or(f64::NAN),
                    stack.pop().unwrap_or(f64::NAN),
                );
                stack.push(match op {
                    '+' => a + b,
                    '-' => a - b,
                    '*' => a * b,
                    '/' => a / b,
                    _ => a % b,
                });
            }
            ExprStep::Call(name, n) => {
                let args: Vec<f64> = (0..*n).map(|_| stack.pop().unwrap_or(f64::NAN)).collect();
                let one = args.first().copied().unwrap_or(f64::NAN);
                stack.push(match name.as_str() {
                    "min" => args.iter().copied().fold(f64::INFINITY, f64::min),
                    "max" => args.iter().copied().fold(f64::NEG_INFINITY, f64::max),
                    "floor" => one.floor(),
                    "ceil" => one.ceil(),
                    "round" => one.round(),
                    "abs" => one.abs(),
                    _ => f64::NAN,
                });
            }
        }
    }
    stack.pop().unwrap_or(f64::NAN)
}

fn camera_eye(around: &Around<'_, '_>) -> Option<V3> {
    let items = around.doc.get("items").and_then(Value::as_object);
    let id = match planted("look_at_camera_reads_document_camera") {
        true => items
            .into_iter()
            .flatten()
            .find(|(_, v)| v.get("kind").and_then(Value::as_str) == Some("camera@1"))
            .map(|(k, _)| k.as_str()),
        false => around.doc.get("camera").and_then(Value::as_str),
    }?;
    let (world, item) = (around.items)(id)?;
    Some(point(
        &world,
        vector(item.pointer("/params/position"), [0.0; 3]),
    ))
}

fn place(
    around: &Around<'_, '_>,
    target: &Target,
    worlds: &[M34],
    model: &M34,
) -> Result<V3, String> {
    match target {
        Target::Bone(b) => Ok(origin(&world_of(model, worlds, *b))),
        Target::Camera => camera_eye(around).ok_or("ref_unresolved: camera".to_string()),
        Target::Item(id) => (around.items)(id)
            .map(|(m, _)| origin(&m))
            .ok_or(format!("ref_unresolved: {id}")),
    }
}

fn parent_world(skeleton: &Skeleton, model: &M34, worlds: &[M34], n: usize) -> M34 {
    skeleton.parent[n].map_or(*model, |p| world_of(model, worlds, p))
}

fn turned(locals: &mut [Local], n: usize, turn: super::solve::Q, w: f64) {
    if let Local::Trs(l) = &mut locals[n] {
        l.r = mixed(l.r, quat_mul(turn, l.r), w);
    }
}

fn fabrik(joints: &Joints, target: V3) -> (V3, V3) {
    let l1 = length(sub(joints.middle, joints.root));
    let l2 = length(sub(joints.end, joints.middle));
    let (mut b, mut c) = (joints.middle, joints.end);
    for _ in 0..10 {
        if length(sub(c, target)) < 1e-3 {
            break;
        }
        c = target;
        b = add(c, scaled(unit(sub(b, c)).unwrap_or([1.0, 0.0, 0.0]), l2));
        b = add(
            joints.root,
            scaled(unit(sub(b, joints.root)).unwrap_or([1.0, 0.0, 0.0]), l1),
        );
        c = add(b, scaled(unit(sub(c, b)).unwrap_or([1.0, 0.0, 0.0]), l2));
    }
    (b, c)
}

fn bend_kept(memo: Kept<'_>, id: &str, joints: &Joints, middle: V3, end: V3) -> V3 {
    let dir = unit(sub(end, joints.root)).unwrap_or([1.0, 0.0, 0.0]);
    let foot = add(joints.root, scaled(dir, dot(sub(middle, joints.root), dir)));
    let side = sub(middle, foot);
    let Some(mut memo) = memo.and_then(|m| m.try_borrow_mut().ok()) else {
        return middle;
    };
    let memo = &mut memo.kept;
    let key = format!("{id}#bend");
    match memo.get(&key).copied() {
        Some((was, _)) if dot(was, side) < 0.0 => sub(foot, side),
        _ => {
            memo.insert(key, (side, false));
            middle
        }
    }
}

pub fn rigged(
    around: &Around<'_, '_>,
    (item, skeleton): (&str, &Skeleton),
    (model, p, t): (&M34, i64, i64),
    locals: &mut [Local],
    (pass, notices): (Pass, &mut Vec<Value>),
) -> Result<(), String> {
    let list = scheduled(skeleton, solvers(around, item, skeleton)?)?;
    let rest = skeleton.worlds_of(&skeleton.rest);
    for s in &list {
        let limit = matches!(s.kind, Kind::Limit(_));
        if (pass == Pass::Limits && !limit) || (pass == Pass::Rest && limit) {
            continue;
        }
        let w = influence(&s.keys, p);
        let drops = planted("influence_zero_drops_reads");
        if w <= 0.0 && !drops {
            continue;
        }
        let worlds = skeleton.worlds_of(locals);
        match &s.kind {
            Kind::Limit(bounds) => {
                if let Local::Trs(l) = &mut locals[s.writes[0]] {
                    l.r = mixed(l.r, limited(l.r, bounds), w);
                }
            }
            Kind::Look(target, aim) => {
                let n = s.writes[0];
                let now = place(around, target, &worlds, model)?;
                let goal = match drops {
                    true => kept(around.memo, &s.id, now, w > 0.0),
                    false => now,
                };
                if w <= 0.0 {
                    continue;
                }
                let here = origin(&world_of(model, &worlds, n));
                let back = inverse(&parent_world(skeleton, model, &worlds, n))
                    .ok_or(format!("out_of_range: constraints/{}", s.id))?;
                if let Local::Trs(l) = &mut locals[n] {
                    l.r = mixed(l.r, aimed(l.r, linear(&back, sub(goal, here)), aim), w);
                }
            }
            Kind::Reach([a, b, c], target, pole) => {
                if w <= 0.0 {
                    continue;
                }
                let at = |n: usize| origin(&world_of(model, &worlds, n));
                let joints = Joints {
                    root: at(*a),
                    middle: at(*b),
                    end: at(*c),
                };
                let (goal, hint) = (
                    place(around, target, &worlds, model)?,
                    place(around, pole, &worlds, model)?,
                );
                let bend = cross(
                    sub(origin(&rest[*b]), origin(&rest[*a])),
                    sub(origin(&rest[*c]), origin(&rest[*b])),
                );
                let local_axis = linear(&inverse(&rest[*a]).unwrap_or(rest[*a]), bend);
                let fallback = unit(linear(&world_of(model, &worlds, *a), local_axis))
                    .unwrap_or([0.0, 0.0, 1.0]);
                let placed = reached(&joints, goal, hint, fallback);
                let (mut middle, mut end) = (placed.middle, placed.end);
                if planted("reach2_iterates_to_tolerance") {
                    (middle, end) = fabrik(&joints, goal);
                }
                if planted("reach2_keeps_previous_bend_side") {
                    middle = bend_kept(around.memo, &s.id, &joints, middle, end);
                }
                let chain = [a, b, c]
                    .map(|n| format!("{item}#{}", skeleton.bones[*n].id))
                    .join(", ");
                for (on, code, what) in [
                    (
                        placed.degenerate,
                        "reach2_degenerate",
                        "the pole lies within 1° of the line from the root to the target",
                    ),
                    (
                        placed.short,
                        "reach_short",
                        "the target lies past the chain's reach",
                    ),
                ] {
                    if on {
                        notices.push(json!({"code": code, "text": format!("reach2 {} on {chain}: {what} at t = {t} flicks", s.id)}));
                    }
                }
                let back = inverse(&parent_world(skeleton, model, &worlds, *a)).unwrap_or(*model);
                turned(
                    locals,
                    *a,
                    swing(
                        linear(&back, sub(joints.middle, joints.root)),
                        linear(&back, sub(middle, joints.root)),
                    ),
                    w,
                );
                let worlds = skeleton.worlds_of(locals);
                let (elbow, hand) = (
                    origin(&world_of(model, &worlds, *b)),
                    origin(&world_of(model, &worlds, *c)),
                );
                let back = inverse(&parent_world(skeleton, model, &worlds, *b)).unwrap_or(*model);
                turned(
                    locals,
                    *b,
                    swing(
                        linear(&back, sub(hand, elbow)),
                        linear(&back, sub(end, elbow)),
                    ),
                    w,
                );
            }
            Kind::Drive(bone, group, k, ops_list, reads) => {
                let vars: Vec<(String, f64)> = reads
                    .iter()
                    .map(|(n, r)| (n.clone(), value_of(r, locals, &worlds, model)))
                    .collect();
                let v = evaluated(ops_list, &vars);
                if let Local::Trs(l) = &mut locals[*bone] {
                    match group {
                        0 => l.t[*k] = v,
                        1 => {
                            let mut e = euler_degrees(l.r);
                            e[*k] = v;
                            l.r = from_euler_degrees(e);
                        }
                        _ => l.s[*k] = v,
                    }
                }
            }
        }
    }
    Ok(())
}
