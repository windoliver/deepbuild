use std::collections::BTreeMap;

use deep_canvas::columns::baked::{Baked, BakedStep, Elem};

use super::{handed, runs_of, Player, Range};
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

pub struct Written<'a> {
    pub form: String,
    pub elem: Elem,
    pub count: u32,
    pub every: i64,
    pub linear: bool,
    ranges: Vec<&'a Range>,
    cut: Option<Vec<&'a Range>>,
}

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

pub fn written_at(rec: &Record, piece: &Piece, k: i64) -> Vec<(String, Baked)> {
    let mut out = Vec::new();
    for item in &piece.items {
        let region = Player::new(rec, item).at(k).map(<[u8]>::to_vec);
        let bytes = |name: &str| {
            let e = item.write(name)?;
            let (at, end) = (e.offset as usize, (e.offset + e.size) as usize);
            Some(
                region
                    .as_ref()
                    .map_or_else(|| vec![0; end - at], |r| r[at..end].to_vec()),
            )
        };
        for w in &item.writes {
            let cut = (w.cut.as_deref()).and_then(bytes).map(|c| {
                let marks: Vec<bool> = c.chunks(4).map(|b| b != [0; 4]).collect();
                runs_of(&marks)
            });
            let row = BakedStep {
                step: k,
                changed: vec![[0, u64::from(w.count)]],
                cut: cut.unwrap_or_default(),
                runs: vec![(0, bytes(&w.name).expect("a write entry"))],
            };
            let baked = Baked {
                elem: elem(w.ty),
                count: w.count as usize,
                every: item.step,
                linear: w.linear,
                steps: vec![row],
            };
            out.push((format!("{}.{}", item.id, w.name), baked));
        }
        out.extend(previews(item).map(|w| (w.form.clone(), w.baked())));
    }
    out
}

pub fn shown<'a>(
    piece: &Piece,
    lives: impl Iterator<Item = (i64, &'a [u8], &'a [u8])>,
    t: i64,
) -> Vec<(String, Baked)> {
    let mut out = Vec::new();
    for (item, (last, prev, arrays)) in piece.items.iter().zip(lives) {
        let k = t.div_euclid(item.step.max(1));
        let late = t - last * item.step < item.step && !prev.is_empty() && last > 0;
        for w in &item.writes {
            let Some(e) = item.write(&w.name) else {
                continue;
            };
            let from = if w.linear && late { prev } else { arrays };
            let bytes = from[e.offset as usize..(e.offset + e.size) as usize].to_vec();
            let row = BakedStep {
                step: k,
                changed: vec![[0, u64::from(w.count)]],
                cut: Vec::new(),
                runs: vec![(0, bytes)],
            };
            let baked = Baked {
                elem: elem(w.ty),
                count: w.count as usize,
                every: item.step,
                linear: false,
                steps: vec![row],
            };
            out.push((format!("{}.{}", item.id, w.name), baked));
        }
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
