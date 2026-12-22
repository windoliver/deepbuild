use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

pub const LAYOUT: &str = "geo.shapes@1";
pub const MAGIC: &[u8; 8] = b"GEOSHAP1";
pub const VERSION: u32 = 1;

const HEADER: usize = 64;
const KEPT: usize = 64;
const KEPT_BYTES: usize = 256 << 20;

#[derive(Clone, Debug, PartialEq)]
pub enum Cells {
    Numbers(Vec<f64>),
    Texts(Vec<String>),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Region {
    pub key: String,
    pub polygons: Vec<Vec<Vec<(u32, bool)>>>,
    pub rows: std::ops::Range<usize>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Line {
    pub key: String,
    pub arcs: Vec<(u32, bool)>,
    pub rows: std::ops::Range<usize>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shapes {
    pub arcs: Vec<std::ops::Range<usize>>,
    pub points: Vec<[f64; 2]>,
    pub regions: Vec<Region>,
    pub periods: Vec<[f64; 2]>,
    pub columns: Vec<(String, Cells)>,
    pub sides: Vec<Vec<u32>>,
    pub lines: Vec<Line>,
    pub line_columns: Vec<(String, Cells)>,
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn section(&mut self, what: &str, len: usize) -> Result<&'a [u8], String> {
        let from = self.at.next_multiple_of(8);
        let end = from.checked_add(len).filter(|e| *e <= self.bytes.len());
        let end =
            end.ok_or_else(|| format!("its {what} run past its {} bytes", self.bytes.len()))?;
        self.at = end;
        Ok(&self.bytes[from..end])
    }

    fn words(&mut self, what: &str, n: usize) -> Result<Vec<u32>, String> {
        let bytes = self.section(what, n.saturating_mul(4))?;
        Ok(words(bytes))
    }

    fn starts(&mut self, what: &str, n: usize, end: usize) -> Result<Vec<usize>, String> {
        let starts: Vec<usize> = self
            .words(what, n.saturating_add(1))?
            .into_iter()
            .map(|w| w as usize)
            .collect();
        let rises = starts.windows(2).all(|w| w[0] <= w[1]);
        if starts.first() != Some(&0) || starts.last() != Some(&end) || !rises {
            return Err(format!("its {what} don't rise from 0 to {end}"));
        }
        Ok(starts)
    }

    fn numbers(&mut self, what: &str, n: usize) -> Result<Vec<f64>, String> {
        Ok(doubles(self.section(what, n.saturating_mul(8))?))
    }
}

fn words(bytes: &[u8]) -> Vec<u32> {
    let (held, _) = bytes.as_chunks();
    held.iter().map(|c| u32::from_le_bytes(*c)).collect()
}

fn doubles(bytes: &[u8]) -> Vec<f64> {
    let (held, _) = bytes.as_chunks();
    held.iter().map(|c| f64::from_le_bytes(*c)).collect()
}

fn pairs(v: &[f64]) -> Vec<[f64; 2]> {
    v.as_chunks().0.to_vec()
}

fn span(text: &[u8], from: usize, len: usize) -> Result<String, String> {
    from.checked_add(len)
        .and_then(|end| text.get(from..end))
        .and_then(|b| std::str::from_utf8(b).ok())
        .map(deep_canvas::canon::nfc)
        .ok_or_else(|| format!("its text at byte {from} isn't {len} bytes of UTF-8"))
}

fn wide(ty: u32) -> usize {
    match ty {
        0 | 3 | 4 => 8,
        5 => 1,
        _ => 4,
    }
}

fn cells(bytes: &[u8], ty: u32, text: &[u8]) -> Result<Cells, String> {
    let w = words(bytes);
    Ok(match ty {
        0 => Cells::Numbers(doubles(bytes)),
        1 => Cells::Numbers(w.iter().map(|b| f64::from(f32::from_bits(*b))).collect()),
        2 => Cells::Numbers(w.iter().map(|b| f64::from(*b as i32)).collect()),
        4 => Cells::Numbers(
            (bytes.as_chunks::<8>().0.iter())
                .map(|c| i64::from_le_bytes(*c) as f64)
                .collect(),
        ),
        5 => Cells::Numbers(bytes.iter().map(|b| f64::from(u8::from(*b != 0))).collect()),
        3 => Cells::Texts(
            (w.as_chunks::<2>().0.iter())
                .map(|c| span(text, c[0] as usize, c[1] as usize))
                .collect::<Result<_, _>>()?,
        ),
        _ => return Err(format!("a column of type {ty}, which names none")),
    })
}

impl Shapes {
    pub fn decode(bytes: &[u8]) -> Result<Shapes, String> {
        let head = bytes.get(..HEADER).ok_or("it ends inside its header")?;
        if &head[..8] != MAGIC {
            return Err(format!("it doesn't start with {LAYOUT}'s mark"));
        }
        let h = words(&head[8..HEADER]);
        if h[0] != VERSION {
            return Err(format!("it is version {}, not {VERSION}", h[0]));
        }
        let [arcs, points, regions, polygons, rings, refs, rows, columns, text_len, lines, line_refs, line_rows] =
            [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(|i| h[i] as usize);
        let mut r = Reader { bytes, at: HEADER };
        let arc_start = r.starts("arc starts", arcs, points)?;
        let points = pairs(&r.numbers("points", points.saturating_mul(2))?);
        let region_polygon = r.starts("region polygons", regions, polygons)?;
        let polygon_ring = r.starts("polygon rings", polygons, rings)?;
        let ring_ref = r.starts("ring references", rings, refs)?;
        let refs: Vec<i32> = (r.words("arc references", refs)?.into_iter())
            .map(|w| w as i32)
            .collect();
        let region_key = r.words("region keys", regions.saturating_add(1))?;
        let region_row = r.starts("region rows", regions, rows)?;
        let periods = pairs(&r.numbers("periods", rows.saturating_mul(2))?);
        let heads = r.words("columns", columns.saturating_mul(4))?;
        let mut values = Vec::with_capacity(columns);
        for c in heads.as_chunks::<4>().0 {
            r.at = c[3] as usize;
            values.push(r.section("column values", rows.saturating_mul(wide(c[2])))?);
        }
        let text = r.section("text", text_len)?;
        let named = |c: &[u32]| span(text, c[0] as usize, c[1] as usize);
        let columns = (heads.as_chunks::<4>().0.iter().zip(values))
            .map(|(c, v)| Ok((named(c)?, cells(v, c[2], text)?)))
            .collect::<Result<Vec<_>, String>>()?;
        let mut out = Shapes {
            arcs: arc_start.windows(2).map(|w| w[0]..w[1]).collect(),
            points,
            regions: Vec::with_capacity(regions),
            periods,
            columns,
            sides: vec![Vec::new(); arcs],
            lines: Vec::with_capacity(lines),
            line_columns: Vec::new(),
        };
        if lines > 0 {
            let line_arc = r.starts("line arcs", lines, line_refs)?;
            let line_ref = r.words("line references", line_refs)?;
            let line_key = r.words("line keys", lines.saturating_mul(2))?;
            let line_row = r.starts("line rows", lines, line_rows)?;
            r.section("line periods", line_rows.saturating_mul(16))?;
            for (k, c) in heads.as_chunks::<4>().0.iter().enumerate() {
                let held = r.section("line values", line_rows.saturating_mul(wide(c[2])))?;
                (out.line_columns).push((out.columns[k].0.clone(), cells(held, c[2], text)?));
            }
            for (l, key) in line_key.as_chunks::<2>().0.iter().enumerate() {
                let refs: Vec<i32> = (line_ref[line_arc[l]..line_arc[l + 1]].iter())
                    .map(|w| *w as i32)
                    .collect();
                let key = named(key)?;
                let arcs = out.arcs_of(&format!("line `{key}`"), &refs)?;
                out.lines.push(Line {
                    key,
                    arcs,
                    rows: line_row[l]..line_row[l + 1],
                });
            }
        }
        let mut taken: BTreeMap<String, Vec<[f64; 2]>> = BTreeMap::new();
        for g in 0..regions {
            let (from, to) = (region_key[g] as usize, region_key[g + 1] as usize);
            let key = span(text, from, to.saturating_sub(from))?;
            let rows = region_row[g]..region_row[g + 1];
            let spans = taken.entry(key.clone()).or_default();
            let till = |p: &[f64; 2]| if p[1].is_nan() { f64::INFINITY } else { p[1] };
            let meet = |a: &[f64; 2], b: &[f64; 2]| a[0] < till(b) && b[0] < till(a);
            if (out.periods[rows.clone()].iter()).any(|p| spans.iter().any(|s| meet(p, s))) {
                return Err(format!("two regions have the key `{key}` in one period"));
            }
            spans.extend(&out.periods[rows.clone()]);
            if !out.periods[rows.clone()]
                .windows(2)
                .all(|w| w[0][0] < w[1][0])
            {
                return Err(format!("`{key}`'s periods don't run in order of `from`"));
            }
            let mut held = Vec::new();
            for y in region_polygon[g]..region_polygon[g + 1] {
                let mut polygon = Vec::new();
                for q in polygon_ring[y]..polygon_ring[y + 1] {
                    let ring = out.ring(&key, &refs[ring_ref[q]..ring_ref[q + 1]])?;
                    for (arc, _) in &ring {
                        let sides = &mut out.sides[*arc as usize];
                        if !sides.contains(&(g as u32)) {
                            sides.push(g as u32);
                        }
                    }
                    polygon.push(ring);
                }
                held.push(polygon);
            }
            out.regions.push(Region {
                key,
                polygons: held,
                rows,
            });
        }
        out.placed_on_the_sphere()?;
        Ok(out)
    }

    fn placed_on_the_sphere(&self) -> Result<(), String> {
        let holds = |p: &[f64; 2]| p[0].is_finite() && (-90.0..=90.0).contains(&p[1]);
        match self.points.iter().position(|p| !holds(p)) {
            Some(i) => Err(format!("its point {i} is no longitude and latitude")),
            None => match self.arcs.iter().position(|a| a.len() < 2) {
                Some(i) => Err(format!("its arc {i} has no two ends")),
                None => Ok(()),
            },
        }
    }

    fn arcs_of(&self, what: &str, refs: &[i32]) -> Result<Vec<(u32, bool)>, String> {
        let held: Vec<(u32, bool)> = refs
            .iter()
            .map(|r| (r.unsigned_abs().wrapping_sub(1), *r > 0))
            .collect();
        if held.iter().any(|(a, _)| *a as usize >= self.arcs.len()) {
            return Err(format!("{what} names an arc it lacks"));
        }
        Ok(held)
    }

    fn ring(&self, key: &str, refs: &[i32]) -> Result<Vec<(u32, bool)>, String> {
        let ring = self.arcs_of(&format!("a ring of `{key}`"), refs)?;
        let closes = (0..ring.len()).all(|i| {
            let (_, end) = self.ends(ring[i]);
            let (start, _) = self.ends(ring[(i + 1) % ring.len()]);
            end == start
        });
        if ring.is_empty() || !closes {
            return Err(format!("a ring of `{key}` doesn't close on itself"));
        }
        Ok(ring)
    }

    pub fn along(&self, (arc, forward): (u32, bool)) -> Vec<[f64; 2]> {
        let mut run = self.points[self.arcs[arc as usize].clone()].to_vec();
        if !forward {
            run.reverse();
        }
        run
    }

    fn ends(&self, (arc, forward): (u32, bool)) -> (Option<[f64; 2]>, Option<[f64; 2]>) {
        let run = &self.points[self.arcs[arc as usize].clone()];
        let (a, b) = (run.first().copied(), run.last().copied());
        if forward {
            (a, b)
        } else {
            (b, a)
        }
    }

    pub fn region(&self, key: &str) -> Option<usize> {
        self.regions.iter().position(|r| r.key == key)
    }
}

// cache: entries 64 shape assets, bytes 256 MiB of their files
static DECODED: Mutex<Vec<(String, usize, Arc<Shapes>)>> = Mutex::new(Vec::new());

pub fn keep(sha: &str, bytes: &[u8]) -> Result<Arc<Shapes>, String> {
    if let Some(found) = kept(sha) {
        return Ok(found);
    }
    let shapes = Arc::new(Shapes::decode(bytes)?);
    if bytes.len() > KEPT_BYTES {
        return Err(format!("it is {} bytes, past {KEPT_BYTES}", bytes.len()));
    }
    let mut decoded = DECODED.lock().unwrap_or_else(|e| e.into_inner());
    decoded.insert(0, (sha.to_string(), bytes.len(), shapes.clone()));
    let mut held = 0;
    decoded.retain(|(_, size, _)| {
        held += size;
        held <= KEPT_BYTES
    });
    decoded.truncate(KEPT);
    Ok(shapes)
}

fn kept(sha: &str) -> Option<Arc<Shapes>> {
    let mut decoded = DECODED.lock().unwrap_or_else(|e| e.into_inner());
    let i = decoded.iter().position(|(s, ..)| s == sha)?;
    decoded[..=i].rotate_right(1);
    Some(decoded[0].2.clone())
}

pub fn read(sha: &str) -> Result<Arc<Shapes>, String> {
    kept(sha).ok_or_else(|| "its host hasn't loaded them".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROADS: &[u8] = include_bytes!("../../../packages/jobs/import/fixtures/geo/roads.shapes");

    #[test]
    fn a_file_the_importer_wrote_gives_its_lines_each_way_with_their_columns() {
        let shapes = Shapes::decode(ROADS).expect("the importer's own file");
        let drawn: Vec<(&str, Vec<Vec<[f64; 2]>>)> = (shapes.lines.iter())
            .map(|l| {
                let parts = l.arcs.iter().map(|a| shapes.along(*a)).collect();
                (l.key.as_str(), parts)
            })
            .collect();
        let bend = vec![[0.0, 0.0], [1.0, 1.0], [2.0, 1.0]];
        let parted = [[[2.0, 1.0], [3.0, 0.0]], [[2.0, 1.0], [2.0, 2.0]]];
        assert_eq!(
            drawn,
            [
                ("R1", vec![bend.clone()]),
                ("R2", parted.map(|p| p.to_vec()).to_vec())
            ]
        );
        let (arc, forward) = shapes.lines[0].arcs[0];
        let back: Vec<[f64; 2]> = bend.into_iter().rev().collect();
        assert_eq!(shapes.along((arc, !forward)), back);
        let column = |name: &str| {
            let held = shapes.line_columns.iter().find(|c| c.0 == name);
            held.map(|c| c.1.clone())
        };
        let codes = ["R1", "R2"].map(str::to_string).to_vec();
        assert_eq!(column("code"), Some(Cells::Texts(codes)));
        assert_eq!(column("lanes"), Some(Cells::Numbers(vec![2.0, 1.0])));
    }
}
