pub mod furniture;
pub mod grid;
pub mod spikes;

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas_geo::chain::chained;
use deep_canvas_geo::layer::{self, Sheet, Side, Stroke};
use deep_canvas_geo::line::{traced, Follows};
use deep_canvas_geo::map::SCALE;
use deep_canvas_geo::module::BAD_SHAPES;
use deep_canvas_geo::shapes::{self, Cells, Shapes};
use deep_canvas_geo::{Atlas, Placement};
use serde_json::{json, Map, Value};

use super::encode::{lon_lat, Encoded, Props};
use super::{dashed, role, rows, BoundRows, Drawing};
use crate::path::{self, Verb};
use crate::places::View;
use crate::scene::{object_or_empty, refuse, Fill, Geometry, Line, Mark, Palette, Refused, Rgb};
use crate::story::{self, Rows};

pub const MARK: &str = "regions";
pub const ANCHOR: [&str; 2] = ["anchor_lon", "anchor_lat"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wrong {
    StraightGeodesic,
    StrokesEachRing,
    GhostsEveryBorder,
    BilinearGrid,
    Furniture(deep_canvas_geo::furniture::Wrong),
    Grouped(super::grouped::Wrong),
}

impl Wrong {
    pub fn named(name: &str) -> Option<Wrong> {
        Some(match name {
            "straight_geodesic" => Wrong::StraightGeodesic,
            "strokes_each_ring" => Wrong::StrokesEachRing,
            "ghosts_every_border" => Wrong::GhostsEveryBorder,
            "bilinear_grid" => Wrong::BilinearGrid,
            _ => {
                let grouped = super::grouped::Wrong::named(name).map(Wrong::Grouped);
                let furniture = deep_canvas_geo::furniture::Wrong::named(name);
                return grouped.or_else(|| furniture.map(Wrong::Furniture));
            }
        })
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct How<'a> {
    pub bucket: i32,
    pub wrong: Option<Wrong>,
    pub sheet: Option<&'a Atlas>,
    pub view: View,
}

impl How<'_> {
    pub(super) fn grouped_wrong(&self) -> Option<super::grouped::Wrong> {
        match self.wrong {
            Some(Wrong::Grouped(wrong)) => Some(wrong),
            _ => None,
        }
    }

    fn dash(&self, dash: &[f64]) -> Vec<f64> {
        let unit = self
            .sheet
            .map_or(1.0, |_| deep_canvas_geo::px_in_u(self.bucket));
        dash.iter().map(|d| d * unit).collect()
    }
}

pub(super) struct Lines<'a> {
    map: Arc<Atlas>,
    follows: Follows,
    how: How<'a>,
}

pub(super) fn lines<'a>(
    mark: &str,
    p: &Map<String, Value>,
    props: &Props,
    how: How<'a>,
    path: &str,
) -> Result<Option<Lines<'a>>, Refused> {
    let (Some(Encoded::Geo { map, .. }), "path" | "rule") = (props.get("x"), mark) else {
        return Ok(None);
    };
    let named = p.get("geodesic").map(|g| g.as_str().unwrap_or_default());
    let Some(follows) = Follows::named(named) else {
        return refuse("out_of_range", format!("{path}/geodesic"));
    };
    Ok(Some(Lines {
        map: map.clone(),
        follows: match how.wrong {
            Some(Wrong::StraightGeodesic) => Follows::Straight,
            _ => follows,
        },
        how,
    }))
}

fn written(pieces: &[Vec<[f64; 2]>]) -> String {
    let mut d = String::new();
    for piece in pieces {
        for (k, p) in piece.iter().enumerate() {
            let verb = if k == 0 { "M" } else { "L" };
            d.push_str(&format!("{verb} {} {} ", p[0], p[1]));
        }
    }
    d.trim_end().to_string()
}

impl Lines<'_> {
    pub fn at(&self, props: &Props, rows: &Rows, i: usize) -> Option<[f64; 2]> {
        lon_lat(props.get("x")?, rows, i)
    }

    pub fn drawn(&self, points: &[[f64; 2]], pos: [f64; 2]) -> Vec<Vec<[f64; 2]>> {
        let by = [self.map.at[0] + pos[0], self.map.at[1] + pos[1]];
        let mut pieces = traced(&self.map.projection, points, self.follows, self.how.bucket);
        for p in pieces.iter_mut().flatten() {
            *p = [p[0] + by[0], p[1] + by[1]];
        }
        pieces
    }

    pub fn path(
        &self,
        points: &[[f64; 2]],
        pos: [f64; 2],
        dash: Option<&[f64]>,
        path: &str,
    ) -> Result<String, Refused> {
        let pieces = self.drawn(points, pos);
        let Some(dash) = dash else {
            return Ok(written(&pieces));
        };
        let cut: Result<Vec<String>, Refused> = pieces
            .iter()
            .map(|p| dashed(p, &self.how.dash(dash), path))
            .collect();
        Ok(cut?.join(" "))
    }

    pub fn rule(
        &self,
        item: String,
        (props, rows, i): (&Props, &Rows, usize),
        pos: [f64; 2],
        (width, color): (f64, Rgb),
    ) -> Option<Mark> {
        let ends = [
            lon_lat(props.get("x")?, rows, i)?,
            lon_lat(props.get("x2")?, rows, i)?,
        ];
        let d = written(&self.drawn(&ends, pos));
        (!d.is_empty()).then(|| Mark::Path {
            item,
            geometry: Geometry {
                verbs: path::parse(&d).unwrap_or_default(),
                stroke: Some(width),
                fill: false,
            },
            d,
            offset: [0.0, 0.0],
            color,
        })
    }
}

pub fn restored(item: &mut Value, written: &Value) {
    if deep_canvas_geo::map::is_map(written) {
        item["kind"] = written["kind"].clone();
    }
}

pub fn is_regions(item: &Value) -> bool {
    item["kind"] == "marks@1" && item["params"]["mark"] == MARK
}

pub(super) fn only_maps_read(scale: &str, items: &Map<String, Value>) -> bool {
    let mut readers = (items.values())
        .filter(|item| item["params"]["encode"]["role"]["scale"] == scale)
        .peekable();
    readers.peek().is_some() && readers.all(is_regions)
}

pub fn map_of<'a>(item: &'a Value, items: &'a Map<String, Value>) -> Option<&'a str> {
    if item["kind"] != "marks@1" {
        return None;
    }
    let scale = if is_regions(item)
        || grid::is_grid(item)
        || deep_canvas_geo::furniture::is_furniture(item)
    {
        if let Some(map) = Atlas::beside(items, item) {
            return Some(map);
        }
        SCALE
    } else {
        deep_canvas_geo::map::lon_lat_scale(item.pointer("/params/encode/x")?)?.2
    };
    let held = |(id, item): &(&String, &Value)| {
        deep_canvas_geo::map::is_map(item) && (scale == SCALE || *id == scale)
    };
    items.iter().find(held).map(|(id, _)| id.as_str())
}

pub fn map_ratio(id: &str, items: &Map<String, Value>) -> Option<f64> {
    let ([wide, _], km) = across(id, items)?;
    let mm = wide / deep_canvas::page::scale_at(items, id)?;
    Some(km * 1e6 / mm).filter(|n| n.is_finite())
}

pub fn across(id: &str, items: &Map<String, Value>) -> Option<([f64; 2], f64)> {
    let frame = items.get(id)?["parent"].as_str()?;
    let ([x, y, w, h], map) = furniture::framed_map(items, frame)?;
    let level = y + h / 2.0;
    let km = deep_canvas::sphere::km(map.back([x, level])?, map.back([x + w, level])?);
    (map.item == id).then_some(([w, h], km))
}

pub fn in_space(doc: &Map<String, Value>) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    let lifted = |item: &Value| {
        let placed = deep_canvas_geo::map::placement(item.pointer("/params/placement"));
        deep_canvas_geo::map::is_map(item) && placed.is_some_and(|p| p != Placement::Plane)
    };
    let mut items = items.into_iter().flatten().map(|(_, item)| item);
    let scene = doc.get("profile").and_then(Value::as_str) == Some("scene");
    items.any(|item| lifted(item) || scene && deep_canvas_geo::map::is_map(item))
}

pub(super) fn onto(props: &mut Props, sheet: Option<&Atlas>) {
    let Some(sheet) = sheet.map(|s| Arc::new(s.clone())) else {
        return;
    };
    for prop in props.values_mut() {
        if let Encoded::Geo { map, .. } = prop {
            *map = sheet.clone();
        }
    }
}

pub struct Layer {
    pub id: String,
    pub sha: String,
    pub map: Atlas,
}

impl Layer {
    pub fn of(id: &str, item: &Value, items: &Map<String, Value>) -> Result<Layer, Refused> {
        let path = format!("items/{id}/params/shapes");
        let Some(sha) = item
            .pointer("/params/shapes/sha256")
            .and_then(Value::as_str)
        else {
            return refuse("asset_missing", path);
        };
        let map = Atlas::beside(items, item).and_then(|map| Atlas::read(map, &items[map]).ok());
        let Some(map) = map else {
            return refuse("ref_unresolved", format!("{path}: no one projection item"));
        };
        Ok(Layer {
            id: id.to_string(),
            sha: sha.to_string(),
            map,
        })
    }

    pub fn all(items: &Map<String, Value>) -> Vec<Layer> {
        (items.iter())
            .filter(|(_, item)| is_regions(item))
            .filter_map(|(id, item)| Layer::of(id, item, items).ok())
            .collect()
    }

    fn unread<T>(&self, read: Result<T, String>) -> Result<T, Refused> {
        read.map_err(|why| Refused {
            code: BAD_SHAPES,
            path: format!("items/{}/params/shapes: {why}", self.id),
        })
    }

    pub fn sheet(&self, bucket: i32) -> Result<Arc<Sheet>, Refused> {
        self.unread(layer::sheet(&self.sha, &self.map.projection, bucket))
    }

    pub fn shapes(&self) -> Result<Arc<Shapes>, Refused> {
        self.unread(shapes::read(&self.sha))
    }
}

struct Drawn {
    layer: Layer,
    of_region: Vec<Option<usize>>,
    strokes: Vec<Stroke>,
    borders: Vec<String>,
}

fn spans_at(p: [f64; 2], at: f64) -> bool {
    p[0] <= at && (p[1].is_nan() || at < p[1])
}

fn by_region(shapes: &Shapes, rows: &Rows) -> Vec<Option<usize>> {
    let mut shown: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
    for (i, k) in rows.keys.iter().enumerate() {
        if !rows.hidden.contains(&i) && rows.opacity_of(i) > 0.0 {
            shown.entry(k.as_str()).or_default().push(i);
        }
    }
    let period = |i: usize| rows.columns.get("period").and_then(|c| c.number(i));
    let holds = |r: &deep_canvas_geo::shapes::Region, at: f64| {
        let mut spans = shapes.periods[r.rows.clone()].iter();
        spans.len() == 0 || spans.any(|p| spans_at(*p, at))
    };
    (shapes.regions.iter())
        .map(|r| {
            let found = shown.get(r.key.as_str())?.iter().rev();
            found
                .copied()
                .find(|i| period(*i).is_none_or(|at| holds(r, at)))
        })
        .collect()
}

fn sides(by: &str, shapes: &Shapes, rows: &Rows, of_region: &[Option<usize>]) -> Vec<Side> {
    (shapes.regions.iter().zip(of_region))
        .map(|(r, row)| match by {
            "key" => row.map(|_| r.key.clone()),
            column => row.map(|i| {
                let cell = rows.columns.get(column).and_then(|c| c.text(i));
                cell.unwrap_or_default()
            }),
        })
        .collect()
}

fn before(
    id: &str,
    item: &Value,
    items: &Map<String, Value>,
    bound: &BoundRows,
) -> Result<Option<Rows>, Refused> {
    let path = format!("items/{id}/params");
    let p = object_or_empty(item.get("params"));
    let base = || super::base_rows(id, item, items, bound);
    let Some(played) = story::compiled(id, p, &path, base)? else {
        return Ok(None);
    };
    let at = story::at_of(p, &played.periods, &path)?;
    let (now, _) = played.periods.span_at(at);
    Ok(now
        .checked_sub(1)
        .map(|k| played.periods.at(&played.rows, played.periods.by[k])))
}

impl Drawn {
    fn read(
        (id, item, items): (&str, &Value, &Map<String, Value>),
        shown: &Rows,
        bound: &BoundRows,
        how: How,
    ) -> Result<Drawn, Refused> {
        let path = format!("items/{id}/params");
        let mut layer = Layer::of(id, item, items)?;
        layer.map = how.sheet.cloned().unwrap_or(layer.map);
        let shapes = layer.shapes()?;
        let of_region = by_region(&shapes, shown);
        let mut borders = Vec::new();
        for (k, b) in item["params"]["borders"]
            .as_array()
            .into_iter()
            .flatten()
            .enumerate()
        {
            match b["by"].as_str() {
                Some(by) if by == "key" || shown.columns.contains_key(by) => {
                    borders.push(by.to_string())
                }
                _ => return refuse("ref_unresolved", format!("{path}/borders/{k}/by")),
            }
        }
        let now: Vec<Vec<Side>> = (borders.iter())
            .map(|by| sides(by, &shapes, shown, &of_region))
            .collect();
        let ghosts = item["params"].get("ghost").filter(|g| *g != "none");
        let held = match ghosts.and(borders.iter().position(|by| by != "key")) {
            None => None,
            Some(k) => before(id, item, items, bound)?.map(|rows| {
                let then = by_region(&shapes, &rows);
                (k, sides(&borders[k], &shapes, &rows, &then))
            }),
        };
        let strokes = layer::strokes(
            &shapes,
            &now,
            held.as_ref().map(|(k, sides)| (*k, sides.as_slice())),
            match how.wrong {
                Some(Wrong::StrokesEachRing) => layer::Wrong::EachRing,
                Some(Wrong::GhostsEveryBorder) => layer::Wrong::EveryBorder,
                _ => layer::Wrong::None,
            },
        );
        Ok(Drawn {
            layer,
            of_region,
            strokes,
            borders,
        })
    }
}

fn moved(line: &[[f64; 2]], by: [f64; 2], closes: bool, out: &mut Vec<Verb>) {
    out.extend(line.iter().enumerate().map(|(k, p)| {
        let at = [p[0] + by[0], p[1] + by[1]];
        if k == 0 {
            Verb::Move(at)
        } else {
            Verb::Line(at)
        }
    }));
    if closes {
        out.push(Verb::Close);
    }
}

struct Pen {
    line: Line,
    dash: Option<Vec<f64>>,
}

fn pen(paint: &Value, palette: &Palette, path: &str) -> Result<Pen, Refused> {
    let Some(stroke) = paint.pointer("/stroke").and_then(Value::as_object) else {
        return refuse("bad_doc", format!("{path}/stroke"));
    };
    let name = stroke.get("role").and_then(Value::as_str).unwrap_or("ink");
    let number = |k: &str| stroke.get(k).and_then(Value::as_f64);
    let dash = (stroke.get("dash").and_then(Value::as_array))
        .map(|d| d.iter().filter_map(Value::as_f64).collect::<Vec<_>>())
        .filter(|d| d.iter().sum::<f64>() > 0.0 && d.iter().all(|v| *v >= 0.0));
    Ok(Pen {
        line: Line {
            width: number("width").unwrap_or(1.0),
            paint: Fill::Solid(role(palette, name, &format!("{path}/stroke"))?),
            opacity: number("opacity").unwrap_or(1.0).clamp(0.0, 1.0),
            dashes: None,
            profile: None,
        },
        dash,
    })
}

pub(super) fn regions(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    (shown, bound): (&Rows, &BoundRows),
    (palette, pos): (&Palette, [f64; 2]),
    how: How,
    color_of: &dyn Fn(usize) -> Result<Rgb, Refused>,
) -> Result<Drawing, Refused> {
    let path = format!("items/{id}/params");
    let p = &item["params"];
    let drawn = Drawn::read((id, item, items), shown, bound, how)?;
    let sheet = drawn.layer.sheet(how.bucket)?;
    let by = [0, 1].map(|i| drawn.layer.map.at[i] + pos[i]);
    let shape = |verbs, fill, stroke| Mark::Shape {
        item: id.to_string(),
        verbs,
        fill,
        stroke,
    };
    let mut marks = Vec::new();
    let filled = p.pointer("/encode/role").is_some()
        || p.get("roles").is_some()
        || p.pointer("/paint/fill").is_some();
    if filled {
        let mut fills: Vec<((Rgb, f64), Vec<Verb>)> = Vec::new();
        for (area, row) in sheet.regions.iter().zip(&drawn.of_region) {
            let Some(row) = row else { continue };
            let paint = (color_of(*row)?, shown.opacity_of(*row));
            let i = fills.iter().position(|(held, _)| *held == paint);
            let i = i.unwrap_or_else(|| {
                fills.push((paint, Vec::new()));
                fills.len() - 1
            });
            for contour in &area.contours {
                moved(contour, by, true, &mut fills[i].1);
            }
        }
        marks.extend(
            (fills.into_iter()).map(|((color, alpha), verbs)| {
                shape(verbs, Some((Fill::Solid(color), alpha)), None)
            }),
        );
    }
    let mut pens: Vec<(bool, usize)> = vec![(true, 0)];
    pens.extend((0..drawn.borders.len()).rev().map(|k| (false, k)));
    for (ghost, border) in pens {
        let mut held = (drawn.strokes.iter())
            .filter(|s| s.ghost == ghost && (ghost || s.border == border))
            .peekable();
        if held.peek().is_none() {
            continue;
        }
        let (paint, at) = if ghost {
            (&p["ghost"]["paint"], format!("{path}/ghost/paint"))
        } else {
            (
                &p["borders"][border]["paint"],
                format!("{path}/borders/{border}/paint"),
            )
        };
        let pen = pen(paint, palette, &at)?;
        let mut verbs = Vec::new();
        let lines: Vec<&[[f64; 2]]> = (held.flat_map(|s| &sheet.arcs[s.arc]))
            .map(Vec::as_slice)
            .collect();
        match &pen.dash {
            None => {
                for chain in chained(&lines) {
                    moved(&chain.points, by, chain.closed, &mut verbs);
                }
            }
            Some(dash) => {
                for line in lines {
                    let placed: Vec<[f64; 2]> =
                        line.iter().map(|p| [p[0] + by[0], p[1] + by[1]]).collect();
                    let d = dashed(&placed, &how.dash(dash), &format!("{at}/stroke/dash"))?;
                    verbs.extend(path::parse(&d).unwrap_or_default());
                }
            }
        }
        marks.push(shape(verbs, None, Some(pen.line)));
    }
    Ok(Drawing {
        marks,
        fades: BTreeMap::new(),
    })
}

pub fn strokes(
    id: &str,
    item: &Value,
    items: &Map<String, Value>,
    wrong: Option<Wrong>,
) -> Result<Value, Refused> {
    let bound = BoundRows::new();
    let shown = rows(id, item, items, &bound)?;
    let how = How {
        wrong,
        ..How::default()
    };
    let drawn = Drawn::read((id, item, items), &shown, &bound, how)?;
    Ok((drawn.strokes.iter())
        .map(|s| json!({"arc": s.arc, "by": drawn.borders[s.border], "ghost": s.ghost}))
        .collect())
}

struct Shown {
    shapes: Arc<Shapes>,
    sheet: Arc<Sheet>,
    held: Vec<Option<usize>>,
    by: [f64; 2],
    projection: deep_canvas_geo::projection::Projection,
}

fn shown_regions(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    how: How,
) -> Result<Shown, Refused> {
    let mut layer = Layer::of(id, item, items)?;
    layer.map = how.sheet.cloned().unwrap_or(layer.map);
    let shown = rows(id, item, items, &BoundRows::new())?;
    let shapes = layer.shapes()?;
    let period = |i: usize| shown.columns.get("period").and_then(|c| c.number(i));
    let held = (shapes.regions.iter().zip(by_region(&shapes, &shown)))
        .map(|(r, i)| {
            let at = period(i?);
            let mut rows = r.rows.clone();
            Some(
                rows.find(|k| at.is_some_and(|at| spans_at(shapes.periods[*k], at)))
                    .unwrap_or(r.rows.start),
            )
        })
        .collect();
    let pos = match how.sheet {
        Some(_) => [0.0; 2],
        None => crate::scene::item_pos(item),
    };
    let by = [0, 1].map(|i| pos[i] + layer.map.at[i]);
    Ok(Shown {
        shapes,
        sheet: layer.sheet(how.bucket)?,
        held,
        by,
        projection: layer.map.projection.clone(),
    })
}

pub fn picked(
    of: (&str, &Value, &Map<String, Value>),
    at: [f64; 2],
    how: How,
) -> Result<Option<String>, Refused> {
    let on = shown_regions(of, how)?;
    let at = [0, 1].map(|i| at[i] - on.by[i]);
    let found = on.sheet.innermost(at, |g| on.held[g].is_some());
    Ok(found.map(|g| on.shapes.regions[g].key.clone()))
}

pub fn boxes(
    of: (&str, &Value, &Map<String, Value>),
    how: How,
) -> Result<Vec<(String, [f64; 4])>, Refused> {
    let on = shown_regions(of, how)?;
    let drawn = on.shapes.regions.iter().zip(&on.sheet.regions);
    Ok((drawn.zip(on.held))
        .filter(|(_, held)| held.is_some())
        .map(|((r, area), _)| {
            let [x, y, w, h] = area.bounds;
            (r.key.clone(), [x + on.by[0], y + on.by[1], w, h])
        })
        .collect())
}

pub fn anchors(
    of: (&str, &Value, &Map<String, Value>),
    how: How,
) -> Result<Vec<(String, [f64; 2])>, Refused> {
    let on = shown_regions(of, how)?;
    let numbers = |name: &str| match on.shapes.columns.iter().find(|(n, _)| n == name) {
        Some((_, Cells::Numbers(v))) => Some(v),
        _ => None,
    };
    let place = |[lon, lat]: [&str; 2], row: usize| {
        let (x, y) = (*numbers(lon)?.get(row)?, *numbers(lat)?.get(row)?);
        let p = on.projection.plane(on.projection.dlon(x), y);
        Some([p[0] + on.by[0], p[1] + on.by[1]])
    };
    let shown =
        || (on.shapes.regions.iter().zip(&on.held)).filter_map(|(r, row)| Some((r, (*row)?)));
    let regions = shown().filter_map(|(r, row)| Some((r.key.clone(), place(ANCHOR, row)?)));
    let grouped = on.shapes.columns.iter().filter_map(|(name, cells)| {
        let [lon, lat] = ANCHOR.map(|a| format!("{a}:{name}"));
        numbers(&lon)?;
        Some((cells, [lon, lat]))
    });
    let groups = grouped.flat_map(|(cells, at)| {
        shown().filter_map(move |(_, row)| {
            let value = match cells {
                Cells::Texts(v) => v.get(row)?.clone(),
                Cells::Numbers(v) => v.get(row)?.to_string(),
            };
            Some((value, place([&at[0], &at[1]], row)?))
        })
    });
    Ok(regions.chain(groups).collect())
}

fn column(cells: &Cells, picked: &[usize]) -> Value {
    match cells {
        Cells::Numbers(v) => {
            let bytes: Vec<u8> = picked.iter().flat_map(|i| v[*i].to_le_bytes()).collect();
            json!({"dtype": "f64", "len": picked.len(), "data": deep_canvas::base64::encode(&bytes)})
        }
        Cells::Texts(v) => {
            let cells: Vec<&str> = picked.iter().map(|i| v[*i].as_str()).collect();
            json!({"dtype": "str", "len": picked.len(), "data": cells})
        }
    }
}

struct Table {
    regions: Vec<usize>,
    rows: Vec<usize>,
    periods: Vec<f64>,
}

impl Table {
    fn of(shapes: &Shapes) -> Table {
        let mut starts: Vec<f64> = shapes.periods.iter().map(|p| p[0]).collect();
        starts.extend(
            shapes
                .periods
                .iter()
                .map(|p| p[1])
                .filter(|t| t.is_finite()),
        );
        starts.sort_by(f64::total_cmp);
        starts.dedup();
        let mut out = Table {
            regions: Vec::new(),
            rows: Vec::new(),
            periods: Vec::new(),
        };
        for at in starts {
            for (g, r) in shapes.regions.iter().enumerate() {
                let held = r.rows.clone().rev().find(|i| shapes.periods[*i][0] <= at);
                if let Some(i) =
                    held.filter(|i| at < shapes.periods[*i][1] || shapes.periods[*i][1].is_nan())
                {
                    out.regions.push(g);
                    out.rows.push(i);
                    out.periods.push(at);
                }
            }
        }
        out
    }
}

fn loaded(
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    path: &str,
) -> Result<Arc<Shapes>, Refused> {
    if let Ok(found) = shapes::read(sha) {
        return Ok(found);
    }
    let Some(bytes) = read(sha) else {
        return refuse("asset_missing", format!("{path}/shapes: {sha}"));
    };
    shapes::keep(sha, &bytes).map_err(|why| Refused {
        code: BAD_SHAPES,
        path: format!("{path}/shapes: {why}"),
    })
}

pub fn load(
    items: &Map<String, Value>,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<(), Refused> {
    for (id, item) in items {
        let content = item.get("params").and_then(|p| p.get("content"));
        load(object_or_empty(content), read)?;
        if let Some(sha) = grid::is_grid(item).then(|| grid::sha_of(item)).flatten() {
            grid::loaded(sha, read, &format!("items/{id}/params"))?;
        }
        let Some(sha) = is_regions(item).then(|| item["params"]["shapes"]["sha256"].as_str())
        else {
            continue;
        };
        if let Some(sha) = sha {
            loaded(sha, read, &format!("items/{id}/params"))?;
        }
    }
    Ok(())
}

pub fn unread(doc: &Map<String, Value>) -> bool {
    let held = |items: Option<&Value>| items.and_then(Value::as_object).is_some_and(names_shapes);
    let items = doc.get("items").and_then(Value::as_object);
    let mut insets =
        (items.into_iter().flat_map(Map::values)).map(|i| i.pointer("/params/content"));
    held(doc.get("items")) || insets.any(held)
}

fn names_shapes(items: &Map<String, Value>) -> bool {
    (items.values()).any(|item| {
        is_regions(item) && item["params"]["shapes"].is_string()
            || grid::is_grid(item) && item["params"]["asset"].is_string()
    })
}

pub fn with_shapes(
    doc: &Map<String, Value>,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Option<Map<String, Value>>, Refused> {
    if !unread(doc) {
        return Ok(None);
    }
    let mut doc = doc.clone();
    inlined(&mut doc, read)?;
    Ok(Some(doc))
}

pub fn inlined(
    doc: &mut Map<String, Value>,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<(), Refused> {
    let assets = doc.get("assets").cloned().unwrap_or(Value::Null);
    let Some(Value::Object(items)) = doc.get_mut("items") else {
        return Ok(());
    };
    load(items, read)?;
    for item in items.values_mut() {
        if let Some(Value::Object(content)) = item.pointer_mut("/params/content") {
            tabled(content, &assets, read)?;
        }
    }
    tabled(items, &assets, read)
}

fn tabled(
    items: &mut Map<String, Value>,
    assets: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<(), Refused> {
    for (id, item) in items.iter_mut() {
        if grid::is_grid(item) {
            grid::tabled((id, item), assets, read)?;
            continue;
        }
        let Some(name) = item
            .pointer("/params/shapes")
            .and_then(Value::as_str)
            .map(str::to_string)
        else {
            continue;
        };
        if !is_regions(item) {
            continue;
        }
        let path = format!("items/{id}/params");
        let Some(sha) = assets[&name]["sha256"].as_str() else {
            return refuse("ref_unresolved", format!("{path}/shapes"));
        };
        let shapes = loaded(sha, read, &path)?;
        let table = Table::of(&shapes);
        let keys = Cells::Texts(shapes.regions.iter().map(|r| r.key.clone()).collect());
        let all: Vec<usize> = (0..table.periods.len()).collect();
        let mut columns = Map::from_iter([
            ("key".to_string(), column(&keys, &table.regions)),
            (
                "period".to_string(),
                column(&Cells::Numbers(table.periods.clone()), &all),
            ),
        ]);
        let taken: BTreeSet<String> = columns.keys().cloned().collect();
        for (field, given) in object_or_empty(item.pointer("/params/columns")) {
            let at = format!("{path}/columns/{field}");
            if taken.contains(field) {
                return refuse("bad_column", at);
            }
            let from = given.get("from").and_then(Value::as_str) == Some(&name);
            let source = given.get("column").and_then(Value::as_str);
            let held = source.and_then(|c| shapes.columns.iter().find(|(n, _)| n == c));
            match held.filter(|_| from) {
                Some((_, cells)) => columns.insert(field.clone(), column(cells, &table.rows)),
                None => return refuse("ref_unresolved", format!("{at}/column")),
            };
        }
        let p = &mut item["params"];
        p["shapes"] = json!({"asset": name, "sha256": sha});
        p["n"] = json!(all.len());
        p["key"] = json!("key");
        p["columns"] = Value::Object(columns);
    }
    Ok(())
}
