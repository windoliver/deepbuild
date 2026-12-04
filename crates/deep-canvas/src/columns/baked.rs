//! #4372, #3903: a logic array as binary columns (canvas primitives: Array and table: column
//! view). Each step's runs keep the bytes the logic module wrote, little-endian, an element at
//! a time; a reader folds them at a frame's t through the same view a JSON array takes, and the
//! JSON form is written only where a reply or a document still carries one.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

/// A logic array's element type and its bytes: bool and i32 as 4, f64 and each vector
/// component as 8.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Elem {
    Bool,
    I32,
    F64,
    Vec2,
    Vec3,
    Quat,
}

impl Elem {
    pub fn name(self) -> &'static str {
        match self {
            Elem::Bool => "bool",
            Elem::I32 => "i32",
            Elem::F64 => "f64",
            Elem::Vec2 => "vec2",
            Elem::Vec3 => "vec3",
            Elem::Quat => "quat",
        }
    }

    pub fn size(self) -> usize {
        match self {
            Elem::Bool | Elem::I32 => 4,
            Elem::F64 => 8,
            Elem::Vec2 => 16,
            Elem::Vec3 => 24,
            Elem::Quat => 32,
        }
    }

    pub fn width(self) -> usize {
        match self {
            Elem::Bool | Elem::I32 | Elem::F64 => 1,
            Elem::Vec2 => 2,
            Elem::Vec3 => 3,
            Elem::Quat => 4,
        }
    }

    fn component(b: &[u8], i: usize) -> f64 {
        f64::from_le_bytes(b[8 * i..8 * i + 8].try_into().expect("8 bytes"))
    }

    fn word(b: &[u8]) -> [u8; 4] {
        b[..4].try_into().expect("4 bytes")
    }

    /// An element's numbers as the JSON form reads them back: a bool as 0 or 1, and a NaN or
    /// an infinity, which JSON writes as null, as NaN.
    pub fn numbers(self, b: &[u8], out: &mut [f64]) {
        match self {
            Elem::Bool => out[0] = f64::from(u8::from(u32::from_le_bytes(Elem::word(b)) != 0)),
            Elem::I32 => out[0] = f64::from(i32::from_le_bytes(Elem::word(b))),
            _ => {
                for (i, o) in out.iter_mut().enumerate().take(self.width()) {
                    let v = Elem::component(b, i);
                    *o = if v.is_finite() { v } else { f64::NAN };
                }
            }
        }
    }

    fn value(self, b: &[u8]) -> Value {
        let f = |i: usize| Elem::component(b, i);
        match self {
            Elem::Bool => json!(u32::from_le_bytes(Elem::word(b)) != 0),
            Elem::I32 => json!(i32::from_le_bytes(Elem::word(b))),
            Elem::F64 => json!(f(0)),
            Elem::Vec2 => json!([f(0), f(1)]),
            Elem::Vec3 => json!([f(0), f(1), f(2)]),
            Elem::Quat => json!([f(0), f(1), f(2), f(3)]),
        }
    }
}

/// A run of elements a step wrote, borrowed: its first element and their bytes.
#[derive(Clone, Copy, Debug)]
pub struct ColumnSlice<'a> {
    pub elem: Elem,
    pub start: u32,
    pub bytes: &'a [u8],
}

impl<'a> ColumnSlice<'a> {
    pub fn elements(&self) -> impl Iterator<Item = (usize, &'a [u8])> + '_ {
        let start = self.start as usize;
        let size = self.elem.size();
        self.bytes
            .chunks_exact(size)
            .enumerate()
            .map(move |(j, b)| (start + j, b))
    }
}

/// One step of a baked array: the index ranges it hands the view, the runs its cut left true
/// (#2035), and the runs it wrote.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct BakedStep {
    pub step: i64,
    pub changed: Vec<[u64; 2]>,
    pub cut: Vec<[u64; 2]>,
    pub runs: Vec<(u32, Vec<u8>)>,
}

/// A logic array as the host bakes it, by step, its values the module's bytes.
#[derive(Clone, Debug, PartialEq)]
pub struct Baked {
    pub elem: Elem,
    pub count: usize,
    pub every: i64,
    pub linear: bool,
    pub steps: Vec<BakedStep>,
}

/// The baked arrays a frame reads, by form (`<logic>.<name>`).
pub type Arrays = BTreeMap<String, Baked>;

impl Baked {
    pub fn slices(&self, i: usize) -> impl Iterator<Item = ColumnSlice<'_>> {
        let elem = self.elem;
        (self.steps.get(i).into_iter())
            .flat_map(|s| &s.runs)
            .map(move |(start, bytes)| ColumnSlice {
                elem,
                start: *start,
                bytes,
            })
    }

    /// The array in the document's JSON form, `{type, count, every, linear, steps}`, each step
    /// `{step, changed, values: [[start, [values]]]}` and its `cut` where it marks any.
    pub fn to_json(&self) -> Value {
        let steps: Vec<Value> = (0..self.steps.len())
            .map(|i| {
                let s = &self.steps[i];
                let values: Vec<Value> = self
                    .slices(i)
                    .map(|c| {
                        let list: Vec<Value> =
                            c.elements().map(|(_, b)| self.elem.value(b)).collect();
                        json!([c.start, list])
                    })
                    .collect();
                let mut row = json!({"step": s.step, "changed": s.changed, "values": values});
                if !s.cut.is_empty() {
                    row["cut"] = json!(s.cut);
                }
                row
            })
            .collect();
        json!({"type": self.elem.name(), "count": self.count, "every": self.every,
               "linear": self.linear, "steps": steps})
    }
}

type Each<'e> = dyn FnMut(usize, &dyn Fn(&mut [f64])) + 'e;

/// A baked array as the column view folds it, in the JSON form or as binary columns.
pub trait Steps {
    /// Its element type's name, row count, step length and whether it is linear.
    fn shape(&self) -> Option<(&str, usize, i64, bool)>;
    fn steps(&self) -> usize;
    fn step(&self, i: usize) -> Option<i64>;
    /// The rows step `i` hands over, or with `cut` those its cut marks.
    fn rows(&self, i: usize, cut: bool, into: &mut BTreeSet<usize>);
    /// Each element step `i` wrote: its row and what writes its numbers.
    fn elements(&self, i: usize, each: &mut Each<'_>);
}

impl Steps for Value {
    fn shape(&self) -> Option<(&str, usize, i64, bool)> {
        self["steps"].as_array()?;
        Some((
            self["type"].as_str()?,
            self["count"].as_u64()? as usize,
            self["every"].as_i64()?,
            self["linear"].as_bool() == Some(true),
        ))
    }

    fn steps(&self) -> usize {
        self["steps"].as_array().map_or(0, Vec::len)
    }

    fn step(&self, i: usize) -> Option<i64> {
        self["steps"][i]["step"].as_i64()
    }

    fn rows(&self, i: usize, cut: bool, into: &mut BTreeSet<usize>) {
        let field = if cut { "cut" } else { "changed" };
        super::rows_of(&self["steps"][i][field], into);
    }

    fn elements(&self, i: usize, each: &mut Each<'_>) {
        for run in self["steps"][i]["values"].as_array().into_iter().flatten() {
            let start = run[0].as_u64().unwrap_or(0) as usize;
            for (j, v) in run[1].as_array().into_iter().flatten().enumerate() {
                each(start + j, &|out| super::numbers(v, out));
            }
        }
    }
}

impl Steps for Baked {
    fn shape(&self) -> Option<(&str, usize, i64, bool)> {
        Some((self.elem.name(), self.count, self.every, self.linear))
    }

    fn steps(&self) -> usize {
        self.steps.len()
    }

    fn step(&self, i: usize) -> Option<i64> {
        self.steps.get(i).map(|s| s.step)
    }

    fn rows(&self, i: usize, cut: bool, into: &mut BTreeSet<usize>) {
        let Some(s) = self.steps.get(i) else {
            return;
        };
        for [a, b] in if cut { &s.cut } else { &s.changed } {
            into.extend(*a as usize..*b as usize);
        }
    }

    fn elements(&self, i: usize, each: &mut Each<'_>) {
        for slice in self.slices(i) {
            for (row, b) in slice.elements() {
                each(row, &|out| slice.elem.numbers(b, out));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bytes(xs: &[f64]) -> Vec<u8> {
        xs.iter().flat_map(|x| x.to_le_bytes()).collect()
    }

    fn vec3() -> Baked {
        Baked {
            elem: Elem::Vec3,
            count: 3,
            every: 10,
            linear: false,
            steps: vec![
                BakedStep {
                    step: 0,
                    changed: vec![[0, 3]],
                    cut: Vec::new(),
                    runs: vec![(
                        0,
                        bytes(&[1.0, 2.0, 3.0, f64::INFINITY, 0.0, -0.0, 7.0, 8.0, 9.0]),
                    )],
                },
                BakedStep {
                    step: 2,
                    changed: vec![[1, 2]],
                    cut: Vec::new(),
                    runs: vec![(1, bytes(&[4.0, 5.0, 6.0]))],
                },
            ],
        }
    }

    #[test]
    fn binary_columns_fold_as_their_json_form_does() {
        let baked = vec3();
        let json = baked.to_json();
        let read = super::super::Read::whole(&json!({"as": "f64"}), "vec3").expect("a read");
        for t in [0, 9, 10, 20, 35] {
            let typed = super::super::mapped(&read, &baked, t, None);
            let from_json = super::super::mapped(&read, &json, t, None);
            assert_eq!(format!("{typed:?}"), format!("{from_json:?}"), "t = {t}");
        }
        let at_zero = super::super::mapped(&read, &baked, 0, None).expect("mapped");
        assert_eq!(at_zero.hidden, [false, true, false]);
        let later = super::super::mapped(&read, &baked, 25, Some(&at_zero)).expect("mapped");
        assert_eq!(&later.values[3..6], &[4.0, 5.0, 6.0]);
        assert_eq!(later.remaps, [(1, 0), (2, 1)]);
    }

    #[test]
    fn the_json_form_writes_what_the_bake_holds() {
        let json = vec3().to_json();
        assert_eq!(
            json["steps"][0]["values"][0][1][1],
            json!([null, 0.0, -0.0])
        );
        assert_eq!(json["steps"][1]["values"], json!([[1, [[4.0, 5.0, 6.0]]]]));
        assert!(json["steps"][0].get("cut").is_none());
    }
}
