//! #4372, #3903: a record's arrays read as binary columns. Each write borrows its runs from the
//! bake's ranges, and its owned bake keeps the bytes the module wrote, so a host hands a view its
//! columns with no value built per element.

use std::collections::BTreeMap;

use deep_canvas::columns::baked::{Baked, BakedStep, Elem};

use super::{handed, runs_of, Range};
use crate::piece::{Item, Piece, Ty};
use crate::world::Record;

pub fn elem(ty: Ty) -> Elem {
    match ty {
        Ty::Bool => Elem::Bool,
        Ty::I32 => Elem::I32,
        Ty::F64 => Elem::F64,
        Ty::Vec2 => Elem::Vec2,
        Ty::Vec3 => Elem::Vec3,
        Ty::Quat => Elem::Quat,
    }
}

/// One array a piece's item writes, as the bake keeps it: its form, shape and runs, each step's
/// in step order.
pub struct Written<'a> {
    pub form: String,
    pub elem: Elem,
    pub count: u32,
    pub every: i64,
    pub linear: bool,
    ranges: Vec<&'a Range>,
    cut: Option<Vec<&'a Range>>,
}

/// Every array of `piece` the record holds, by item and then by write, each item's preview
/// arrays after its writes with no steps (Logic: preview).
pub fn written<'a>(rec: &'a Record, piece: &Piece) -> Vec<Written<'a>> {
    let mut out: Vec<Written<'a>> = Vec::new();
    for item in &piece.items {
        let list = rec.ranges.get(&item.id).map_or(&[][..], Vec::as_slice);
        for (j, w) in item.writes.iter().enumerate() {
            let of = |k: usize| list.iter().filter(move |r| r.write as usize == k);
            let cut = (w.cut.as_ref())
                .and_then(|c| item.writes.iter().position(|x| &x.name == c))
                .map(|c| {
                    let mut cuts: Vec<&Range> = of(c).collect();
                    cuts.sort_by_key(|r| r.step);
                    cuts
                });
            out.push(Written {
                form: format!("{}.{}", item.id, w.name),
                elem: elem(w.ty),
                count: w.count,
                every: item.step,
                linear: w.linear,
                ranges: of(j).collect(),
                cut,
            });
        }
        out.extend(previews(item));
    }
    out
}

fn previews<'a>(item: &Item) -> impl Iterator<Item = Written<'a>> + '_ {
    (item.preview.iter().flat_map(|p| &p.writes)).map(|w| Written {
        form: format!("{}.preview.{}", item.id, w.name),
        elem: elem(w.ty),
        count: w.count,
        every: item.step,
        linear: false,
        ranges: Vec::new(),
        cut: None,
    })
}

impl Written<'_> {
    /// The write as the core's column view reads it: each step that changed it, ascending, with
    /// the index ranges the logic module hands the view ([`handed`]) and the runs it wrote; a
    /// linear write with a cut also has the runs of the elements its cut left true that step.
    pub fn baked(&self) -> Baked {
        let mut steps: BTreeMap<i64, BakedStep> = BTreeMap::new();
        let mut spans: BTreeMap<i64, Vec<[u64; 2]>> = BTreeMap::new();
        for r in &self.ranges {
            let span = [u64::from(r.start), u64::from(r.end)];
            spans.entry(r.step).or_default().push(span);
            let row = steps.entry(r.step).or_default();
            row.step = r.step;
            row.runs.push((r.start, r.bytes.clone()));
        }
        let mut cuts = self.cut.iter().flatten().peekable();
        let mut now = vec![false; self.count as usize];
        for (k, row) in &mut steps {
            row.changed = handed(&spans[k]);
            while let Some(r) = cuts.next_if(|r| r.step <= *k) {
                for (i, b) in r.bytes.chunks(4).enumerate() {
                    now[r.start as usize + i] = b != [0; 4];
                }
            }
            if self.cut.is_some() {
                row.cut = runs_of(&now);
            }
        }
        Baked {
            elem: self.elem,
            count: self.count as usize,
            every: self.every,
            linear: self.linear,
            steps: steps.into_values().collect(),
        }
    }
}
