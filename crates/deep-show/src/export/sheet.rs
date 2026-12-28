use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::document::hidden;
use deep_canvas::refs::{kind, refs, Name};
use deep_canvas::registry::Sealed;
use deep_canvas::schedule::core_ops::Transform;
use deep_canvas::schedule::{default_view, Scheduler, Session as DocSession};
use deep_canvas::time as clock;
use deep_canvas_export::sheet::{self as layout, Grid, Options, Pivot};
use deep_canvas_marks::print::Indexed;
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use super::{hex, Guard, Job};
use crate::hub::Hub;
use crate::played::{at, hold_visible};
use crate::query::evaluated_items;

struct Drawn {
    size: [u32; 2],
    rgba: Vec<Vec<u8>>,
    light: Option<Vec<Vec<u8>>>,
    bounds: Vec<Option<Rect>>,
    per_unit: [f64; 2],
}

type Rect = [i64; 4];
type Cell = (Vec<u8>, [u32; 2]);

fn covered(rgba: &[u8], size: [u32; 2]) -> Option<Rect> {
    let mut b: Option<Rect> = None;
    let w = i64::from(size[0]);
    for (k, px) in rgba.as_chunks::<4>().0.iter().enumerate() {
        if px[3] == 0 {
            continue;
        }
        let (x, y) = (k as i64 % w, k as i64 / w);
        b = Some(match b {
            None => [x, y, x + 1, y + 1],
            Some([x0, y0, x1, y1]) => [x0.min(x), y0.min(y), x1.max(x + 1), y1.max(y + 1)],
        });
    }
    b
}

fn union(a: Option<Rect>, b: Option<Rect>) -> Option<Rect> {
    match (a, b) {
        (Some(a), Some(b)) => Some([
            a[0].min(b[0]),
            a[1].min(b[1]),
            a[2].max(b[2]),
            a[3].max(b[3]),
        ]),
        (a, b) => a.or(b),
    }
}

fn cut(rgba: &[u8], size: [u32; 2], from: [i64; 2], cell: [u32; 2]) -> Vec<u8> {
    let mut out = vec![0u8; (cell[0] * cell[1] * 4) as usize];
    for y in 0..cell[1] {
        let sy = from[1] + i64::from(y);
        if sy < 0 || sy >= i64::from(size[1]) {
            continue;
        }
        for x in 0..cell[0] {
            let sx = from[0] + i64::from(x);
            if sx < 0 || sx >= i64::from(size[0]) {
                continue;
            }
            let s = ((sy as u32 * size[0] + sx as u32) * 4) as usize;
            let d = ((y * cell[0] + x) * 4) as usize;
            out[d..d + 4].copy_from_slice(&rgba[s..s + 4]);
        }
    }
    out
}

fn paste(page: &mut [u8], width: u32, at: [u32; 2], cell: &[u8], size: [u32; 2]) {
    for y in 0..size[1] {
        let d = (((at[1] + y) * width + at[0]) * 4) as usize;
        let s = (y * size[0] * 4) as usize;
        page[d..d + (size[0] * 4) as usize].copy_from_slice(&cell[s..s + (size[0] * 4) as usize]);
    }
}

fn above<'a>(doc: &'a Value, item: &str) -> Vec<&'a str> {
    let items = doc.get("items").and_then(Value::as_object);
    let parent = |id: &str| {
        let parent = items?.get(id)?.get("parent")?.as_str()?;
        items?.contains_key(parent).then_some(parent)
    };
    let chain = std::iter::successors(parent(item), |at| parent(at));
    chain.take(items.map_or(0, Map::len)).collect()
}

fn up<'a>(doc: &'a Value, item: &'a str) -> impl Iterator<Item = &'a str> {
    std::iter::once(item).chain(above(doc, item))
}

fn written<'a>(doc: &'a Value, row: &'a str) -> Option<&'a str> {
    let (section, id) = row.split_once('/')?;
    let aim = match section {
        "items" => return Some(id),
        "constraints" => "owner",
        "channels" | "drivers" => "target",
        _ => return None,
    };
    let path = doc[section][id][aim].as_str()?.trim_start_matches('/');
    let path = path.strip_prefix("items/").unwrap_or(path);
    path.split(['/', '#']).next()
}

struct Alone {
    doc: Value,
    hiding: Vec<String>,
}

fn alone(doc: &Value, item: Option<&str>, start: i64, sealed: &Sealed) -> Result<Alone, Value> {
    let mut out = doc.clone();
    let Some(item) = item else {
        return Ok(Alone {
            doc: out,
            hiding: Vec::new(),
        });
    };
    let items = doc.get("items").and_then(Value::as_object);
    let Some(items) = items.filter(|items| items.contains_key(item)) else {
        return Err(json!({"code": "unknown_item", "path": "sheet/item", "item": item}));
    };
    let parents = above(doc, item);
    let camera = doc.get("camera").and_then(Value::as_str);
    let own = |id: &str| camera == Some(id) || up(doc, id).any(|at| at == item);
    let drawn = |id: &str| own(id) || parents.contains(&id);
    let masks = |id: &str| items[id]["kind"] == "mask@1";
    let ids = || items.keys().map(String::as_str);
    let used = |id: &&str| camera == Some(*id) || items[*id]["kind"] == "scale@1";
    let used = ids().filter(used).flat_map(|id| up(doc, id));
    let mut kept: BTreeSet<&str> = ids().filter(|id| drawn(id)).chain(used).collect();
    let named = refs(doc, sealed);
    let (mut names, mut holds) = (BTreeMap::new(), BTreeMap::new());
    for of in &named {
        let (Some(by), Name::Item(id)) = (written(doc, &of.row), &of.name) else {
            continue;
        };
        let (from, to, all) = match of.kind {
            kind::MATERIAL => continue,
            kind::PARENT => (id.as_str(), by, &mut holds),
            _ => (by, id.as_str(), &mut names),
        };
        all.entry(from).or_insert_with(Vec::new).push(to);
    }
    for id in ids().filter(|id| masks(id)) {
        let shape = items[id]["params"]["shape"].as_str();
        names.entry(id).or_default().extend(shape);
    }
    let other = |id: &&str| items.contains_key(*id) && !drawn(id);
    let row = |id: &&str| items[*id]["params"]["layout"].is_string();
    let row = parents.iter().copied().rfind(row);
    let mut whole = BTreeSet::new();
    let mut read: Vec<&str> = kept.iter().copied().collect();
    while let Some(id) = read.pop() {
        let named = names.get(id).into_iter().flatten();
        let groups = named.filter_map(|id| up(doc, id).take_while(other).last());
        let mut held: Vec<&str> = groups.collect();
        if !held.is_empty() {
            held.extend(row);
        }
        while let Some(id) = held.pop() {
            if whole.insert(id) {
                held.extend(holds.get(id).into_iter().flatten());
                read.extend(kept.insert(id).then_some(id));
            }
        }
    }
    if let Some(items) = out["items"].as_object_mut() {
        items.retain(|id, _| kept.contains(id.as_str()));
    }
    for section in ["channels", "drivers", "constraints"] {
        if let Some(entries) = out.get_mut(section).and_then(Value::as_object_mut) {
            entries.retain(|id, _| {
                let row = format!("{section}/{id}");
                let item = written(doc, &row).filter(|id| items.contains_key(*id));
                item.is_none_or(|id| kept.contains(id))
            });
        }
    }
    let played = doc.as_object().and_then(|doc| Program::compile(doc).ok());
    let timed = |id: &str| played.as_ref().is_some_and(|played| played.shows(id));
    let begun = at(doc, start);
    for id in parents.iter().filter(|id| !masks(id)) {
        let parent = &mut out["items"][id];
        let mut dropped = vec!["echo", "flip", "parallax"];
        if timed(id) || begun["items"][id]["visible"] == false {
            if !["frame@1", "group@1"].contains(&parent["kind"].as_str().unwrap_or("")) {
                (parent["kind"], parent["params"]) = (json!("group@1"), json!({}));
            }
            dropped.extend(["outline", "paint", "rules"]);
        }
        if let Some(params) = parent["params"].as_object_mut() {
            params.retain(|name, _| !dropped.contains(&name.as_str()));
        }
    }
    let read = kept.into_iter().filter(|id| !drawn(id));
    hold_visible(&mut out, &read.collect::<Vec<_>>(), false);
    let shown = parents.iter().copied();
    let shown = shown.chain((!timed(item)).then_some(item));
    let shown = shown.filter(|id| !masks(id));
    hold_visible(&mut out, &shown.collect::<Vec<_>>(), true);
    let hides = |id: &&&str| items[**id]["visible"] == false;
    let hiding = parents.iter().filter(hides).map(|id| id.to_string());
    Ok(Alone {
        doc: out,
        hiding: hiding.collect(),
    })
}

fn per_unit(doc: &Value, size: [u32; 2]) -> [f64; 2] {
    let side = |k: usize| {
        doc.pointer(&format!("/size/{k}"))
            .and_then(Value::as_f64)
            .filter(|v| *v > 0.0)
    };
    [0, 1].map(|k| side(k).map_or(1.0, |d| f64::from(size[k]) / d))
}

fn evaluated(
    sched: &Scheduler<'_>,
    session: &DocSession,
    Alone { doc, hiding }: &Alone,
    k: [f64; 2],
) -> Option<Rect> {
    let camera = doc.get("camera").and_then(Value::as_str);
    let items = evaluated_items(sched, session, doc.as_object()?);
    let mut out = None;
    for (id, item) in &items {
        if Some(id.as_str()) == camera || hiding.contains(id) || hidden(&items, item) {
            continue;
        }
        let world = session
            .read(sched, "core.world", Some(id))
            .and_then(|(v, _)| v.as_typed::<Transform>());
        let (Some(world), Some(b)) = (world, crate::modes::local_box(item)) else {
            continue;
        };
        let (min, max) = crate::modes::world_bounds(b, &world);
        let r = [
            (min[0] * k[0]).floor() as i64,
            (min[1] * k[1]).floor() as i64,
            (max[0] * k[0]).ceil() as i64,
            (max[1] * k[1]).ceil() as i64,
        ];
        out = union(out, Some(r));
    }
    out
}

fn ms_of(flicks: i64) -> i64 {
    (flicks * 1_000 + FLICKS_PER_SECOND / 2).div_euclid(FLICKS_PER_SECOND)
}

fn rgba_of(
    cells: &deep_groups_render::indexed::Cells,
    ix: &Indexed,
    separate: bool,
) -> (Vec<u8>, Vec<u8>) {
    let mut color = Vec::with_capacity(cells.colors.len() * 4);
    let mut light = Vec::with_capacity(cells.colors.len() * 4);
    for ((index, c), l) in cells.indices.iter().zip(&cells.colors).zip(&cells.light) {
        let px = match (index, separate) {
            (Some(_), _) => [c[0], c[1], c[2], 255],
            (None, true) => [0; 4],
            (None, false) => layout::bake(None, *l),
        };
        color.extend_from_slice(&px);
        let on = l.iter().any(|v| *v > 0) && ix.light.is_some();
        light.extend_from_slice(&[l[0], l[1], l[2], if on { 255 } else { 0 }]);
    }
    (color, light)
}

fn upscale(rgba: &[u8], size: [u32; 2], k: u32) -> Vec<u8> {
    if k == 1 {
        return rgba.to_vec();
    }
    let w = size[0] * k;
    let mut out = vec![0u8; (w * size[1] * k * 4) as usize];
    for y in 0..size[1] * k {
        for x in 0..w {
            let s = (((y / k) * size[0] + x / k) * 4) as usize;
            let d = ((y * w + x) * 4) as usize;
            out[d..d + 4].copy_from_slice(&rgba[s..s + 4]);
        }
    }
    out
}

fn stem(out: &Path) -> (PathBuf, String) {
    let name = out
        .file_name()
        .map(|f| f.to_string_lossy().into_owned())
        .unwrap_or_else(|| "sheet".into());
    let name = name
        .strip_suffix(".png")
        .or_else(|| name.strip_suffix(".json"))
        .unwrap_or(&name)
        .to_string();
    (
        out.parent().map(Path::to_path_buf).unwrap_or_default(),
        name,
    )
}

fn write_all(files: &[(PathBuf, Vec<u8>)]) -> Result<(), Value> {
    let unwritable = |e: std::io::Error| json!({"code": "export_unwritable", "why": e.to_string()});
    let part = |p: &Path| {
        p.with_file_name(format!(
            ".{}.part",
            p.file_name()
                .map(|f| f.to_string_lossy())
                .unwrap_or_default()
        ))
    };
    for (p, bytes) in files {
        if let Some(dir) = p.parent() {
            std::fs::create_dir_all(dir).map_err(unwritable)?;
        }
        if let Err(e) = std::fs::write(part(p), bytes) {
            for (q, _) in files {
                let _ = std::fs::remove_file(part(q));
            }
            return Err(unwritable(e));
        }
    }
    for (p, _) in files {
        std::fs::rename(part(p), p).map_err(unwritable)?;
    }
    Ok(())
}

fn png_pixels(bytes: &[u8]) -> Result<(Vec<u8>, [u32; 2]), String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND);
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0; reader.output_buffer_size().ok_or("no buffer size")?];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(info.buffer_size());
    if info.color_type != png::ColorType::Rgba || info.bit_depth != png::BitDepth::Eight {
        return Err(format!(
            "{:?} at {:?} bits, not 8-bit RGBA",
            info.color_type, info.bit_depth
        ));
    }
    Ok((buf, [info.width, info.height]))
}

impl Hub<'_> {
    fn sheet_frames(&mut self, shown: &Alone, times: &[i64]) -> Result<Drawn, Value> {
        let doc = &shown.doc;
        let (mut sched, mut session) = self.loaded(doc);
        let flat = !crate::geometry::popup::draws_3d(doc);
        let mut rgba = Vec::with_capacity(times.len());
        let mut bounds = Vec::with_capacity(times.len());
        let mut size = [0, 0];
        for &t in times {
            let (px, s) = self
                .export_frame(&mut sched, &mut session, doc, t, None, false)
                .map_err(|u| json!({"code": u.code, "path": u.path, "t": t}))?;
            size = [u32::from(s[0]), u32::from(s[1])];
            rgba.push(px);
            let k = per_unit(doc, size);
            bounds.push(
                flat.then(|| evaluated(&sched, &session, shown, k))
                    .flatten(),
            );
        }
        Ok(Drawn {
            size,
            rgba,
            light: None,
            bounds,
            per_unit: per_unit(doc, size),
        })
    }

    fn sheet_indexed(
        &mut self,
        shown: &Alone,
        times: &[i64],
        ix: &Indexed,
        o: &Options,
    ) -> Result<Drawn, Value> {
        let k = per_unit(&shown.doc, ix.size);
        let read = self.index_walk(
            &shown.doc,
            times,
            |reader, device, marks, items, (sched, session)| {
                let cells = reader.cells(device, ix, marks, items, !o.separate)?;
                let (rgba, light) = rgba_of(&cells, ix, o.separate);
                Ok((rgba, (light, evaluated(sched, session, shown, k))))
            },
        )?;
        let (rgba, (light, bounds)): (Vec<_>, (Vec<_>, Vec<_>)) = read.into_iter().unzip();
        Ok(Drawn {
            size: ix.size,
            bounds,
            rgba,
            light: o.separate.then_some(light),
            per_unit: k,
        })
    }

    fn sheet_pivot(
        &mut self,
        doc: &Value,
        o: &Options,
        t: i64,
        origin: [i64; 2],
        cell: [u32; 2],
        k: [f64; 2],
    ) -> Result<[i64; 2], Value> {
        let Pivot::Anchor { item, anchor } = &o.pivot else {
            return Ok([i64::from(cell[0] / 2), i64::from(cell[1] / 2)]);
        };
        let at = self.anchor_at(doc, item, anchor.as_deref(), t).ok_or_else(|| {
            json!({"code": "unknown_anchor", "path": "sheet/pivot", "pivot": match anchor { Some(a) => format!("{item}#{a}"), None => item.clone() }})
        })?;
        let s = f64::from(o.scale);
        Ok([0, 1].map(|i| ((at[i] * k[i] - origin[i] as f64) * s).round() as i64))
    }

    fn anchor_at(
        &mut self,
        doc: &Value,
        item: &str,
        anchor: Option<&str>,
        t: i64,
    ) -> Option<[f64; 2]> {
        let (mut sched, mut session) = self.loaded(doc);
        session.frame(&mut sched, t, &default_view(doc));
        let world = session
            .read(&sched, "core.world", Some(item))
            .and_then(|(v, _)| v.as_typed::<Transform>())?;
        let local = match anchor {
            None => [0.0, 0.0],
            Some(a) => {
                let v = doc.pointer(&format!("/items/{item}/anchors/{a}"))?;
                let p = v.get("pos").unwrap_or(v);
                [p.get(0)?.as_f64()?, p.get(1)?.as_f64()?]
            }
        };
        let (x, y) = (local[0] * world.scale[0], local[1] * world.scale[1]);
        let (cos, sin) = match world.rot[2] {
            0.0 => (1.0, 0.0),
            r => {
                let a = deep_canvas::ops::rad(r);
                (deep_canvas::ops::cos(a), deep_canvas::ops::sin(a))
            }
        };
        Some([
            world.pos[0] + x * cos - y * sin,
            world.pos[1] + x * sin + y * cos,
        ])
    }

    fn sheet_beats(&self, doc: &Value, first: i64, end: i64, ends: &[i64]) -> Vec<Value> {
        let Some(map) = doc.as_object() else {
            return Vec::new();
        };
        let frame_of = |ms: i64| ends.partition_point(|e| *e <= ms);
        let mut out = Vec::new();
        let mut put = |kind: &str, at: i64, hold: i64| {
            let ms = ms_of(at - first);
            out.push((
                at,
                json!({"kind": kind, "time": ms, "frame": frame_of(ms), "hold": hold}),
            ));
        };
        if let Ok(motion) = deep_canvas_motion::doc::read(map) {
            for m in motion
                .markers
                .iter()
                .filter(|m| m.kind == "beat" && (first..end).contains(&m.start))
            {
                put("beat", m.start, 0);
            }
        }
        if let Ok(program) = deep_canvas_motion::program::Program::compile(map) {
            for r in &program.motion.remaps {
                if doc
                    .pointer(&format!("/time_remaps/{}/map/hitstop", r.id))
                    .is_none()
                {
                    continue;
                }
                let mut seen = BTreeSet::new();
                for (a, b) in r.segs.iter().filter_map(|s| s.active) {
                    if (first..end).contains(&a) && seen.insert(a) {
                        put("hit", a, ms_of(b - a));
                    }
                }
            }
        }
        out.sort_by_key(|(at, _)| *at);
        out.into_iter().map(|(_, v)| v).collect()
    }

    fn sheet_tags(&self, doc: &Value, times: &[i64], frame: i64) -> Vec<Value> {
        let Some(map) = doc.as_object() else {
            return Vec::new();
        };
        let Ok(motion) = deep_canvas_motion::doc::read(map) else {
            return Vec::new();
        };
        let (first, n) = match times.first() {
            Some(a) => (*a, times.len() as i64),
            None => return Vec::new(),
        };
        let mut sections: Vec<_> = motion
            .markers
            .iter()
            .filter(|m| m.kind == "section")
            .collect();
        sections.sort_by(|a, b| (a.start, &a.id).cmp(&(b.start, &b.id)));
        let mut out = Vec::new();
        for (i, m) in sections.iter().enumerate() {
            let from = clock::index(m.start - first + frame - 1, frame).max(0);
            let next = sections.get(i + 1).map(|s| s.start);
            let stop = match (m.end > m.start, next) {
                (true, _) => m.end,
                (false, Some(s)) => s,
                (false, None) => first + n * frame,
            };
            let to = (clock::index(stop - first + frame - 1, frame) - 1).min(n - 1);
            if from >= n || to < from {
                continue;
            }
            let name = doc
                .pointer(&format!("/markers/{}/name", m.id))
                .and_then(Value::as_str)
                .unwrap_or(&m.id);
            out.push(json!({"name": name, "from": from, "to": to, "direction": "forward"}));
        }
        out
    }

    pub(super) fn export_sheet(
        &mut self,
        job: &Job,
        doc: &Value,
        rate: ((u32, u32), i64),
        frames: std::ops::Range<i64>,
    ) -> Result<Value, Value> {
        let started = std::time::Instant::now();
        let ((p, q), frame) = rate;
        let o = layout::options(&job.sheet)?;
        if frames.is_empty() {
            return Err(json!({"code": "empty_range"}));
        }
        let times: Vec<i64> = frames.clone().map(|k| k * frame).collect();
        let start = frames.start * frame;
        let shown = alone(doc, o.item.as_deref(), start, &self.startup.sealed)?;
        let drawn = match self.indexed_of(doc) {
            Some(ix) => self.sheet_indexed(&shown, &times, &ix, &o)?,
            None => {
                if o.separate {
                    return Err(
                        json!({"code": "sheet.light_needs_indexed", "path": "sheet/light",
                        "why": "`light: separate` writes an indexed look's light target, and this document's look isn't indexed"}),
                    );
                }
                self.sheet_frames(&shown, &times)?
            }
        };
        let crops = self.guard_planted(Guard::SheetCropsEachFrame);
        let boxes: Vec<Option<Rect>> = (0..drawn.rgba.len())
            .map(|k| {
                let lit = drawn
                    .light
                    .as_ref()
                    .and_then(|l| covered(&l[k], drawn.size));
                union(
                    union(covered(&drawn.rgba[k], drawn.size), lit),
                    drawn.bounds[k],
                )
            })
            .collect();
        let whole = [0, 0, i64::from(drawn.size[0]), i64::from(drawn.size[1])];
        let union_box = match o.item {
            None => whole,
            Some(_) => boxes
                .iter()
                .fold(None, |u, b| union(u, *b))
                .unwrap_or([0, 0, 1, 1]),
        };
        let pad = i64::from(o.padding);
        let framed = |b: Rect| {
            (
                [b[0] - pad, b[1] - pad],
                [
                    (b[2] - b[0] + 2 * pad) as u32,
                    (b[3] - b[1] + 2 * pad) as u32,
                ],
            )
        };
        let (origin, base) = framed(union_box);
        let cell = [base[0] * o.scale, base[1] * o.scale];
        let per_frame: Vec<([i64; 2], [u32; 2])> = boxes
            .iter()
            .map(|b| match b {
                Some(b) if crops => framed(*b),
                _ => (origin, base),
            })
            .collect();
        let shape = |rgba: &[u8], (from, size): ([i64; 2], [u32; 2])| -> Cell {
            (
                upscale(&cut(rgba, drawn.size, from, size), size, o.scale),
                [size[0] * o.scale, size[1] * o.scale],
            )
        };
        let cells: Vec<Cell> = per_frame
            .iter()
            .enumerate()
            .map(|(k, f)| shape(&drawn.rgba[k], *f))
            .collect();
        let light_cells: Option<Vec<Cell>> = drawn.light.as_ref().map(|l| {
            per_frame
                .iter()
                .enumerate()
                .map(|(k, f)| shape(&l[k], *f))
                .collect()
        });
        let biggest = cells
            .iter()
            .fold([0, 0], |m, (_, c)| [m[0].max(c[0]), m[1].max(c[1])]);
        let n = times.len() as u32;
        let grid = Grid::of(n, biggest, o.max)?;
        let pivot = self.sheet_pivot(&shown.doc, &o, times[0], origin, cell, drawn.per_unit)?;
        let pages_n = grid.pages();
        let (dir, name) = stem(Path::new(&job.out));
        let named = |stem: &str, page: u32| match page {
            0 => format!("{stem}.png"),
            _ => format!("{stem}-{page}.png"),
        };
        let blank = || -> Vec<Vec<u8>> {
            (0..pages_n)
                .map(|pg| {
                    let s = grid.page_size(pg);
                    vec![0u8; (s[0] * s[1] * 4) as usize]
                })
                .collect()
        };
        let (mut pages, mut lights) = (blank(), blank());
        let durations = layout::durations(times.len(), (p, q));
        let ends: Vec<i64> = durations
            .iter()
            .scan(0i64, |sum, d| {
                *sum += i64::from(*d);
                Some(*sum)
            })
            .collect();
        let mut listed = Vec::with_capacity(times.len());
        for (k, (c, size)) in cells.iter().enumerate() {
            let (page, at) = grid.place(k as u32);
            let width = grid.page_size(page)[0];
            paste(&mut pages[page as usize], width, at, c, *size);
            if let Some(l) = &light_cells {
                paste(&mut lights[page as usize], width, at, &l[k].0, *size);
            }
            listed.push(json!({
                "filename": format!("{name} {k}"),
                "frame": {"x": at[0], "y": at[1], "w": size[0], "h": size[1]},
                "rotated": false,
                "trimmed": false,
                "spriteSourceSize": {"x": 0, "y": 0, "w": size[0], "h": size[1]},
                "sourceSize": {"w": size[0], "h": size[1]},
                "duration": durations[k],
                "page": page,
            }));
        }
        let end = times[times.len() - 1] + frame;
        let tags = self.sheet_tags(doc, &times, frame);
        let beats = match self.guard_planted(Guard::SheetDropsBeats) {
            true => Vec::new(),
            false => self.sheet_beats(doc, times[0], end, &ends),
        };
        let encode = |stem: &str, pages: Vec<Vec<u8>>| -> Vec<(PathBuf, Vec<u8>)> {
            pages
                .into_iter()
                .enumerate()
                .map(|(pg, px)| {
                    let s = grid.page_size(pg as u32);
                    (
                        dir.join(named(stem, pg as u32)),
                        crate::snapshot::png(px, [s[0] as u16, s[1] as u16]),
                    )
                })
                .collect()
        };
        let page_files = encode(&name, pages);
        let light_files = match &light_cells {
            Some(_) => encode(&format!("{name}-light"), lights),
            None => Vec::new(),
        };
        let first = grid.page_size(0);
        let meta = json!({
            "app": "deepbuild",
            "version": "1",
            "image": named(&name, 0),
            "format": "RGBA8888",
            "size": {"w": first[0], "h": first[1]},
            "scale": "1",
            "cell": {"w": cell[0], "h": cell[1]},
            "frame_rate": [p, q],
            "loop": o.looped,
            "columns": grid.cols,
            "pages": pages_n,
            "pivot": {"x": pivot[0], "y": pivot[1]},
            "frameTags": tags,
            "beats": beats,
            "layers": [],
            "slices": [],
        });
        let sheet = json!({"frames": listed, "meta": meta});
        let json_bytes = serde_json::to_vec_pretty(&sheet)
            .map_err(|e| json!({"code": "export_unwritable", "why": e.to_string()}))?;
        sheet_fidelity(&page_files, &cells, &grid)?;
        if let Some(l) = &light_cells {
            sheet_fidelity(&light_files, l, &grid)?;
        }
        let mut files = page_files.clone();
        files.extend(light_files.iter().cloned());
        files.push((dir.join(format!("{name}.json")), json_bytes.clone()));
        write_all(&files)?;
        let sha = |b: &[u8]| hex(Sha256::digest(b));
        Ok(json!({
            "frames": n,
            "frame_rate": [p, q],
            "files": files.iter().map(|(p, _)| p.to_string_lossy().into_owned()).collect::<Vec<_>>(),
            "sheet": {
                "pages": page_files.iter().map(|(_, b)| sha(b)).collect::<Vec<_>>(),
                "light": light_files.iter().map(|(_, b)| sha(b)).collect::<Vec<_>>(),
                "json": sha(&json_bytes),
                "cell": cell,
                "frames": n,
                "cols": grid.cols,
            },
            "encoder": {"name": "sheet", "writer": "deep-show"},
            "timing": {"wall": started.elapsed().as_secs_f64()},
        }))
    }
}

fn sheet_fidelity(pages: &[(PathBuf, Vec<u8>)], cells: &[Cell], grid: &Grid) -> Result<(), Value> {
    let failed = |frame: Option<usize>, what: String| {
        json!({"outcome": "failed", "code": "export.fidelity",
            "issues": [{"check": "export.fidelity", "code": "export.fidelity", "frame": frame, "what": what}]})
    };
    let read: Vec<(Vec<u8>, [u32; 2])> = pages
        .iter()
        .map(|(_, b)| png_pixels(b))
        .collect::<Result<_, _>>()
        .map_err(|why| failed(None, why))?;
    for (k, (want, size)) in cells.iter().enumerate() {
        let (page, at) = grid.place(k as u32);
        let (px, s) = &read[page as usize];
        if &cut(px, *s, [i64::from(at[0]), i64::from(at[1])], *size) != want {
            return Err(failed(
                Some(k),
                format!("frame {k}'s cell on page {page} isn't the frame drawn"),
            ));
        }
    }
    Ok(())
}
