use deep_canvas::columns::baked::Steps;
use deep_canvas::document::Issue;
use deep_canvas::ops;
use deep_canvas::registry::lists::SealedEntry;
use serde_json::{json, Map, Value};

use crate::gltf::planted;
use crate::gltf::skinned::{quat_mul, Local, Skeleton};

pub const FIELDS: [(&str, &str); 3] = [
    ("pose", "quat"),
    ("pose_positions", "vec3"),
    ("pose_scales", "vec3"),
];

const QUAT_SLACK: f64 = 0.001;

#[derive(Clone, Debug, PartialEq)]
pub struct Pose {
    pub field: &'static str,
    pub ty: &'static str,
    pub array: String,
    pub bones: Vec<String>,
    pub all: bool,
    pub from: usize,
    pub add: bool,
}

impl Pose {
    fn width(&self) -> usize {
        match self.ty {
            "quat" => 4,
            _ => 3,
        }
    }
}

pub fn read(params: &Value) -> Vec<Result<Pose, String>> {
    let mut out = Vec::new();
    for (field, ty) in FIELDS {
        let Some(p) = params.get(field).filter(|p| !p.is_null()) else {
            continue;
        };
        out.push(one(field, ty, p));
    }
    out
}

fn one(field: &'static str, ty: &'static str, p: &Value) -> Result<Pose, String> {
    let bad = |k: &str| Err(format!("params/{field}/{k}"));
    let Some(array) = p.get("array").and_then(Value::as_str) else {
        return bad("array");
    };
    let (bones, all) = match p.get("bones") {
        Some(Value::String(s)) if s == "all" => (Vec::new(), true),
        Some(Value::Array(l)) if !l.is_empty() => {
            let names: Option<Vec<String>> =
                l.iter().map(|b| b.as_str().map(str::to_string)).collect();
            match names {
                Some(n) => (n, false),
                None => return bad("bones"),
            }
        }
        _ => return bad("bones"),
    };
    let from = match p.get("from") {
        None | Some(Value::Null) => 0,
        Some(v) => match v.as_u64().filter(|f| *f <= u64::from(u32::MAX)) {
            Some(f) => f as usize,
            None => return bad("from"),
        },
    };
    let add = match p.get("blend") {
        None | Some(Value::Null) => false,
        Some(b) => match b.as_str() {
            Some("replace") => false,
            Some("add") => true,
            _ => return bad("blend"),
        },
    };
    Ok(Pose {
        field,
        ty,
        array: array.to_string(),
        bones,
        all,
        from,
        add,
    })
}

pub fn nodes(pose: &Pose, skeleton: &Skeleton) -> Result<Vec<(String, usize)>, String> {
    if pose.all {
        return Ok((skeleton.bones.iter().enumerate())
            .filter(|(_, b)| b.joint)
            .map(|(n, b)| (b.id.clone(), n))
            .collect());
    }
    let joints = skeleton.skins.first().map_or(&[][..], |s| &s.joints[..]);
    let mut out = Vec::with_capacity(pose.bones.len());
    for (k, id) in pose.bones.iter().enumerate() {
        let n = skeleton
            .bone(id)
            .ok_or_else(|| format!("ref_unresolved: {id}"))?;
        let n = match planted("pose_in_joint_order") {
            true => joints.get(k).copied().unwrap_or(n),
            false => n,
        };
        out.push((skeleton.bones[n].id.clone(), n));
    }
    Ok(out)
}

pub fn hiding(ty: &str, e: &[f64]) -> Option<f64> {
    if let Some(v) = e.iter().copied().find(|v| !v.is_finite()) {
        return Some(v);
    }
    if ty != "quat" {
        return None;
    }
    let len = ops::sqrt(e.iter().map(|x| x * x).sum::<f64>());
    let off = match planted("pose_normalizes_long_quat") {
        true => len == 0.0,
        false => (len - 1.0).abs() > QUAT_SLACK,
    };
    off.then_some(len)
}

pub struct Read<'a> {
    pub array: &'a dyn Steps,
    pub drawing: bool,
}

pub struct Element {
    pub value: Vec<f64>,
    pub hides: Option<f64>,
    pub begins: bool,
}

fn last_at_or_before(array: &dyn Steps, k: i64) -> Option<usize> {
    let (mut lo, mut hi) = (0, array.steps());
    while lo < hi {
        let mid = (lo + hi) / 2;
        match array.step(mid).is_some_and(|s| s <= k) {
            true => lo = mid + 1,
            false => hi = mid,
        }
    }
    lo.checked_sub(1)
}

fn stored(array: &dyn Steps, k: i64, (from, n, w): (usize, usize, usize)) -> (Vec<f64>, Vec<i64>) {
    let mut values = vec![0.0; n * w];
    let mut by = vec![i64::MIN; n];
    let mut left = n;
    let Some(mut i) = last_at_or_before(array, k) else {
        return (values, by);
    };
    loop {
        let step = array.step(i).unwrap_or(0);
        let mut overlaps = false;
        array.ranges(i, false, &mut |a, b| {
            overlaps |= a < from + n && b > from;
        });
        if overlaps {
            array.elements(i, &mut |row, write| {
                let Some(r) = row
                    .checked_sub(from)
                    .filter(|r| *r < n && by[*r] == i64::MIN)
                else {
                    return;
                };
                let mut e = [0.0; 4];
                write(&mut e[..w]);
                values[r * w..(r + 1) * w].copy_from_slice(&e[..w]);
                by[r] = step;
                left -= 1;
            });
        }
        if left == 0 || i == 0 {
            break;
        }
        i -= 1;
    }
    (values, by)
}

fn cut_at(array: &dyn Steps, k: i64, (from, n): (usize, usize)) -> Vec<bool> {
    let mut cut = vec![false; n];
    let Some(i) = last_at_or_before(array, k).filter(|i| array.step(*i) == Some(k)) else {
        return cut;
    };
    array.ranges(i, true, &mut |a, b| {
        for row in a.max(from)..b.min(from + n) {
            cut[row - from] = true;
        }
    });
    cut
}

pub fn nlerp(from: &[f64], to: &[f64], a: f64, out: &mut [f64]) {
    let flip = from.iter().zip(to).map(|(x, y)| x * y).sum::<f64>() < 0.0;
    for ((o, x), y) in out.iter_mut().zip(from).zip(to) {
        let y = if flip { -y } else { *y };
        *o = x + a * (y - x);
    }
    let len = ops::sqrt(out.iter().map(|x| x * x).sum::<f64>());
    if len > 0.0 {
        out.iter_mut().for_each(|x| *x /= len);
    }
}

fn lerp(from: &[f64], to: &[f64], a: f64, out: &mut [f64]) {
    for ((o, x), y) in out.iter_mut().zip(from).zip(to) {
        *o = x + a * (y - x);
    }
}

pub fn elements(r: &Read<'_>, ty: &str, t: i64, (from, n): (usize, usize)) -> Option<Vec<Element>> {
    let (_, count, every, linear) = r.array.shape()?;
    if from.checked_add(n).is_none_or(|end| end > count) {
        return None;
    }
    let w = if ty == "quat" { 4 } else { 3 };
    let every = every.max(1);
    let k = t.div_euclid(every);
    let (at_k, by) = stored(r.array, k, (from, n, w));
    let hidden: Vec<Option<f64>> = (0..n)
        .map(|row| hiding(ty, &at_k[row * w..(row + 1) * w]))
        .collect();
    let blending = r.drawing && linear && k > 0;
    let before = match blending || hidden.iter().any(Option::is_some) {
        true => stored(r.array, k - 1, (from, n, w)).0,
        false => Vec::new(),
    };
    let ahead = planted("blend_toward_next_step");
    let next = match ahead && r.drawing && linear {
        true => Some(stored(r.array, k + 1, (from, n, w)).0),
        false => None,
    };
    let cut = match blending {
        true => cut_at(r.array, k, (from, n)),
        false => vec![false; n],
    };
    let a = (t - k * every) as f64 / every as f64;
    let mut out = Vec::with_capacity(n);
    for (row, hides) in hidden.into_iter().enumerate() {
        let e = row * w..(row + 1) * w;
        let was = before.get(e.clone()).and_then(|b| hiding(ty, b));
        let begins = hides.is_some() && (by[row] == k || k == 0) && (k == 0 || was.is_none());
        let mut value = at_k[e.clone()].to_vec();
        let blends = blending && by[row] == k && !cut[row] && was.is_none();
        match (&next, blends) {
            (Some(next), _) if hides.is_none() && hiding(ty, &next[e.clone()]).is_none() => {
                blend(ty, &at_k[e.clone()], &next[e.clone()], a, &mut value);
            }
            (None, true) if hides.is_none() => {
                blend(ty, &before[e.clone()], &at_k[e], a, &mut value)
            }
            _ => {}
        }
        out.push(Element {
            value,
            hides,
            begins,
        });
    }
    Some(out)
}

fn blend(ty: &str, from: &[f64], to: &[f64], a: f64, out: &mut [f64]) {
    match ty {
        "quat" => nlerp(from, to, a, out),
        _ => lerp(from, to, a, out),
    }
}

fn unit(q: &[f64]) -> [f64; 4] {
    let len = ops::sqrt(q.iter().map(|x| x * x).sum::<f64>());
    [q[0] / len, q[1] / len, q[2] / len, q[3] / len]
}

pub struct Applied {
    pub notices: Vec<Value>,
}

pub fn array_of<'a>(
    doc: &'a Map<String, Value>,
    logic: Option<&'a deep_canvas::columns::baked::Arrays>,
    form: &str,
) -> Option<&'a dyn Steps> {
    if let Some(a) = logic.and_then(|l| l.get(form)) {
        return Some(a);
    }
    let a = doc.get("arrays")?.get(form)?;
    a.shape().map(|_| a as &dyn Steps)
}

pub fn apply(
    (doc, logic, drawing): (
        &Map<String, Value>,
        Option<&deep_canvas::columns::baked::Arrays>,
        bool,
    ),
    (item, params): (&str, &Value),
    skeleton: &Skeleton,
    t: i64,
    locals: &mut [Local],
) -> Result<Applied, String> {
    let mut notices = Vec::new();
    for pose in read(params) {
        let pose = pose.map_err(|at| format!("out_of_range: items/{item}/{at}"))?;
        let bones = nodes(&pose, skeleton)?;
        let at = format!("items/{item}/params/{}/array", pose.field);
        let array =
            array_of(doc, logic, &pose.array).ok_or_else(|| format!("array_unresolved: {at}"))?;
        let ty = array.shape().map_or("", |s| s.0);
        if ty != pose.ty {
            return Err(format!("bad_column: {at}"));
        }
        let count = array.shape().map_or(0, |s| s.1);
        let from = match planted("pose_from_off_by_one") {
            true => (pose.from + 1).min(count.saturating_sub(bones.len())),
            false => pose.from,
        };
        let r = Read { array, drawing };
        let read = elements(&r, pose.ty, t, (from, bones.len()))
            .ok_or_else(|| format!("out_of_range: items/{item}/params/{}/from", pose.field))?;
        let k = t.div_euclid(array.shape().map_or(1, |s| s.2).max(1));
        let w = pose.width();
        for (row, ((bone, n), e)) in bones.iter().zip(read).enumerate() {
            if e.hides.is_some() && e.begins {
                notices.push(json!({
                    "code": "column.out_of_range", "item": item, "bone": bone,
                    "column": pose.field, "array": pose.array, "row": from + row,
                    "value": e.value, "step": k,
                }));
            }
            let (Some(Local::Trs(trs)), Some(Local::Trs(rest))) =
                (locals.get_mut(*n), skeleton.rest.get(*n))
            else {
                continue;
            };
            let v = &e.value[..w];
            match (pose.field, e.hides.is_some(), pose.add) {
                ("pose", true, _) => trs.r = rest.r,
                ("pose", false, false) => trs.r = quat_mul(rest.r, unit(v)),
                ("pose", false, true) => trs.r = quat_mul(trs.r, unit(v)),
                ("pose_positions", true, _) => trs.t = rest.t,
                ("pose_positions", false, false) => {
                    trs.t = [rest.t[0] + v[0], rest.t[1] + v[1], rest.t[2] + v[2]]
                }
                ("pose_positions", false, true) => {
                    trs.t = [trs.t[0] + v[0], trs.t[1] + v[1], trs.t[2] + v[2]]
                }
                (_, true, _) => trs.s = rest.s,
                (_, false, false) => trs.s = [rest.s[0] * v[0], rest.s[1] * v[1], rest.s[2] * v[2]],
                (_, false, true) => trs.s = [trs.s[0] * v[0], trs.s[1] * v[1], trs.s[2] * v[2]],
            }
        }
    }
    Ok(Applied { notices })
}

fn posed_items(doc: &Value) -> impl Iterator<Item = (&String, Result<Pose, String>)> {
    (doc.get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten())
    .filter(|(_, item)| item["kind"] == "mesh.asset@1")
    .flat_map(|(id, item)| read(&item["params"]).into_iter().map(move |p| (id, p)))
}

fn excursion(id: &str, pose: &Pose, (row, value, step): (usize, f64, i64)) -> Option<Issue> {
    let k = row.checked_sub(pose.from)?;
    let bone = match pose.all {
        true => Value::Null,
        false => json!(pose.bones.get(k)?),
    };
    let path = format!("items/{id}/params/{}", pose.field);
    let mut issue = deep_canvas::columns::out_of_range(id, pose.field, &path, row, value, step);
    issue.actual["item"] = json!(id);
    issue.actual["bone"] = bone;
    Some(issue)
}

pub fn check(doc: &Value, entries: &[SealedEntry]) -> Vec<Issue> {
    let null = Value::Null;
    let (arrays, worlds) = (
        doc.get("arrays").unwrap_or(&null),
        doc.get("worlds").unwrap_or(&null),
    );
    let mut issues = Vec::new();
    for (id, pose) in posed_items(doc) {
        let pose = match pose {
            Ok(p) => p,
            Err(at) => {
                let what = "a pose names a logic array, its bones (a list of the item's bones, or all), a from of 0 or more, and blend replace or add";
                issues.push(Issue::error(
                    "out_of_range",
                    id,
                    format!("items/{id}/{at}"),
                    Value::Null,
                    what,
                ));
                continue;
            }
        };
        let path = format!("items/{id}/params/{}/array", pose.field);
        let array =
            match deep_canvas::columns::source((arrays, worlds), entries, id, &path, &pose.array) {
                Ok(a) => a,
                Err(issue) => {
                    issues.push(*issue);
                    continue;
                }
            };
        let ty = array["type"].as_str().unwrap_or_default();
        if ty != pose.ty {
            let actual = json!({"array": pose.array, "type": ty, "reads": pose.ty});
            let what =
                "a pose reads a quat array, and pose_positions and pose_scales read vec3 arrays";
            issues.push(Issue::error("bad_column", id, path, actual, what));
            continue;
        }
        let count = array["count"].as_u64().unwrap_or(0) as usize;
        if !pose.all && pose.from + pose.bones.len() > count {
            let at = format!("items/{id}/params/{}/from", pose.field);
            let actual = json!({"array": pose.array, "count": count, "from": pose.from, "bones": pose.bones.len()});
            let what = "a pose's bones, from its from on, lie within its array";
            issues.push(Issue::error("out_of_range", id, at, actual, what));
            continue;
        }
        let found = deep_canvas::columns::excursions_by(array, |e| hiding(pose.ty, e));
        issues.extend(
            found
                .into_iter()
                .filter_map(|(step, row, value)| excursion(id, &pose, (row, value, step))),
        );
    }
    issues
}

pub fn raised_at(doc: &Value, t: i64) -> Vec<Issue> {
    let mut out = Vec::new();
    for (id, pose) in posed_items(doc) {
        let Ok(pose) = pose else { continue };
        let Some(array) = doc.get("arrays").and_then(|a| a.get(&pose.array)) else {
            continue;
        };
        if array["type"].as_str() != Some(pose.ty) {
            continue;
        }
        let k = t.div_euclid(array["every"].as_i64().unwrap_or(1).max(1));
        let found = deep_canvas::columns::excursions_by(array, |e| hiding(pose.ty, e));
        out.extend(
            (found.into_iter())
                .filter(|(step, ..)| *step == k)
                .filter_map(|(step, row, value)| excursion(id, &pose, (row, value, step))),
        );
    }
    out
}

pub fn paths(doc: &Value) -> Vec<String> {
    (posed_items(doc))
        .filter_map(|(id, p)| Some(format!("items/{id}/params/{}", p.ok()?.field)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gltf::skinned::{Bone, Trs};

    fn trs(t: [f64; 3]) -> Local {
        Local::Trs(Trs {
            t,
            r: [0.0, 0.0, 0.0, 1.0],
            s: [1.0; 3],
        })
    }

    fn two_bones() -> Skeleton {
        let bone = |id: &str, node| Bone {
            id: id.into(),
            node,
            name: None,
            joint: true,
        };
        Skeleton {
            bones: vec![bone("a", 0), bone("b", 1)],
            parent: vec![None, Some(0)],
            rest: vec![trs([0.0, 1.0, 0.0]), trs([0.0, 0.5, 0.0])],
            order: vec![0, 1],
            skins: Vec::new(),
            skinned: Vec::new(),
            clips: Vec::new(),
            boxes: Vec::new(),
            materials: Vec::new(),
        }
    }

    fn array(ty: &str, values: Value) -> Value {
        let count = values.as_array().map_or(0, Vec::len);
        json!({"type": ty, "count": count, "every": 10,
            "steps": [{"step": 0, "changed": [[0, count]], "values": [[0, values]]}]})
    }

    #[test]
    fn positions_and_scales_read_their_slices_add_composes_onto_the_placed_pose_and_a_long_quat_rests_its_bone(
    ) {
        let h = ops::sqrt(0.5);
        let turned = [h, 0.0, 0.0, h];
        let doc = json!({"arrays": {
            "l.rot": array("quat", json!([[0, 0, h, h], [0, 0, 0, 1.01]])),
            "l.pos": array("vec3", json!([[9, 9, 9], [0.1, 0.2, 0.3]])),
            "l.scl": array("vec3", json!([[0.5, 1, 3]])),
        }});
        let params = json!({
            "pose": {"array": "l.rot", "bones": "all", "blend": "add"},
            "pose_positions": {"array": "l.pos", "bones": ["b"], "from": 1},
            "pose_scales": {"array": "l.scl", "bones": ["a"], "blend": "add"},
        });
        let skeleton = two_bones();
        let mut locals = skeleton.rest.clone();
        if let Local::Trs(a) = &mut locals[0] {
            a.r = turned;
            a.s = [2.0; 3];
        }
        let doc = doc.as_object().expect("an object");
        let applied = apply(
            (doc, None, false),
            ("it", &params),
            &skeleton,
            5,
            &mut locals,
        )
        .expect("the pose applies");
        let (Local::Trs(a), Local::Trs(b)) = (locals[0], locals[1]) else {
            panic!("both bones keep their TRS");
        };
        let want = quat_mul(turned, [0.0, 0.0, h, h]);
        let near = |x: &[f64], y: &[f64]| x.iter().zip(y).all(|(p, q)| (p - q).abs() < 1e-12);
        assert!(
            near(&a.r, &want),
            "a turns by its pose after its placed turn: {:?}",
            a.r
        );
        assert!(
            near(&a.s, &[1.0, 2.0, 6.0]),
            "a scales its placed scale: {:?}",
            a.s
        );
        assert!(
            near(&a.t, &[0.0, 1.0, 0.0]),
            "a keeps its rest translation: {:?}",
            a.t
        );
        assert!(
            near(&b.r, &[0.0, 0.0, 0.0, 1.0]),
            "b's long quat rests it: {:?}",
            b.r
        );
        assert!(
            near(&b.t, &[0.1, 0.7, 0.3]),
            "b moves by element 1 from its rest: {:?}",
            b.t
        );
        let raised: Vec<(&str, i64)> = (applied.notices.iter())
            .map(|n| {
                (
                    n["bone"].as_str().unwrap_or(""),
                    n["step"].as_i64().unwrap_or(-1),
                )
            })
            .collect();
        assert_eq!(raised, [("b", 0)], "one notice, for b at step 0");
    }
}
