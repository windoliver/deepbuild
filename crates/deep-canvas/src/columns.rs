//! The core's column view (issue #397; canvas primitives: Array and table: column view): a reader
//! names a column by its source's form, never a module, and the view resolves the form through the
//! entries canvas modules fill in `column.source@1`, narrowing each row by one rule.
//!
//! - A column `{source: form, as: dtype, part, range}` whose form no entry in the build fills
//!   belongs to a document that needs a missing module: refused `module_missing`.
//! - An `as` the source's type can't narrow to is refused at check, naming the column.
//! - A value outside `as`'s range or the column's `range`, a NaN or an infinity hides its row and
//!   raises `column.out_of_range {reader, column, row, value, step}`; it never wraps, clamps or
//!   rounds a value into range, and f64 to f32 rounds to nearest, ties to even.
//!
//! #535 (Mark set: logic columns): a column `{array: <logic>.<name>, as, part, range}` and a set's
//! `alive: {array, as: bool}` read a logic item's array, which the host bakes into the document's
//! `arrays` at check, each step's changes with the index ranges the logic module hands over. The
//! set's row count is the array's; [`map`] folds those steps at a frame's t, from the frame
//! before only the rows the steps since hand over, and a row that can't narrow, or whose `alive`
//! is false, hides; `column.out_of_range` is raised at the step a row's excursion begins.

use std::collections::BTreeSet;

use serde_json::{json, Map, Value};

pub mod baked;

use baked::Steps;

use crate::document::Issue;
use crate::registry::lists::SealedEntry;
use crate::schedule::Canonical;

pub const HELD_ALWAYS: i64 = -(1 << 53);

/// The registry the core declares for column sources.
pub const REGISTRY: &str = "column.source@1";

/// The canvas module whose arrays an `array` column reads, named when the build lacks it.
const ARRAY_MODULE: &str = "logic";

/// The value `v` of a `from` source read as `as_`, `Some(None)` where it can't narrow (its row
/// hides), and `None` where `as_` isn't a type `from` narrows to.
pub fn narrow(v: f64, from: &str, as_: &str) -> Option<Option<f64>> {
    let within = |lo: f64, hi: f64| {
        Some((v.is_finite() && v.fract() == 0.0 && v >= lo && v <= hi).then_some(v))
    };
    match (from, as_) {
        ("i32", "i32") => within(i32::MIN.into(), i32::MAX.into()),
        ("i32", "u32") => within(0.0, u32::MAX.into()),
        ("i32", "u16") => within(0.0, u16::MAX.into()),
        ("i32" | "bool", "u8") => within(0.0, u8::MAX.into()),
        ("i32" | "bool", "bool") => within(0.0, 1.0),
        ("f64", "f64") => Some(v.is_finite().then_some(v)),
        ("f64", "f32") => {
            let f = v as f32;
            Some(f.is_finite().then_some(f64::from(f)))
        }
        _ => None,
    }
}

/// The entry that fills `form` and the source's name in it: an entry's form names the source
/// with `<name>`, as `test.column.<name>` does. An array's form also names the item that writes
/// it in angle brackets, `<logic>.<name>`, and only an array column resolves through one.
fn resolve<'e>(
    form: &str,
    entries: &'e [SealedEntry],
    array: bool,
) -> Option<(&'e SealedEntry, String)> {
    entries.iter().find_map(|e| {
        let pattern = e.value["form"].as_str()?;
        let (head, tail) = pattern.split_once("<name>")?;
        let rest = match head.strip_prefix('<').and_then(|h| h.split_once('>')) {
            Some((_, after)) if array => {
                let at = form.find(after).filter(|at| *at > 0 && !after.is_empty())?;
                &form[at + after.len()..]
            }
            Some(_) => return None,
            None => form.strip_prefix(head)?,
        };
        let name = rest.strip_suffix(tail)?;
        (!name.is_empty()).then(|| (e, name.to_string()))
    })
}

/// #1918: the entry that fills `form` when the form names a world `worlds` lists (`<world
/// ID>.occurrences`, or a reading `<world ID>.<ID>.<read>`), the longest world ID that prefixes
/// it winning; `None` when it names no listed world, `Some(None)` when it does and no entry in the
/// build fills it.
pub fn world_source<'e>(
    worlds: &Value,
    form: &str,
    entries: &'e [SealedEntry],
) -> Option<Option<&'e SealedEntry>> {
    let rest = worlds
        .as_object()?
        .keys()
        .filter_map(|w| Some((w.len(), form.strip_prefix(w.as_str())?.strip_prefix('.')?)))
        .max()?
        .1;
    Some(entries.iter().find(|e| {
        match e.value["form"]
            .as_str()
            .and_then(|p| p.strip_prefix("<world ID>."))
        {
            Some("<ID>.<read>") => rest
                .rsplit_once('.')
                .is_some_and(|(id, r)| !id.is_empty() && !r.is_empty()),
            Some(tail) => !tail.contains('<') && rest == tail,
            None => false,
        }
    }))
}

/// `module_missing` for a form naming a world whose source no module in the build fills.
fn physics_missing(id: &str, path: String, form: &str) -> Issue {
    Issue::error(
        "module_missing",
        id,
        path,
        json!({"module": "physics", "source": form}),
        "this reads a world's list or reading, which the physics module fills and this build lacks",
    )
}

/// #1918: each world's baked occurrence list, `baked` keyed by its form, written into `doc`'s
/// `occurrences` only once the form resolves through `entries` (the build's `column.source@1`),
/// so a driver, a spawn or a logic item reads a world's rows through the view; a form no entry
/// fills is `module_missing`, naming physics, and its rows reach no reader.
pub fn lists(doc: &mut Value, entries: &[SealedEntry], baked: Map<String, Value>) -> Vec<Issue> {
    let worlds = doc.get("worlds").cloned().unwrap_or(Value::Null);
    let mut issues = Vec::new();
    for (form, rows) in baked {
        match world_source(&worlds, &form, entries) {
            Some(Some(_)) => {
                if let Some(o) = doc.as_object_mut() {
                    let lists = o.entry("occurrences").or_insert_with(|| json!({}));
                    lists[form.as_str()] = rows;
                }
            }
            _ => {
                let world = form.split_once('.').map_or(form.as_str(), |(w, _)| w);
                issues.push(physics_missing(world, format!("worlds/{world}"), &form));
            }
        }
    }
    issues
}

/// Numbers an element of a source type takes: one for a scalar, two to four for a vector.
fn width(ty: &str) -> Option<usize> {
    Some(match ty {
        "i32" | "bool" | "f64" => 1,
        "vec2" => 2,
        "vec3" => 3,
        "quat" => 4,
        _ => return None,
    })
}

/// How a column reads its source's elements: which part of a vector, as which dtype, within
/// which range.
#[derive(Clone, Debug, PartialEq)]
pub struct Read {
    from: &'static str,
    as_: String,
    part: usize,
    range: [f64; 2],
    wraps: bool,
    /// #537: it reads a vector's every part, each narrowed by the one rule.
    whole: bool,
}

impl Read {
    /// #537: how a 3D reader takes a source of type `ty` whole: a vector's every part, each
    /// narrowed as `as` (f64 or f32), its row hiding when any part can't narrow; a scalar as
    /// [`Read::of`] reads it.
    pub fn whole(column: &Value, ty: &str) -> Option<Read> {
        if width(ty)? == 1 {
            return Read::of(column, ty);
        }
        if column.get("part").is_some_and(|p| !p.is_null()) {
            return None;
        }
        let as_ = column.get("as").and_then(Value::as_str).unwrap_or("f64");
        narrow(0.0, "f64", as_)?;
        Some(Read {
            from: "f64",
            as_: as_.to_string(),
            part: 0,
            range: [f64::NEG_INFINITY, f64::INFINITY],
            wraps: false,
            whole: true,
        })
    }

    /// How `column` reads a source of type `ty`, or `None` where its `as` can't narrow from it:
    /// a vector without `part`, a scalar with one, or an `as` the type doesn't take.
    pub fn of(column: &Value, ty: &str) -> Option<Read> {
        let part = match column.get("part") {
            None | Some(Value::Null) => None,
            Some(p) => Some(
                ["x", "y", "z", "w"]
                    .iter()
                    .position(|x| Some(*x) == p.as_str())?,
            ),
        };
        let w = width(ty)?;
        if (w > 1) != part.is_some() || part.is_some_and(|p| p >= w) {
            return None;
        }
        let from = match ty {
            "i32" => "i32",
            "bool" => "bool",
            _ => "f64",
        };
        let as_ = column
            .get("as")
            .and_then(Value::as_str)
            .unwrap_or(from)
            .to_string();
        narrow(0.0, from, &as_)?;
        let bound = |i: usize, d: f64| {
            column
                .pointer(&format!("/range/{i}"))
                .and_then(Value::as_f64)
                .unwrap_or(d)
        };
        Some(Read {
            from,
            as_,
            part: part.unwrap_or(0),
            range: [bound(0, f64::NEG_INFINITY), bound(1, f64::INFINITY)],
            wraps: false,
            whole: false,
        })
    }

    /// The planted narrowing that wraps an integer into `as`'s range rather than hiding its row.
    pub fn wrapping(self) -> Read {
        Read {
            wraps: true,
            ..self
        }
    }

    /// An element's read value, `None` where its row hides.
    pub fn row(&self, element: &[f64]) -> Option<f64> {
        let v = self.scalar(element);
        let narrowed = narrow(v, self.from, &self.as_)?;
        let kept = narrowed.filter(|x| *x >= self.range[0] && *x <= self.range[1]);
        if kept.is_some() || !self.wraps || !v.is_finite() || v.fract() != 0.0 {
            return kept;
        }
        let modulus = match self.as_.as_str() {
            "bool" => 2.0,
            "u8" => 256.0,
            "u16" => 65_536.0,
            "u32" => 4_294_967_296.0,
            _ => return kept,
        };
        Some(v.rem_euclid(modulus))
    }

    /// The number of an element this column reads: its part of a vector, or the scalar.
    fn scalar(&self, element: &[f64]) -> f64 {
        element.get(self.part).copied().unwrap_or(f64::NAN)
    }

    /// Writes an element's read numbers into `out` (its one number, or a whole vector's), zeros
    /// where its row hides; false where it hides.
    fn put(&self, element: &[f64], out: &mut [f64]) -> bool {
        let kept = if self.whole {
            (0..out.len()).all(|i| {
                let v = element.get(i).copied().unwrap_or(f64::NAN);
                narrow(v, self.from, &self.as_)
                    .flatten()
                    .map(|x| out[i] = x)
                    .is_some()
            })
        } else {
            self.row(element).map(|x| out[0] = x).is_some()
        };
        if !kept {
            out.fill(0.0);
        }
        kept
    }

    /// The number that hides an element's row, `None` where the row shows.
    fn hiding(&self, element: &[f64]) -> Option<f64> {
        if self.whole {
            let hides = |v: &f64| narrow(*v, self.from, &self.as_).flatten().is_none();
            element.iter().copied().find(hides)
        } else {
            self.row(element).is_none().then(|| self.scalar(element))
        }
    }
}

/// An element as numbers: a bool as 0 or 1, a vector by component, and null (a NaN or an
/// infinity, as JSON writes them) as NaN.
fn numbers(v: &Value, out: &mut [f64]) {
    let one = |v: &Value| match v {
        Value::Bool(b) => f64::from(u8::from(*b)),
        v => v.as_f64().unwrap_or(f64::NAN),
    };
    match v {
        Value::Array(l) => out.iter_mut().zip(l).for_each(|(o, v)| *o = one(v)),
        v => out[0] = one(v),
    }
}

/// A linear array's element at α between its value before the step and after it, as the logic
/// module draws it (Logic: interpolated writes): lerp, and a quat by nlerp along the shorter arc.
fn blend(ty: &str, from: &[f64], to: &[f64], a: f64, out: &mut [f64]) {
    let flip = ty == "quat" && from.iter().zip(to).map(|(x, y)| x * y).sum::<f64>() < 0.0;
    for ((o, x), y) in out.iter_mut().zip(from).zip(to) {
        let y = if flip { -y } else { *y };
        *o = x + a * (y - x);
    }
    let len = crate::ops::sqrt(out.iter().map(|x| x * x).sum::<f64>());
    if ty == "quat" && len > 0.0 {
        out.iter_mut().for_each(|x| *x /= len);
    }
}

/// A column read from an array as a frame maps it: each row's value (0 where it hides) and
/// whether it hides, at the frame's step, with how many rows this frame mapped again.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Mapped {
    /// The step whose values these are: the frame's, ⌊t ÷ the step length⌋.
    pub step: i64,
    raw: Vec<f64>,
    before: Vec<f64>,
    /// Each row's `per` numbers, end to end.
    pub values: Vec<f64>,
    pub hidden: Vec<bool>,
    /// For each step this frame applied, the rows it mapped for that step, those the step handed
    /// over: from nothing, one entry of every row. A proof reading, not part of the frame.
    pub remaps: Vec<(i64, usize)>,
    /// #537: the numbers a row holds: one, or a vector's width when read whole.
    pub per: usize,
    marks: Vec<u8>,
}

impl Canonical for Mapped {
    fn encode(&self, out: &mut Vec<u8>) {
        (&self.step, &self.values, &self.hidden).encode(out);
    }
}

/// `column`, reading `array`, as a frame at `t` maps it, or `None` where it can't. From `last`,
/// the same column at an earlier step of this session, only the rows the steps since handed over
/// (and a linear array's rows in the last two steps' ranges) map again; without it, or from a
/// later step (a seek back), every row does. `wraps`: the planted narrowing.
pub fn map(
    column: &Value,
    array: &Value,
    t: i64,
    last: Option<&Mapped>,
    wraps: bool,
) -> Option<Mapped> {
    let mut read = Read::of(column, array["type"].as_str()?)?;
    if wraps {
        read = read.wrapping();
    }
    mapped(&read, array, t, last)
}

pub fn array_of<'a>(arrays: Option<&'a Value>, column: &'a Value) -> Option<&'a Value> {
    column.get("every")?;
    match column.get("steps") {
        Some(_) => Some(column),
        None => arrays?.get(column.get("array")?.as_str()?),
    }
}

/// #537: [`map`] for a reader that holds its baked `array` apart from how it reads it (`read`),
/// as scene3d's readers do: an instancer's columns, a line's points and a plate's overlays.
pub fn mapped<S: Steps + ?Sized>(
    read: &Read,
    array: &S,
    t: i64,
    last: Option<&Mapped>,
) -> Option<Mapped> {
    let mut m = last.cloned().unwrap_or_default();
    fold(read, array, t, &mut m, last.is_some())?;
    Some(m)
}

pub fn mapped_onto<S: Steps + ?Sized>(
    read: &Read,
    array: &S,
    t: i64,
    m: &mut Mapped,
) -> Option<()> {
    fold(read, array, t, m, false)
}

const REMAP: u8 = 1;
const HANDED: u8 = 2;
const BLENDS: u8 = 4;

fn each_row<S: Steps + ?Sized>(
    array: &S,
    i: usize,
    cut: bool,
    marks: &mut [u8],
    mut f: impl FnMut(&mut u8),
) {
    let n = marks.len();
    array.ranges(i, cut, &mut |a, b| {
        let b = b.min(n);
        marks[a.min(b)..b].iter_mut().for_each(&mut f);
    });
}

fn fold<S: Steps + ?Sized>(
    read: &Read,
    array: &S,
    t: i64,
    m: &mut Mapped,
    kept: bool,
) -> Option<()> {
    let (ty, n, every, linear) = array.shape()?;
    let w = width(ty)?;
    let per = if read.whole { w } else { 1 };
    let every = every.max(1);
    let k = t.div_euclid(every);
    let through = |step: i64| {
        let (mut low, mut high) = (0, array.steps());
        while low < high {
            let middle = (low + high) / 2;
            if array.step(middle).is_some_and(|s| s <= step) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }
        low
    };
    let at = |step: i64| {
        let i = through(step).checked_sub(1)?;
        (array.step(i) == Some(step)).then_some(i)
    };
    let room = if linear { n * w } else { 0 };
    let from =
        (kept && m.step <= k && m.raw.len() == n * w && m.before.len() == room).then_some(m.step);
    m.marks.clear();
    m.marks.resize(n, 0);
    match from {
        Some(last) => {
            if linear && last < k {
                // The rows that blended into step `last` settle on its value.
                if let Some(i) = at(last) {
                    each_row(array, i, false, &mut m.marks, |f| *f |= REMAP);
                }
            }
            m.remaps.clear();
            m.remaps.extend((last + 1..=k).map(|s| (s, 0)));
        }
        None => {
            m.raw.clear();
            m.raw.resize(n * w, 0.0);
            m.before.clear();
            m.before.resize(room, 0.0);
            m.values.clear();
            m.values.resize(n * per, 0.0);
            m.hidden.clear();
            m.hidden.resize(n, false);
            m.remaps.clear();
            m.remaps.push((k, n));
            m.per = per;
            m.marks.fill(REMAP);
        }
    }
    for i in from.map_or(0, through)..through(k) {
        let Some(step) = array.step(i) else {
            continue;
        };
        let mut handed = 0;
        if from.is_some() {
            each_row(array, i, false, &mut m.marks, |f| {
                handed += usize::from(*f & HANDED == 0);
                *f |= HANDED;
            });
        }
        let (raw, before, marks) = (&mut m.raw, &mut m.before, &m.marks);
        array.elements(i, &mut |row, write| {
            if row >= n || (from.is_some() && marks[row] & HANDED == 0) {
                return;
            }
            let e = row * w..(row + 1) * w;
            if linear && step == k {
                before[e.clone()].copy_from_slice(&raw[e.clone()]);
            }
            write(&mut raw[e]);
        });
        if from.is_some() {
            if let Some(e) = m.remaps.iter_mut().find(|e| e.0 == step) {
                e.1 = handed;
            }
            each_row(array, i, false, &mut m.marks, |f| {
                *f = (*f & !HANDED) | REMAP
            });
        }
    }
    // A linear array's rows that step k changed blend every frame of its step, from their value
    // before it: a frame reads a linear write one step late. #2035: a row its cut marks on that
    // step shows the step's value with no blend.
    if linear && k > 0 {
        if let Some(i) = at(k) {
            each_row(array, i, false, &mut m.marks, |f| *f |= BLENDS);
            each_row(array, i, true, &mut m.marks, |f| *f &= !BLENDS);
        }
    }
    let a = (t - k * every) as f64 / every as f64;
    m.step = k;
    let mut blended = [0.0; 4];
    for row in 0..n {
        let f = std::mem::take(&mut m.marks[row]);
        if f & (REMAP | BLENDS) == 0 {
            continue;
        }
        let e = row * w..(row + 1) * w;
        let element = if f & BLENDS != 0 {
            blend(ty, &m.before[e.clone()], &m.raw[e], a, &mut blended[..w]);
            &blended[..w]
        } else {
            &m.raw[e]
        };
        m.hidden[row] = !read.put(element, &mut m.values[row * per..(row + 1) * per]);
    }
    Some(())
}

/// #538: a reader's array path, `<logic>.<name>` or `<logic>.<name>[index]`: the array's form
/// and the element it names (0 without an index); `None` for a malformed index.
pub fn element_path(path: &str) -> Option<(&str, usize)> {
    match path.strip_suffix(']').and_then(|p| p.rsplit_once('[')) {
        Some((form, i)) => Some((form, i.trim().parse().ok()?)),
        None => Some((path, 0)),
    }
}

/// #538: element `index` of the scalar `array` (baked) as a frame at `t` reads it, with the
/// frame's step; `None` past its count or for a vector array.
pub fn element_at(array: &Value, index: usize, t: i64) -> Option<(f64, i64)> {
    let read = Read::of(&Value::Null, array["type"].as_str()?)?;
    let m = mapped(&read, array, t, None)?;
    Some((*m.values.get(index)?, m.step))
}

pub fn element_read(array: &Value, index: usize, t: i64) -> Option<(Option<f64>, i64)> {
    let read = Read::of(&Value::Null, array["type"].as_str()?)?;
    let m = mapped(&read, array, t, None)?;
    let value = *m.values.get(index)?;
    Some(((!m.hidden[index]).then_some(value), m.step))
}

pub fn write_step(array: &mut Value, t: i64, values: &[Value]) {
    let k = t.div_euclid(array["every"].as_i64().unwrap_or(1).max(1));
    let Some(steps) = array["steps"].as_array_mut() else {
        return;
    };
    let before = steps.partition_point(|s| s["step"].as_i64() < Some(k));
    steps.truncate(before);
    let held = steps.last().map(|s| &s["values"][0][1]);
    if held.and_then(Value::as_array).map(Vec::as_slice) != Some(values) {
        steps.push(json!({"step": k, "changed": [[0, values.len()]], "values": [[0, values]]}));
    }
}

/// #538: element `index` of the scalar `array` (baked) at step 0, whether or not step 0 wrote it,
/// then at each later step that wrote it: `(step, value)`, by the baked steps alone.
pub fn element_steps(array: &Value, index: usize) -> Vec<(i64, f64)> {
    let mut out = vec![(0, 0.0)];
    let mut one = [0.0];
    for s in array["steps"].as_array().into_iter().flatten() {
        let step = s["step"].as_i64().unwrap_or(0);
        for run in s["values"].as_array().into_iter().flatten() {
            let start = run[0].as_u64().unwrap_or(0) as usize;
            let Some(v) = index.checked_sub(start).and_then(|j| run[1].get(j)) else {
                continue;
            };
            numbers(v, &mut one);
            match out.last_mut() {
                Some(last) if last.0 == step => last.1 = one[0],
                _ => out.push((step, one[0])),
            }
        }
    }
    out
}

/// The rows a mapped column hides: those that can't narrow, and for `alive` those whose value is
/// false.
pub fn hidden_rows(m: &Mapped, alive: bool) -> Vec<usize> {
    (0..m.values.len())
        .filter(|r| m.hidden[*r] || (alive && m.values[*r] == 0.0))
        .collect()
}

/// #552: this copy's player as a `seen` column reads it (Net: this copy's player): the view's
/// `match.me`, 1 to 8 in a match; 1 for a piece played alone, where the view names none; and
/// None for `none`, which sees every row.
pub fn match_me(view: &Value) -> Option<u32> {
    match view {
        Value::Null => Some(1),
        v => v.as_u64().filter(|p| (1..=8).contains(p)).map(|p| p as u32),
    }
}

/// #552: the fog state (0 unseen, 1 radar, 2 seen) a player's two bits of a fog grid's value
/// hold where they see the cell, which `match.me` none reads everywhere.
pub const FOG_SEEN: u8 = 2;

/// #552: player `me`'s two bits of a fog grid's value (bits 2(me − 1) and 2(me − 1) + 1), or
/// [`FOG_SEEN`] for none.
pub fn fog_state(value: i64, me: Option<u32>) -> u8 {
    me.map_or(FOG_SEEN, |me| ((value >> (2 * (me - 1))) & 3) as u8)
}

/// #552: the rows a mapped `seen` column hides on the copy of player `me`: each whose value lacks
/// bit me − 1 (bit i is set where player i + 1 sees the row), and each its reader can't narrow;
/// with `me` none every row is seen.
pub fn unseen_rows(m: &Mapped, me: Option<u32>) -> Vec<usize> {
    (0..m.values.len())
        .filter(|r| m.hidden[*r] || me.is_some_and(|me| (m.values[*r] as i64) >> (me - 1) & 1 == 0))
        .collect()
}

/// A mapped column's values as a data column's bytes: f64 little-endian, base64.
pub fn data_of(m: &Mapped) -> String {
    let mut bytes = Vec::with_capacity(m.values.len() * 8);
    for v in &m.values {
        bytes.extend_from_slice(&v.to_le_bytes());
    }
    crate::base64::encode(&bytes)
}

/// Every step at which a row of `column` (baked) begins to hide, by the rule alone, with its
/// value: `(step, row, value)`.
fn excursions_of(column: &Value, array: &Value) -> Vec<(i64, usize, f64)> {
    match Read::of(column, array["type"].as_str().unwrap_or_default()) {
        Some(read) => excursions(&read, array),
        None => Vec::new(),
    }
}

/// #537: every step at which a row of `array` (baked), as `read` takes it, begins to hide, by
/// the rule alone, with the value that hides it: `(step, row, value)`.
pub fn excursions(read: &Read, array: &Value) -> Vec<(i64, usize, f64)> {
    excursions_by(array, |e| read.hiding(e))
}

/// #538, #269: [`excursions`] by a reader's own rule, `hiding`: a row's element's value where it
/// hides, else `None`.
pub fn excursions_by(
    array: &Value,
    hiding: impl Fn(&[f64]) -> Option<f64>,
) -> Vec<(i64, usize, f64)> {
    let (Some(n), Some(w)) = (
        array["count"].as_u64(),
        array["type"].as_str().and_then(width),
    ) else {
        return Vec::new();
    };
    let n = n as usize;
    let mut raw = vec![0.0; n * w];
    let mut hidden = vec![false; n];
    let mut out = Vec::new();
    let steps = array["steps"].as_array().map_or(&[][..], Vec::as_slice);
    // Every row is read at step 0, whether or not step 0 wrote it; after it, the rows a step wrote.
    let mut checks = Vec::new();
    if steps.first().and_then(|s| s["step"].as_i64()) != Some(0) {
        checks.push((0, &Value::Null));
    }
    checks.extend(steps.iter().map(|s| (s["step"].as_i64().unwrap_or(0), s)));
    for (step, s) in checks {
        let mut touched = BTreeSet::new();
        for run in s["values"].as_array().into_iter().flatten() {
            let start = run[0].as_u64().unwrap_or(0) as usize;
            for (j, v) in run[1].as_array().into_iter().flatten().enumerate() {
                let row = start + j;
                if row < n {
                    numbers(v, &mut raw[row * w..(row + 1) * w]);
                    touched.insert(row);
                }
            }
        }
        let rows: Vec<usize> = if step == 0 {
            (0..n).collect()
        } else {
            touched.into_iter().collect()
        };
        for row in rows {
            let hiding = hiding(&raw[row * w..(row + 1) * w]);
            if let Some(value) = hiding.filter(|_| !hidden[row]) {
                out.push((step, row, value));
            }
            hidden[row] = hiding.is_some();
        }
    }
    out
}

pub fn begun_at(
    array: &Value,
    t: i64,
    hiding: impl Fn(&[f64]) -> Option<f64>,
) -> Vec<(i64, usize, f64)> {
    let (Some(n), Some(w)) = (
        array["count"].as_u64(),
        array["type"].as_str().and_then(width),
    ) else {
        return Vec::new();
    };
    let n = n as usize;
    let k = t.div_euclid(array["every"].as_i64().unwrap_or(1).max(1));
    let steps = array["steps"].as_array().map_or(&[][..], Vec::as_slice);
    let step = |s: &Value| s["step"].as_i64().unwrap_or(0);
    let (before, rest) = steps.split_at(steps.partition_point(|s| step(s) < k));
    let own = &rest[..rest.partition_point(|s| step(s) == k)];
    let hides = |steps: &[Value], row: usize| {
        let mut element = vec![0.0; w];
        let runs = steps.iter().rev().filter_map(|s| s["values"].as_array());
        let written = runs.flat_map(|r| r.iter().rev()).find_map(|run| {
            let start = run[0].as_u64().unwrap_or(0) as usize;
            run[1].get(row.checked_sub(start)?)
        });
        if let Some(v) = written {
            numbers(v, &mut element);
        }
        hiding(&element)
    };
    let mut rows = BTreeSet::new();
    if k == 0 {
        rows.extend(0..n);
    }
    for run in own.iter().filter_map(|s| s["values"].as_array()).flatten() {
        let start = run[0].as_u64().unwrap_or(0) as usize;
        let count = run[1].as_array().map_or(0, Vec::len);
        rows.extend(start.min(n)..(start + count).min(n));
    }
    rows.into_iter()
        .filter_map(|row| Some((k, row, hides(own, row)?)))
        .filter(|(_, row, _)| k == 0 || hides(before, *row).is_none())
        .collect()
}

/// Every mark set column of `doc` that reads a column source, resolved through `entries` (the
/// build's `column.source@1`) and narrowed at the frame's time `t`: written in place as the
/// narrowed values with the rows it hides (`hide`), and the issues the view raised. A column that
/// reads an array takes its type and step length too, and its set the array's count as `n`.
pub fn view(doc: &mut Value, entries: &[SealedEntry], t: i64) -> Vec<Issue> {
    let mut issues = placements_raised(doc, entries, None);
    let arrays = doc.get_mut("arrays").map_or(Value::Null, Value::take);
    issues.extend(columns_read(doc, &arrays, entries, t));
    if let Some(lent) = doc.get_mut("arrays") {
        *lent = arrays;
    }
    issues
}

fn columns_read(doc: &mut Value, arrays: &Value, entries: &[SealedEntry], t: i64) -> Vec<Issue> {
    let mut issues = Vec::new();
    // A source column's step is a 60 fps frame: 11,760,000 flicks.
    let step = t.max(0) as u64 / 11_760_000;
    let worlds = doc.get("worlds").cloned().unwrap_or(Value::Null);
    let me = doc.get("match.me").cloned().unwrap_or(Value::Null);
    let Some(Value::Object(items)) = doc.get_mut("items") else {
        return issues;
    };
    for (id, item) in items.iter_mut() {
        // #552: a mark set's `seen` is the core's to bake; an instancer's is scene3d's.
        let marks = item.get("kind").and_then(Value::as_str) == Some("marks@1");
        if let Some(seen) = item
            .pointer_mut("/params/seen")
            .filter(|s| marks && s.get("array").is_some())
        {
            // This copy's player, which the data module maps the column through.
            seen["me"] = me.clone();
        }
        if let Some(Value::Object(params)) = item.get_mut("params") {
            issues.extend(arrays_of(id, params, entries, (arrays, &worlds), t, marks));
        }
        let Some(Value::Object(columns)) = item.pointer_mut("/params/columns") else {
            continue;
        };
        for (name, column) in columns.iter_mut() {
            let Some(form) = column
                .get("source")
                .and_then(Value::as_str)
                .map(str::to_string)
            else {
                continue;
            };
            let path = format!("items/{id}/params/columns/{name}");
            let Some((entry, source)) = resolve(&form, entries, false) else {
                issues.push(Issue::error(
                    "module_missing",
                    id,
                    format!("{path}/source"),
                    json!(form),
                    "no canvas module in this build fills this column source",
                ));
                continue;
            };
            let filled = &entry.value["sources"][&source];
            let from = filled["dtype"].as_str().unwrap_or_default();
            let as_ = column
                .get("as")
                .and_then(Value::as_str)
                .unwrap_or(from)
                .to_string();
            let range = column.get("range").and_then(Value::as_array).cloned();
            let mut values = Vec::new();
            let mut hide = Vec::new();
            for (row, v) in filled["rows"].as_array().into_iter().flatten().enumerate() {
                let v = v.as_f64().unwrap_or(f64::NAN);
                let Some(narrowed) = narrow(v, from, &as_) else {
                    issues.push(Issue::error(
                        "bad_column",
                        id,
                        format!("{path}/as"),
                        json!({"from": from, "as": as_}),
                        "the column source's type can't narrow to this `as`",
                    ));
                    break;
                };
                let in_range = |x: f64| match range.as_deref() {
                    Some([lo, hi]) => {
                        lo.as_f64().is_none_or(|lo| x >= lo) && hi.as_f64().is_none_or(|hi| x <= hi)
                    }
                    _ => true,
                };
                match narrowed.filter(|x| in_range(*x)) {
                    Some(x) => values.push(x),
                    None => {
                        values.push(0.0);
                        hide.push(row);
                        issues.push(out_of_range(id, name, &path, row, v, step as i64));
                    }
                }
            }
            let mut bytes = Vec::with_capacity(values.len() * 8);
            for v in &values {
                bytes.extend_from_slice(&v.to_le_bytes());
            }
            let mut out = Map::new();
            out.insert("dtype".into(), json!("f64"));
            out.insert("len".into(), json!(values.len()));
            out.insert("data".into(), json!(crate::base64::encode(&bytes)));
            out.insert("hide".into(), json!(hide));
            *column = Value::Object(out);
        }
    }
    issues
}

/// The `column.out_of_range` issues a frame at `t` of `doc` (its columns baked by [`view`])
/// raises: each row whose excursion out of range begins at the frame's step.
pub fn raised_at(doc: &Value, t: i64) -> Vec<Issue> {
    let mut out = placements_raised(doc, &[], Some(t));
    for (id, item) in doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let p = &item["params"];
        let columns = p["columns"].as_object().into_iter().flatten();
        let alive = p
            .get("alive")
            .map(|a| ("alive", a, format!("items/{id}/params/alive")));
        let readers = columns
            .map(|(n, c)| (n.as_str(), c, format!("items/{id}/params/columns/{n}")))
            .chain(alive)
            .filter_map(|(n, c, path)| Some((n, c, array_of(doc.get("arrays"), c)?, path)));
        for (name, column, array, path) in readers {
            let Some(read) = Read::of(column, array["type"].as_str().unwrap_or_default()) else {
                continue;
            };
            for (step, row, value) in begun_at(array, t, |e| read.hiding(e)) {
                out.push(out_of_range(id, name, &path, row, value, step));
            }
        }
    }
    out
}

struct PlacementReader {
    item: String,
    field: String,
    path: String,
    array: String,
}

fn placement_readers(doc: &Value) -> Vec<PlacementReader> {
    let placements = doc.get("placements").and_then(Value::as_object);
    let item_of = |pid: &str| {
        let p = placements.and_then(|p| p.get(pid));
        let item = p
            .and_then(|p| p.pointer("/slots/item"))
            .and_then(Value::as_str);
        item.unwrap_or(pid).to_string()
    };
    let is_array = |s: &str| !s.contains('/') && s.contains('.') && element_path(s).is_some();
    let mut out: Vec<PlacementReader> = Vec::new();
    let mut push = |item: String, field: &str, path: String, array: &Value| {
        if let Some(a) = array.as_str().filter(|a| is_array(a)) {
            if !out.iter().any(|r| r.item == item && r.array == a) {
                out.push(PlacementReader {
                    item,
                    field: field.into(),
                    path,
                    array: a.into(),
                });
            }
        }
    };
    for (id, p) in placements.into_iter().flatten() {
        for field in ["phase", "influence"] {
            let control = |v: &Value| v.as_str().is_some_and(|c| doc["controls"].get(c).is_some());
            if let Some(v) = p.get(field).filter(|v| !control(v)) {
                push(item_of(id), field, format!("placements/{id}/{field}"), v);
            }
        }
        let by = p.pointer("/recipe/blend2/by").and_then(Value::as_array);
        for (k, v) in by.into_iter().flatten().enumerate() {
            push(
                item_of(id),
                "by",
                format!("placements/{id}/recipe/blend2/by/{k}"),
                v,
            );
        }
    }
    let drivers = doc.get("drivers").and_then(Value::as_object);
    for (id, d) in drivers.into_iter().flatten() {
        let target = d.get("target").and_then(Value::as_str).unwrap_or_default();
        let Some(pid) =
            (target.strip_prefix("placements/")).and_then(|t| t.strip_suffix("/influence"))
        else {
            continue;
        };
        for (name, v) in d
            .get("vars")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            push(
                item_of(pid),
                "influence",
                format!("drivers/{id}/vars/{name}"),
                v,
            );
        }
    }
    out
}

fn placements_raised(doc: &Value, entries: &[SealedEntry], at: Option<i64>) -> Vec<Issue> {
    let (arrays, worlds) = (&doc["arrays"], &doc["worlds"]);
    let mut issues = Vec::new();
    for r in placement_readers(doc) {
        let Some((form, index)) = element_path(&r.array) else {
            continue;
        };
        let baked = match at {
            Some(_) => arrays.get(form),
            None => match source((arrays, worlds), entries, &r.item, &r.path, form) {
                Ok(baked) => Some(baked),
                Err(issue) => {
                    issues.push(*issue);
                    None
                }
            },
        };
        let Some(baked) = baked else {
            continue;
        };
        let unfit = |e: &[f64]| e.iter().copied().find(|v| !v.is_finite());
        let excursions = match at {
            Some(t) => begun_at(baked, t, unfit),
            None => excursions_by(baked, unfit),
        };
        for (step, row, value) in excursions {
            if row != index {
                continue;
            }
            let mut issue = out_of_range(&r.item, &r.field, &r.path, row, value, step);
            if let Value::Object(actual) = &mut issue.actual {
                actual.insert("array".into(), json!(r.array));
                actual.insert("placement".into(), json!(r.path.split('/').nth(1)));
            }
            issues.push(issue);
        }
    }
    issues
}

/// `column.out_of_range`, naming the set (or, #537, the instancer or line) as its reader.
pub fn out_of_range(
    id: &str,
    column: &str,
    path: &str,
    row: usize,
    value: f64,
    step: i64,
) -> Issue {
    Issue {
        severity: "warning",
        ..Issue::error(
            "column.out_of_range",
            id,
            path.to_string(),
            json!({"reader": id, "set": id, "column": column, "row": row, "value": value, "step": step}),
            "a row's value is out of its reader's range; the row hides while it lasts",
        )
    }
}

/// #537: the baked array `form` names (an `array` reader's, at `path`), resolved through
/// `worlds` and `entries` (the build's `column.source@1`): `module_missing` where no module in
/// the build fills it, `ref_unresolved` where nothing in the document writes it.
pub fn source<'a>(
    (arrays, worlds): (&'a Value, &Value),
    entries: &[SealedEntry],
    id: &str,
    path: &str,
    form: &str,
) -> Result<&'a Value, Box<Issue>> {
    let world = world_source(worlds, form, entries);
    if world == Some(None) {
        return Err(Box::new(physics_missing(id, path.to_string(), form)));
    }
    if world.is_none() && resolve(form, entries, true).is_none() {
        return Err(Box::new(Issue::error(
            "module_missing",
            id,
            path.to_string(),
            json!({"module": ARRAY_MODULE, "array": form}),
            &format!("this column reads an array the {ARRAY_MODULE} module fills, which this build lacks"),
        )));
    }
    arrays.get(form).ok_or_else(|| {
        let mut issue = Issue::error(
            "ref_unresolved",
            id,
            path.to_string(),
            json!(form),
            "no logic item or world in the document writes this array",
        );
        // #552: and the item the array's path names, whose writes it reads (refused, or absent).
        if let Some((writer, _)) = form.split_once('.') {
            issue.ids.push(writer.to_string());
        }
        Box::new(issue)
    })
}

/// A set's columns, and its `alive`, that read an array: each checked, baked from `arrays` (the
/// document's, which the host fills) and mapped at `t`, and the set's `n` the arrays' count. A
/// world's reading (#1918) resolves through the physics entries before a logic array's form.
fn arrays_of(
    id: &str,
    params: &mut Map<String, Value>,
    entries: &[SealedEntry],
    (arrays, worlds): (&Value, &Value),
    t: i64,
    marks: bool,
) -> Vec<Issue> {
    let mut issues = Vec::new();
    let mut readers: Vec<(String, String, &mut Value)> = Vec::new();
    let mut alive = None;
    let mut seen = None;
    for (k, v) in params.iter_mut() {
        match k.as_str() {
            "alive" if v.get("array").is_some() => alive = Some(v),
            // #552: the rows each player sees, which the data module's `columns` maps through
            // this copy's `match.me` at each frame.
            "seen" if marks && v.get("array").is_some() => seen = Some(v),
            "columns" => readers.extend(
                v.as_object_mut()
                    .into_iter()
                    .flatten()
                    .filter(|(_, c)| c.get("array").is_some())
                    .map(|(name, c)| {
                        (name.clone(), format!("items/{id}/params/columns/{name}"), c)
                    }),
            ),
            _ => {}
        }
    }
    if let Some(a) = alive {
        readers.push(("alive".into(), format!("items/{id}/params/alive"), a));
    }
    if let Some(s) = seen {
        readers.push(("seen".into(), format!("items/{id}/params/seen"), s));
    }
    let mut counts: Vec<(String, String, u64)> = Vec::new();
    for (name, path, column) in readers {
        let form = column["array"].as_str().unwrap_or_default().to_string();
        let baked = match source(
            (arrays, worlds),
            entries,
            id,
            &format!("{path}/array"),
            &form,
        ) {
            Ok(baked) => baked,
            Err(issue) => {
                issues.push(*issue);
                continue;
            }
        };
        let ty = baked["type"].as_str().unwrap_or_default();
        if Read::of(column, ty).is_none() {
            issues.push(Issue::error(
                "bad_column",
                id,
                format!("{path}/as"),
                json!({"array": form, "type": ty, "as": column.get("as"), "part": column.get("part")}),
                "the array's type can't narrow to this `as`; a vector's column names its `part`",
            ));
            continue;
        }
        if let Some(c) = column.as_object_mut() {
            for k in ["type", "count", "every", "linear"] {
                c.insert(k.into(), baked[k].clone());
            }
        }
        let alive = name == "alive";
        for (step, row, value) in excursions_of(column, baked) {
            issues.push(out_of_range(id, &name, &path, row, value, step));
        }
        if let (Some(m), Some(c)) = (map(column, baked, t, None, false), column.as_object_mut()) {
            c.insert("dtype".into(), json!("f64"));
            c.insert("len".into(), json!(m.values.len()));
            c.insert("data".into(), json!(data_of(&m)));
            // A `seen` column hides by this copy's player, which only a frame's view knows: until
            // the data module maps it, every row is hidden, so nothing shows that shouldn't.
            let hide = match name.as_str() {
                "seen" => (0..m.values.len()).collect(),
                _ => hidden_rows(&m, alive),
            };
            c.insert("hide".into(), json!(hide));
        }
        counts.push((name, path, baked["count"].as_u64().unwrap_or(0)));
    }
    if counts.iter().any(|c| c.2 != counts[0].2) {
        let named: Map<String, Value> = counts
            .iter()
            .map(|(n, _, c)| (n.clone(), json!(c)))
            .collect();
        for (_, path, _) in &counts {
            issues.push(Issue::error(
                "bad_column",
                id,
                path.clone(),
                Value::Object(named.clone()),
                "the set's array columns hold different counts; a set's row count is its arrays'",
            ));
        }
    } else if let Some((_, _, n)) = counts.first() {
        params.entry("n").or_insert(json!(n));
    }
    issues
}

#[cfg(test)]
mod tests {
    use super::*;

    /// #552: a `seen` column hides each row whose value lacks this copy's bit; `match.me` none
    /// sees every row, and a piece played alone (no `match.me`) reads player 1.
    #[test]
    fn a_seen_column_hides_the_rows_this_copys_player_does_not_see() {
        let seen = json!({"type": "i32", "count": 4, "every": 10, "linear": false, "as": "i32",
                          "steps": [{"step": 0, "changed": [[0, 4]], "values": [[0, [3, 2, 1, 0]]]}]});
        let m = map(&seen, &seen, 0, None, false).expect("a map");
        let hidden = |me: Value| unseen_rows(&m, match_me(&me));
        assert_eq!(hidden(json!(1)), vec![1, 3]);
        assert_eq!(hidden(json!(2)), vec![2, 3]);
        assert_eq!(hidden(json!("none")), Vec::<usize>::new());
        assert_eq!(hidden(Value::Null), vec![1, 3]);
        assert_eq!(
            (
                fog_state(2 | 1 << 2, Some(1)),
                fog_state(2 | 1 << 2, Some(2))
            ),
            (2, 1)
        );
    }

    /// One narrowing fixture per `as` (the registry's kit: "one narrowing fixture per `as`").
    #[test]
    fn each_as_narrows_by_the_one_rule_and_never_wraps_clamps_or_rounds() {
        let cases: &[(&str, &str, f64, Option<f64>)] = &[
            ("i32", "i32", -5.0, Some(-5.0)),
            ("i32", "u32", -1.0, None),
            ("i32", "u16", 70_000.0, None),
            ("i32", "u16", 65_535.0, Some(65_535.0)),
            ("i32", "u8", 256.0, None),
            ("i32", "bool", 2.0, None),
            ("bool", "u8", 1.0, Some(1.0)),
            ("f64", "f64", f64::NAN, None),
            ("f64", "f32", 1e39, None),
            ("f64", "f32", 0.1, Some(f64::from(0.1f32))),
        ];
        for (from, as_, v, want) in cases {
            assert_eq!(narrow(*v, from, as_), Some(*want), "{from} as {as_}: {v}");
        }
        assert_eq!(narrow(1.0, "f64", "u16"), None);
        // A vector reads by part, and never without one.
        let y = Read::of(&json!({"as": "f32", "part": "y"}), "vec2").expect("a read");
        assert_eq!(y.row(&[1.0, 2.5]), Some(2.5));
        assert_eq!(Read::of(&json!({"as": "f32"}), "vec2"), None);
        assert_eq!(Read::of(&json!({"as": "f32", "part": "x"}), "f64"), None);
    }

    /// A column of 200 rows where step 1 changes 100 single rows: the hand-over merges them into
    /// 64 ranges, and mapping from step 0 by them equals mapping from nothing; dropping a range
    /// leaves its row behind.
    #[test]
    fn a_forward_map_by_the_handed_ranges_equals_a_full_map() {
        let runs: Vec<Value> = (0..100).map(|i| json!([i * 2, [7]])).collect();
        let mut changed: Vec<Value> = (0..63).map(|i| json!([i * 2, i * 2 + 1])).collect();
        changed.push(json!([126, 199]));
        let column = |changed: Vec<Value>| {
            json!({"type": "i32", "count": 200, "every": 10, "linear": false, "as": "u16",
                   "steps": [{"step": 0, "changed": [[0, 200]], "values": [[0, vec![1; 200]]]},
                             {"step": 1, "changed": changed, "values": runs}]})
        };
        let whole = column(changed.clone());
        let full = map(&whole, &whole, 10, None, false).expect("a map");
        let before = map(&whole, &whole, 0, None, false).expect("a map");
        let forward = map(&whole, &whole, 10, Some(&before), false).expect("a map");
        assert_eq!(
            forward,
            Mapped {
                remaps: forward.remaps.clone(),
                ..full.clone()
            }
        );
        assert_eq!(
            (full.remaps.clone(), forward.remaps.clone()),
            (vec![(1, 200)], vec![(1, 63 + 73)])
        );
        changed.pop();
        let short = column(changed);
        let dropped = map(&short, &short, 10, Some(&before), false).expect("a map");
        assert_eq!((dropped.values[198], full.values[198]), (1.0, 7.0));
    }

    /// A linear array's row reads one step late, blended (Logic: interpolated writes): at step 1's
    /// first frame its value before step 1, halfway through it halfway to step 1's value; once
    /// step 2 starts, step 1's value, played or seeked.
    #[test]
    fn a_linear_row_blends_one_step_late() {
        let column = json!({"type": "f64", "count": 1, "every": 10, "linear": true, "as": "f64",
            "steps": [{"step": 1, "changed": [[0, 1]], "values": [[0, [8.0]]]}]});
        let at = |t: i64| map(&column, &column, t, None, false).expect("a map").values[0];
        assert_eq!((at(10), at(15), at(20)), (0.0, 4.0, 8.0));
        let mid = map(&column, &column, 15, None, false).expect("a map");
        let played = map(&column, &column, 20, Some(&mid), false).expect("a map");
        assert_eq!(played.values[0], 8.0);
    }

    /// #2035: a row the step's `cut` marks shows that step's value with no blend, seeked or
    /// played from the frame before, while an unmarked row of the same step still blends.
    #[test]
    fn a_cut_row_jumps_while_the_rest_blend() {
        let column = json!({"type": "f64", "count": 2, "every": 10, "linear": true, "as": "f64",
            "steps": [{"step": 0, "changed": [[0, 2]], "values": [[0, [19.9, 4.0]]]},
                      {"step": 1, "changed": [[0, 2]], "values": [[0, [0.0, 8.0]]], "cut": [[0, 1]]}]});
        let seeked = map(&column, &column, 15, None, false).expect("a map");
        assert_eq!(seeked.values, vec![0.0, 6.0]);
        let before = map(&column, &column, 9, None, false).expect("a map");
        let played = map(&column, &column, 15, Some(&before), false).expect("a map");
        assert_eq!(played.values, vec![0.0, 6.0]);
    }

    #[test]
    fn a_column_grows_by_no_byte_with_the_steps_of_its_array() {
        let entries = [SealedEntry {
            name: "logic.array".into(),
            registry: "column.source@1".into(),
            origin: "first_party",
            module: "logic".into(),
            pack: String::new(),
            value: json!({"form": "<logic>.<name>"}),
            since: String::new(),
            digest: String::new(),
            kit: Default::default(),
            twin: None,
            description: None,
        }];
        let read = |steps: i64| {
            let steps: Vec<Value> = (0..steps)
                .map(|k| json!({"step": k, "changed": [[0, 1]], "values": [[0, [5.0]]]}))
                .collect();
            let array =
                json!({"type": "f64", "count": 2, "every": 10, "linear": false, "steps": steps});
            let column = json!({"array": "road.speed", "as": "f32"});
            let mut doc = json!({"arrays": {"road.speed": array},
                "items": {"cars": {"kind": "marks@1", "params": {"columns": {"y": column}}}}});
            let written = doc["arrays"].clone();
            assert_eq!(view(&mut doc, &entries, 0), []);
            assert_eq!(doc["arrays"], written);
            let column = doc["items"]["cars"]["params"]["columns"]["y"].take();
            let shown = map(&column, array_of(Some(&written), &column)?, 0, None, false)?;
            Some((column, shown.values))
        };
        let (short, values) = read(2).expect("the column reads its array");
        assert_eq!(values, [5.0, 0.0]);
        assert_eq!(read(500), Some((short, values)));
    }

    #[test]
    fn what_begins_at_a_step_is_what_the_whole_pass_finds_there() {
        let step = |k: i64, runs: Value| json!({"step": k, "values": runs});
        let arrays = [
            json!([
                step(1, json!([[1, [9.0, null]], [2, [4.0]]])),
                step(2, json!([[0, [null, 2.0]]])),
                step(4, json!([[0, [null, null, null]]])),
                step(5, json!([[1, [3.0]]])),
                step(7, json!([[1, [null]]])),
            ]),
            json!([
                step(0, json!([[0, [null, 1.0, null]]])),
                step(3, json!([[2, [null]]]))
            ]),
            json!([step(HELD_ALWAYS, json!([[0, [null, 1.0, 2.0]]]))]),
            json!([]),
        ];
        for steps in arrays {
            let array = json!({"type": "f64", "count": 3, "every": 10, "steps": steps});
            for refused in [0.0, 9.0] {
                let hiding = |e: &[f64]| {
                    let refuses = !e[0].is_finite() || e[0] == refused;
                    refuses.then(|| if e[0].is_finite() { e[0] } else { -1.0 })
                };
                let all = excursions_by(&array, hiding);
                for t in 0..90 {
                    let there = all.iter().filter(|e| e.0 == t / 10).copied();
                    let there: Vec<_> = there.collect();
                    assert_eq!(begun_at(&array, t, hiding), there, "{array} at {t}");
                }
            }
        }
    }

    /// #537: a vec3 array read whole as f32 narrows every part; a row whose y is NaN hides, its
    /// excursion names the NaN, and the other row keeps all three parts. A mark set's column still
    /// can't read a vector without `part`.
    #[test]
    fn a_whole_read_hides_a_row_when_any_part_cannot_narrow() {
        let array = json!({"type": "vec3", "count": 2, "every": 10, "linear": false,
            "steps": [{"step": 0, "changed": [[0, 2]], "values": [[0, [[1.5, 2.1, 3.0], [4.0, null, 6.0]]]]}]});
        let column = json!({"array": "brain.ends", "as": "f32"});
        assert!(Read::of(&column, "vec3").is_none());
        let read = Read::whole(&column, "vec3").expect("a whole read");
        let m = mapped(&read, &array, 0, None).expect("a map");
        let f = |x: f64| f64::from(x as f32);
        assert_eq!(m.per, 3);
        assert_eq!(m.values, vec![1.5, f(2.1), 3.0, 0.0, 0.0, 0.0]);
        assert_eq!(m.hidden, vec![false, true]);
        let raised = excursions(&read, &array);
        assert_eq!(raised.len(), 1);
        assert_eq!((raised[0].0, raised[0].1), (0, 1));
        assert!(raised[0].2.is_nan());
    }
}
