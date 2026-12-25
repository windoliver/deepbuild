use std::sync::Arc;

use deep_canvas::ops;
use deep_canvas_geo::projection::RADIUS_KM;
use deep_canvas_geo::{cells, layer, Atlas};
use serde_json::{json, Map, Value};

use super::encode::{encoded, lon_lat, prop_number, scaled_color, Encoded, Props};
use super::{geo, nice_of, role, rows, step_of, BoundRows, Drawing, Scale};
use crate::grid_image::Drawn;
use crate::path::Verb;
use crate::places::cluster::{self, Level, Part, Rule};
use crate::places::heat::{self, Cells, Heat};
use crate::places::hex::{self, Cell, Cut};
use crate::places::{Facing, Field, Given, Ground, View};
use crate::scene::{
    object_or_empty, refuse, Fill, ImageFit, ImageSampling, Mark, Palette, Refused, Rgb,
};
use crate::story::{self, Rows};

pub mod counts;
pub mod price;

pub const NAMES: [&str; 3] = ["cluster", "bin.hex", "heat"];
pub const LOST: &str = "density.lost";
pub const TWICE: &str = "density.twice";
pub const CONSERVE: &str = "density.conserve";

const DEEPEST: i32 = 16;
const WITHIN: f64 = 0.01;
const ARC_DEG: f64 = 2.0;
const STRAYS: f64 = 6.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wrong {
    AntimeridianDrop,
    RowDrawnTwice,
    HeatDomainPerFrame,
    CountLabelRounds,
}

impl Wrong {
    pub fn named(name: &str) -> Option<Wrong> {
        Some(match name {
            "antimeridian_drop" => Wrong::AntimeridianDrop,
            "row_drawn_twice" => Wrong::RowDrawnTwice,
            "heat_domain_per_frame" => Wrong::HeatDomainPerFrame,
            "count_label_rounds" => Wrong::CountLabelRounds,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Size {
    Px(f64),
    Km(f64),
}

#[derive(Clone, Debug, PartialEq)]
enum Measure {
    Count,
    Sum(String),
    Mean(String),
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Grid {
    Plane(Size),
    H3(u8),
}

#[derive(Clone, Debug, PartialEq)]
enum Kind {
    Cluster(Rule),
    Hex {
        grid: Grid,
        measure: Measure,
        per_area: bool,
    },
    Heat {
        sigma: Size,
        cell_px: f64,
        domain: Option<[f64; 2]>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Column {
    Count,
    Sum,
    Value,
    Density,
}

#[derive(Clone, Debug)]
struct Through {
    column: Column,
    scale: Option<Scale>,
    settles: Option<bool>,
}

#[derive(Clone, Debug)]
enum Reads<T> {
    Fixed(T),
    By(Box<Through>),
}

#[derive(Debug)]
pub struct Held {
    pub id: String,
    kind: Kind,
    pub field: Arc<Field>,
    values: Vec<f64>,
    map: Option<Arc<Atlas>>,
    by: [f64; 2],
    spatial: bool,
    size: Reads<f64>,
    spread: f64,
    widest: f64,
    color: Reads<Rgb>,
    palette: Palette,
    wrong: Option<Wrong>,
}

#[derive(Clone, Copy, Debug, Default)]
struct Told {
    count: f64,
    sum: f64,
    value: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Group {
    pub key: String,
    pub count: u32,
    pub sum: f64,
    pub value: f64,
    pub members: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Broken {
    pub code: &'static str,
    pub actual: Value,
}

fn number(v: Option<&Value>, least: f64) -> Option<f64> {
    v?.as_f64().filter(|v| v.is_finite() && *v > least)
}

fn size_of(v: Option<&Value>) -> Option<Size> {
    let held = v?.as_object().filter(|o| o.len() == 1)?;
    let (unit, n) = held.iter().next()?;
    let n = number(Some(n), 0.0)?;
    match unit.as_str() {
        "px" => Some(Size::Px(n)),
        "km" => Some(Size::Km(n)),
        _ => None,
    }
}

fn measure_of(v: Option<&Value>) -> Option<Measure> {
    let Some(v) = v.filter(|v| *v != "count") else {
        return Some(Measure::Count);
    };
    let held = v.as_object().filter(|o| o.len() == 1)?;
    let (name, column) = held.iter().next()?;
    let column = column.as_str()?.to_string();
    match name.as_str() {
        "sum" => Some(Measure::Sum(column)),
        "mean" => Some(Measure::Mean(column)),
        _ => None,
    }
}

fn weight_of(v: Option<&Value>) -> Option<Option<String>> {
    match v {
        None => Some(None),
        Some(Value::String(column)) => Some(Some(column.clone())),
        Some(v) => (v.as_f64() == Some(1.0)).then_some(None),
    }
}

fn kind_of(name: &str, f: &Map<String, Value>) -> Result<Kind, &'static str> {
    let known: &[&str] = match name {
        "cluster" => &["radius", "min_points", "weight", "max_bucket"],
        "bin.hex" => &["size", "grid", "value", "per_area"],
        _ => &["sigma", "weight", "grid", "domain"],
    };
    if f.keys().any(|k| !known.contains(&k.as_str())) {
        return Err("");
    }
    let whole = |k: &str, or: u64, most: u64| match f.get(k) {
        None => Some(or),
        Some(v) => v.as_u64().filter(|n| *n <= most),
    };
    match name {
        "cluster" => Ok(Kind::Cluster(Rule {
            radius: match f.get("radius") {
                None => 40.0,
                v => number(v, 0.0).ok_or("/radius")?,
            },
            least: whole("min_points", 2, u64::from(u16::MAX))
                .filter(|n| *n >= 2)
                .ok_or("/min_points")? as usize,
            max: whole("max_bucket", DEEPEST as u64, DEEPEST as u64).ok_or("/max_bucket")? as i32,
        })),
        "bin.hex" => {
            let h3 = f.get("grid").and_then(|g| g.get("h3"));
            let grid = match (f.get("grid"), h3) {
                (_, Some(h3)) => {
                    let n = h3["resolution"].as_u64();
                    let n = n.filter(|n| cells::resolution(*n).is_some());
                    Grid::H3(n.ok_or("/grid/h3/resolution")? as u8)
                }
                (None, _) => Grid::Plane(size_of(f.get("size")).ok_or("/size")?),
                (Some(v), _) if v == "plane" => Grid::Plane(size_of(f.get("size")).ok_or("/size")?),
                _ => return Err("/grid"),
            };
            Ok(Kind::Hex {
                grid,
                measure: measure_of(f.get("value")).ok_or("/value")?,
                per_area: match f.get("per_area") {
                    None => false,
                    Some(v) => v.as_bool().ok_or("/per_area")?,
                },
            })
        }
        _ => Ok(Kind::Heat {
            sigma: size_of(f.get("sigma")).ok_or("/sigma")?,
            cell_px: match f.get("grid") {
                None => 2.0,
                v => number(v, 0.0).ok_or("/grid")?,
            },
            domain: match f.get("domain").map(|d| d.as_array().map(Vec::as_slice)) {
                None => None,
                Some(Some([lo, hi])) => {
                    let lo = lo.as_f64().filter(|v| *v >= 0.0).ok_or("/domain")?;
                    Some([lo, number(Some(hi), lo).ok_or("/domain")?])
                }
                Some(_) => return Err("/domain"),
            },
        }),
    }
}

type Read = (Kind, Option<String>, String);

fn transform(p: &Map<String, Value>, path: &str) -> Result<Option<Read>, Refused> {
    let list = story::listed(p, path)?;
    let Some(at) = list.iter().position(|t| NAMES.contains(&t.0)) else {
        return Ok(None);
    };
    let (name, fields, tpath) = &list[at];
    if at + 1 != list.len() {
        return refuse("bad_transform", format!("{path}/transforms/{}", at + 1));
    }
    let bad = |at: &str| Refused {
        code: "bad_transform",
        path: format!("{tpath}{at}"),
    };
    let weight = weight_of(fields.get("weight")).ok_or_else(|| bad("/weight"))?;
    let kind = kind_of(name, fields).map_err(bad)?;
    let mark = p.get("mark").and_then(Value::as_str).unwrap_or("point");
    let drawn = match kind {
        Kind::Cluster(_) => matches!(mark, "point" | "symbol"),
        _ => mark == "area",
    };
    if !drawn {
        return refuse("out_of_range", format!("{path}/mark"));
    }
    Ok(Some((kind, weight, tpath.clone())))
}

pub fn is_grouped(item: &Value) -> bool {
    let list = item.pointer("/params/transforms").and_then(Value::as_array);
    let named = |t: &Value| NAMES.iter().any(|n| t.get(n).is_some());
    item["kind"] == "marks@1" && list.is_some_and(|l| l.iter().any(named))
}

impl Kind {
    fn columns(&self) -> &'static [(&'static str, Column)] {
        match self {
            Kind::Cluster(_) => &[("count", Column::Count), ("sum", Column::Sum)],
            Kind::Hex { .. } => &[("count", Column::Count), ("value", Column::Value)],
            Kind::Heat { .. } => &[("density", Column::Density)],
        }
    }
}

fn through(
    e: &Value,
    kind: &Kind,
    items: &Map<String, Value>,
    path: &str,
) -> Result<Box<Through>, Refused> {
    let name = e["column"].as_str().unwrap_or_default();
    let held = kind.columns().iter().find(|c| c.0 == name);
    let Some((_, column)) = held else {
        return refuse("ref_unresolved", format!("{path}/column"));
    };
    let Some(id) = e.get("scale").and_then(Value::as_str) else {
        return Ok(Box::new(Through {
            column: *column,
            scale: None,
            settles: None,
        }));
    };
    let mut item = match items.get(id) {
        Some(item) if item["kind"] == "scale@1" => item.clone(),
        _ => return refuse("ref_unresolved", format!("{path}/scale")),
    };
    let nice = item["params"]["nice"].as_bool().unwrap_or(true);
    let settles = item["params"].get("domain").is_none().then_some(nice);
    if settles.is_some() {
        item["params"]["domain"] = json!([0.0, 1.0]);
    }
    Ok(Box::new(Through {
        column: *column,
        scale: Some(Scale::read(id, &item, items)?),
        settles,
    }))
}

impl Scale {
    fn over(&self, domain: [f64; 2], nice: bool) -> Scale {
        let step = self.ticks.unwrap_or_else(|| step_of(self.kind, domain));
        let domain = if nice {
            nice_of(self.kind, domain, step)
        } else {
            domain
        };
        self.resting(domain)
    }
}

impl Reads<f64> {
    fn sized(&self, told: &Told) -> f64 {
        match self {
            Reads::Fixed(v) => *v,
            Reads::By(t) => {
                let v = t.told(told);
                t.scale.as_ref().map_or(v, |s| s.map(v)).max(0.0)
            }
        }
    }
}

impl Through {
    fn over(&mut self, most: f64) {
        if let (Some(scale), Some(nice)) = (&mut self.scale, self.settles) {
            *scale = scale.over([0.0, if most > 0.0 { most } else { 1.0 }], nice);
        }
    }

    fn told(&self, told: &Told) -> f64 {
        match self.column {
            Column::Count => told.count,
            Column::Sum => told.sum,
            Column::Value | Column::Density => told.value,
        }
    }
}

fn placed(
    props: &Props,
    how: &geo::How,
    path: &str,
) -> Result<(Ground, Option<Arc<Atlas>>), Refused> {
    match (props.get("x"), props.get("y"), &how.view.facing) {
        (Some(Encoded::Geo { map, axis: 0, .. }), Some(Encoded::Geo { axis: 1, .. }), None) => {
            Ok((
                Ground::Map(Box::new(map.projection.clone())),
                Some(map.clone()),
            ))
        }
        (
            Some(Encoded::Geo { map, axis: 0, .. }),
            Some(Encoded::Geo { axis: 1, .. }),
            Some(Facing { radius, .. }),
        ) => Ok((Ground::Ball { radius: *radius }, Some(map.clone()))),
        (Some(Encoded::Geo { .. }), ..) | (_, Some(Encoded::Geo { .. }), _) => {
            refuse("bad_encode", format!("{path}/encode"))
        }
        _ => Ok((Ground::Page, None)),
    }
}

fn keyed_cells(kind: &Kind, props: &Props) -> bool {
    let h3 = matches!(
        kind,
        Kind::Hex {
            grid: Grid::H3(_),
            ..
        }
    );
    h3 && !props.contains_key("x") && !props.contains_key("y")
}

pub fn told(
    of: (&str, &Value, &Map<String, Value>),
    wrong: Option<Wrong>,
) -> Result<Option<Held>, Refused> {
    let how = geo::How {
        wrong: wrong.map(geo::Wrong::Grouped),
        ..geo::How::default()
    };
    read(of, None, [0.0; 2], &BoundRows::new(), how)
}

pub fn reader(
    scale: &str,
    items: &Map<String, Value>,
    palette: &Palette,
) -> Result<Option<Held>, Refused> {
    let reads = |(_, item): &(&String, &Value)| {
        is_grouped(item) && item["params"]["encode"]["role"]["scale"] == scale
    };
    let Some((id, item)) = items.iter().find(reads) else {
        return Ok(None);
    };
    let of = (id.as_str(), item, items);
    read(
        of,
        Some(palette),
        [0.0; 2],
        &BoundRows::new(),
        geo::How::default(),
    )
}

pub fn read(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    palette: Option<&Palette>,
    pos: [f64; 2],
    bound: &BoundRows,
    how: geo::How,
) -> Result<Option<Held>, Refused> {
    let path = format!("items/{id}/params");
    let p = object_or_empty(item.get("params"));
    let Some((kind, weight, tpath)) = transform(p, &path)? else {
        return Ok(None);
    };
    let rows = rows(id, item, items, bound)?;
    let encode = object_or_empty(p.get("encode"));
    let mut own = p.clone();
    own.insert(
        "encode".into(),
        Value::Object(
            (encode.iter())
                .filter(|(k, _)| matches!(k.as_str(), "x" | "y"))
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect(),
        ),
    );
    let mut props = encoded(&own, &rows, items, &path)?;
    geo::onto(&mut props, how.sheet);
    let (ground, map) = if keyed_cells(&kind, &props) {
        let map = match how.sheet {
            Some(sheet) => Some(sheet.clone()),
            None => Atlas::beside(items, item).and_then(|m| Atlas::read(m, &items[m]).ok()),
        };
        let Some(map) = map.map(Arc::new) else {
            return refuse("ref_unresolved", format!("{path}/encode"));
        };
        let ground = match &how.view.facing {
            Some(facing) => Ground::Ball {
                radius: facing.radius,
            },
            None => Ground::Map(Box::new(map.projection.clone())),
        };
        (ground, Some(map))
    } else {
        placed(&props, &how, &path)?
    };
    let geo_only = match &kind {
        Kind::Cluster(_) => None,
        Kind::Hex { grid, per_area, .. } => match grid {
            Grid::H3(_) => Some("/grid"),
            Grid::Plane(_) if matches!(ground, Ground::Ball { .. }) => {
                return refuse("bad_transform", format!("{tpath}/grid"))
            }
            Grid::Plane(Size::Km(_)) => Some("/size"),
            Grid::Plane(_) => per_area.then_some("/per_area"),
        },
        Kind::Heat { sigma, .. } => matches!(sigma, Size::Km(_)).then_some("/sigma"),
    };
    if let (Some(at), Ground::Page) = (geo_only, &ground) {
        return refuse("bad_transform", format!("{tpath}{at}"));
    }
    let column = |name: &str, at: &str| match rows.columns.get(name) {
        Some(c) => Ok(c),
        None => refuse("ref_unresolved", format!("{tpath}{at}")),
    };
    let weights = match &weight {
        Some(name) => Some(column(name, "/weight")?),
        None => None,
    };
    let valued = match &kind {
        Kind::Hex {
            measure: Measure::Sum(name) | Measure::Mean(name),
            ..
        } => Some(column(name, "/value")?),
        _ => None,
    };
    let (mut given, mut values) = (Vec::with_capacity(rows.keys.len()), Vec::new());
    for (i, key) in rows.keys.iter().enumerate() {
        if rows.hidden.contains(&i) || rows.opacity_of(i) <= 0.0 {
            continue;
        }
        let Some(at) = stands(&kind, &props, &rows, i, &map) else {
            if map.is_some() {
                continue;
            }
            return refuse("bad_encode", format!("{path}/encode"));
        };
        let facing = how.view.facing.as_ref();
        let facing = facing.filter(|_| matches!(kind, Kind::Cluster(_)));
        if facing.is_some_and(|f| !f.sees(deep_canvas_geo::line::unit_vector(at))) {
            continue;
        }
        let weight = match weights.map(|c| c.number(i)) {
            None => 1.0,
            Some(Some(w)) if w.is_finite() && w >= 0.0 => w,
            Some(_) => return refuse("out_of_range", format!("items/{id}#{key}")),
        };
        if let Some(column) = valued {
            match column.number(i).filter(|v| v.is_finite()) {
                Some(v) => values.push(v),
                None => continue,
            }
        }
        given.push(Given {
            row: i as u32,
            key: key.clone(),
            weight,
            at,
        });
    }
    let field = Field::held(ground, given, weight.is_some());
    let mark = p.get("mark").and_then(Value::as_str).unwrap_or("point");
    let paint = p.get("paint");
    let fill_role = paint
        .and_then(|pt| pt.get("fill").or(pt.get("stroke")))
        .and_then(|f| f.get("role"))
        .and_then(Value::as_str)
        .unwrap_or("ink");
    let rpath = format!("{path}/encode/role");
    let own_role = |name: &str, path: &str| palette.map_or(Ok([0; 3]), |p| role(p, name, path));
    let mut color = match encode.get("role") {
        Some(e) if e.get("column").is_some() => Reads::By(through(e, &kind, items, &rpath)?),
        Some(Value::String(name)) => Reads::Fixed(own_role(name, &rpath)?),
        Some(_) => return refuse("bad_encode", rpath),
        None => Reads::Fixed(own_role(fill_role, &format!("{path}/paint"))?),
    };
    let spath = format!("{path}/encode/size");
    let mut size = match encode.get("size") {
        Some(e) if e.get("column").is_some() => Reads::By(through(e, &kind, items, &spath)?),
        Some(v) => match number(Some(v), 0.0) {
            Some(v) => Reads::Fixed(v),
            None => return refuse("bad_encode", spath),
        },
        None => Reads::Fixed(if mark == "point" { 6.0 } else { 10.0 }),
    };
    if let Some(extra) = (encode.keys()).find(|k| !["x", "y", "role", "size"].contains(&k.as_str()))
    {
        return refuse("bad_encode", format!("{path}/encode/{extra}"));
    }
    let by = match &map {
        Some(map) => [map.at[0] + pos[0], map.at[1] + pos[1]],
        None => pos,
    };
    settle(&mut size, &field);
    settle(&mut color, &field);
    if matches!((&color, &kind), (Reads::Fixed(_), Kind::Heat { .. })) {
        return refuse("bad_encode", rpath);
    }
    let heaviest = (0..field.len() as u32).map(|i| field.weight(i));
    let lone = Told {
        count: 1.0,
        sum: heaviest.fold(0.0, f64::max),
        value: 1.0,
    };
    let whole = Held::told_of(field.len() as u32, field.whole());
    Ok(Some(Held {
        id: id.to_string(),
        kind,
        spread: size.sized(&lone),
        widest: size.sized(&whole),
        field,
        values,
        map,
        by,
        spatial: how.sheet.is_some(),
        size,
        color,
        palette: palette.cloned().unwrap_or_default(),
        wrong: how.grouped_wrong(),
    }))
}

fn stands(
    kind: &Kind,
    props: &Props,
    rows: &Rows,
    i: usize,
    map: &Option<Arc<Atlas>>,
) -> Option<[f64; 2]> {
    let at = if keyed_cells(kind, props) {
        cells::center(cells::named(&rows.keys[i])?)?
    } else if map.is_some() {
        lon_lat(props.get("x")?, rows, i)?
    } else {
        let at = [
            prop_number(props, rows, "x", i)?,
            prop_number(props, rows, "y", i)?,
        ];
        return at.iter().all(|v| v.is_finite()).then_some(at);
    };
    map.as_ref()?.projection.forward(at[0], at[1]).map(|_| at)
}

fn arc(ring: &[[f64; 2]]) -> Vec<[f64; 2]> {
    let mut out = Vec::with_capacity(ring.len());
    for (i, from) in ring.iter().enumerate() {
        let to = ring[(i + 1) % ring.len()];
        let [a, b] = [*from, to].map(deep_canvas_geo::line::unit_vector);
        let wide = ops::hypot(ops::hypot(b[0] - a[0], b[1] - a[1]), b[2] - a[2]);
        let turn = deep_canvas_geo::projection::wrapped(to[0] - from[0]).abs();
        let steps = (ops::deg(wide).max(turn) / ARC_DEG).ceil().max(1.0) as u32;
        out.push(*from);
        out.extend((1..steps).map(|k| {
            let t = f64::from(k) / f64::from(steps);
            deep_canvas_geo::line::lon_lat([0, 1, 2].map(|c| a[c] + (b[c] - a[c]) * t))
        }));
    }
    out
}

fn outline(lines: &[Vec<[f64; 2]>], by: [f64; 2]) -> Vec<Verb> {
    let mut verbs = Vec::new();
    for line in lines {
        for (k, p) in line.iter().enumerate() {
            let at = [p[0] + by[0], p[1] + by[1]];
            verbs.push(if k == 0 {
                Verb::Move(at)
            } else {
                Verb::Line(at)
            });
        }
        verbs.push(Verb::Close);
    }
    verbs
}

impl Held {
    pub fn bucket(&self, view: &View) -> i32 {
        let bucket = deep_canvas_geo::bucket(view.level.unwrap_or(view.zoom));
        match &self.kind {
            Kind::Cluster(rule) => bucket.min(rule.max),
            _ => bucket,
        }
    }

    pub fn clustered(&self, view: &View) -> Option<i32> {
        matches!(self.kind, Kind::Cluster(_)).then(|| self.bucket(view))
    }

    pub fn is_clusters(&self) -> bool {
        matches!(self.kind, Kind::Cluster(_))
    }

    fn is_heat(&self) -> bool {
        matches!(self.kind, Kind::Heat { .. })
    }

    fn level(&self, view: &View) -> Option<Arc<Level>> {
        let Kind::Cluster(rule) = &self.kind else {
            return None;
        };
        Some(self.field.level(rule, self.bucket(view)))
    }

    pub fn cluster(&self, view: &View) -> bool {
        let Kind::Cluster(rule) = &self.kind else {
            return false;
        };
        let fresh = !self.field.has_level(rule, self.bucket(view));
        if fresh {
            self.level(view);
        }
        fresh
    }

    fn px(&self, zoom: f64) -> f64 {
        if self.spatial {
            1.0
        } else {
            1.0 / zoom
        }
    }

    fn on(&self, at: [f64; 3]) -> Option<[f64; 2]> {
        match (&self.field.ground, &self.map) {
            (Ground::Ball { .. }, Some(map)) => {
                let [lon, lat] = deep_canvas_geo::line::lon_lat(at);
                let p = map.projection.forward(lon, lat)?;
                Some([p[0] + self.by[0], p[1] + self.by[1]])
            }
            _ => Some([at[0] + self.by[0], at[1] + self.by[1]]),
        }
    }

    fn colored(&self, told: &Told, most: Option<f64>) -> Result<Rgb, Refused> {
        match &self.color {
            Reads::Fixed(v) => Ok(*v),
            Reads::By(t) => {
                let path = format!("items/{}/params/encode/role", self.id);
                let mut t = t.clone();
                if let Some(most) = most {
                    t.over(most);
                }
                let Some(scale) = &t.scale else {
                    return refuse("bad_encode", path);
                };
                scaled_color(scale, Some(t.told(told)), None, &self.palette, &path)
            }
        }
    }

    fn told_of(count: u32, sum: f64) -> Told {
        Told {
            count: f64::from(count),
            sum,
            value: sum,
        }
    }

    fn part_told(&self, level: &Level, part: &Part, share: f64) -> [Told; 2] {
        let to = &level.clusters[part.cluster as usize];
        let settled = Self::told_of(level.run(to).len() as u32, level.sum(to));
        if share >= 1.0 {
            return [settled; 2];
        }
        [Self::told_of(part.was.count, part.was.sum), settled]
    }

    fn cluster_marks(&self, view: &View) -> Result<Vec<Mark>, Refused> {
        let Some(level) = self.level(view) else {
            return Ok(Vec::new());
        };
        let (field, spread) = (&self.field, self.spread);
        let share = cluster::share(view, level.bucket);
        let near = self.near(view, &level);
        let mut out = Vec::new();
        for cluster in &level.clusters {
            let parts = &level.parts[cluster.parts.start as usize..cluster.parts.end as usize];
            let far = |[x, y, w, h]: [f64; 4]| {
                let at = cluster.at;
                at[0] < x || at[1] < y || at[0] > x + w || at[1] > y + h
            };
            if near.is_some_and(far) && parts.iter().all(|p| p.over.is_none()) {
                continue;
            }
            let shown = if share >= 1.0 { &parts[..1] } else { parts };
            for part in shown {
                let at = level.place(&field.ground, part, view, spread);
                let Some(center) = self.on(at) else {
                    continue;
                };
                let [was, now] = self.part_told(&level, part, share);
                let mix = |a: f64, b: f64| a + (b - a) * share;
                let r =
                    mix(self.size.sized(&was), self.size.sized(&now)) / 2.0 * self.px(view.zoom);
                let (a, b) = (self.colored(&was, None)?, self.colored(&now, None)?);
                let color = if a == b || share >= 1.0 {
                    b
                } else {
                    crate::paint::rgb_of(crate::paint::oklab_mix(a, b, share))
                };
                let first = level.members[part.members.start as usize];
                out.push(Mark::Circle {
                    item: format!("{}#{}", self.id, field.keys[first as usize]),
                    center,
                    r,
                    inner_r: 0.0,
                    color,
                });
            }
        }
        Ok(out)
    }

    fn near(&self, view: &View, level: &Level) -> Option<[f64; 4]> {
        let (Kind::Cluster(rule), Some([x, y, w, h])) = (&self.kind, view.within) else {
            return None;
        };
        if matches!(self.field.ground, Ground::Ball { .. }) {
            return None;
        }
        let last = level.clusters.iter().filter_map(|c| c.fan).max();
        let fanned = last.map_or(0.0, |k| self.spread * ops::sqrt(f64::from(k) + 1.0));
        let strays = STRAYS * rule.radius / ops::powi(2.0, level.bucket);
        let by = strays + (self.widest + fanned) * self.px(view.zoom);
        let from = [x - self.by[0] - by, y - self.by[1] - by];
        Some([from[0], from[1], w + 2.0 * by, h + 2.0 * by])
    }

    fn u_per_km(&self) -> f64 {
        match &self.field.ground {
            Ground::Page => 0.0,
            Ground::Map(p) => p.unit / RADIUS_KM,
            Ground::Ball { radius } => radius / RADIUS_KM,
        }
    }

    fn across(&self, size: Size, bucket: i32) -> f64 {
        match size {
            Size::Px(px) => px / ops::powi(2.0, bucket),
            Size::Km(km) => km * self.u_per_km(),
        }
    }

    fn cut(&self, bucket: i32) -> Option<Cut> {
        match &self.kind {
            Kind::Hex { grid, .. } => Some(match grid {
                Grid::H3(resolution) => Cut::Sphere {
                    resolution: *resolution,
                },
                Grid::Plane(size) => Cut::Plane {
                    across: self.across(*size, bucket),
                },
            }),
            _ => None,
        }
    }

    fn ring_of(&self, cell: &Cell, across: f64) -> Option<Vec<[f64; 2]>> {
        match cell {
            Cell::Sphere(cell) => cells::ring(*cell),
            Cell::Axial(cell) => {
                let map = self.map.as_ref()?;
                let ring = hex::ring(*cell, across);
                let edge = |k: usize, t: f64| {
                    let (a, b) = (ring[k], ring[(k + 1) % hex::SIDES]);
                    let at = [0, 1].map(|c| a[c] + (b[c] - a[c]) * t);
                    map.projection.inverse(at)
                };
                Some(
                    (0..hex::SIDES * 8)
                        .filter_map(|k| edge(k / 8, (k % 8) as f64 / 8.0))
                        .collect(),
                )
            }
        }
    }

    fn bins(&self, bucket: i32) -> Vec<(Cell, Told, Vec<u32>)> {
        let (
            Some(cut),
            Kind::Hex {
                measure, per_area, ..
            },
        ) = (self.cut(bucket), &self.kind)
        else {
            return Vec::new();
        };
        let across = match cut {
            Cut::Plane { across } => across,
            Cut::Sphere { .. } => 0.0,
        };
        let held = self.field.cells(cut);
        let bin = |(cell, run): &(Cell, std::ops::Range<u32>)| {
            let members = &held.members[run.start as usize..run.end as usize];
            let n = members.len() as f64;
            let sum = || {
                members
                    .iter()
                    .map(|i| self.values[*i as usize])
                    .sum::<f64>()
            };
            let value = match measure {
                Measure::Count => n,
                Measure::Sum(_) => sum(),
                Measure::Mean(_) => sum() / n,
            };
            let area = match per_area {
                true => self
                    .ring_of(cell, across)
                    .map_or(f64::NAN, |r| cells::area_km2(&r)),
                false => 1.0,
            };
            let told = Told {
                count: n,
                sum: n,
                value: value / area,
            };
            (*cell, told, members.to_vec())
        };
        held.cells.iter().map(bin).collect()
    }

    fn hex_marks(&self, view: &View) -> Result<Vec<Mark>, Refused> {
        let bucket = self.bucket(view);
        let bins = self.bins(bucket);
        let most = self.most_told(&bins);
        let across = match self.cut(bucket) {
            Some(Cut::Plane { across }) => across,
            _ => 0.0,
        };
        let mut out = Vec::with_capacity(bins.len());
        for (cell, told, _) in &bins {
            let lines = match (cell, &self.map) {
                (Cell::Axial(at), _) => vec![hex::ring(*at, across).to_vec()],
                (Cell::Sphere(cell), Some(map)) => {
                    let ring = cells::ring(*cell).unwrap_or_default();
                    layer::ring(&map.projection, &arc(&ring))
                }
                _ => Vec::new(),
            };
            if lines.is_empty() {
                continue;
            }
            out.push(Mark::Shape {
                item: format!("{}#{}", self.id, cell.written()),
                verbs: outline(&lines, self.by),
                fill: Some((Fill::Solid(self.colored(told, Some(most))?), 1.0)),
                stroke: None,
            });
        }
        Ok(out)
    }

    fn most_told(&self, bins: &[(Cell, Told, Vec<u32>)]) -> f64 {
        let Reads::By(t) = &self.color else {
            return 0.0;
        };
        bins.iter().map(|b| t.told(&b.1)).fold(0.0, f64::max)
    }

    fn sigma(&self, bucket: i32) -> Option<f64> {
        let Kind::Heat { sigma, .. } = &self.kind else {
            return None;
        };
        let u = self.across(*sigma, bucket);
        Some(match &self.field.ground {
            Ground::Page => u,
            Ground::Map(p) => ops::deg(u / p.unit),
            Ground::Ball { radius } => ops::deg(u / radius),
        })
    }

    pub fn unit(&self) -> &'static str {
        match self.field.ground {
            Ground::Page => "per px²",
            _ => "per km²",
        }
    }

    pub fn heat(&self, view: &View) -> Result<Option<Heat>, Refused> {
        let bucket = self.bucket(view);
        let (
            Some(sigma),
            Kind::Heat {
                cell_px, domain, ..
            },
            Reads::By(role),
        ) = (self.sigma(bucket), &self.kind, &self.color)
        else {
            return Ok(None);
        };
        let scaled = match self.field.ground {
            Ground::Page => ops::powi(4.0, -bucket),
            _ => 1.0,
        };
        let mut role = role.clone();
        match domain {
            Some(domain) => {
                role.scale = role.scale.map(|s| s.over(*domain, false));
            }
            None if role.settles.is_some() => role.over(self.field.most(sigma) * scaled),
            None => {}
        }
        let path = format!("items/{}/params/encode/role", self.id);
        let Some(scale) = role.scale.filter(Scale::ramp) else {
            return refuse("bad_encode", path);
        };
        let [lo, hi] = scale.domain;
        let mut ramp = Vec::with_capacity(heat::STOPS);
        for k in 0..heat::STOPS {
            let v = lo + (hi - lo) * k as f64 / (heat::STOPS - 1) as f64;
            ramp.push(crate::paint::rgb_of(scale.lab(v, &self.palette, &path)?));
        }
        let key = format!(
            "heat:{}:{sigma:?}:{cell_px:?}:{:?}:{:?}:{:?}",
            self.field.id(),
            scale.domain,
            ramp,
            self.by
        );
        Ok(Some(Heat {
            field: self.field.clone(),
            sigma,
            cell_px: *cell_px,
            scaled,
            domain: scale.domain,
            ramp: heat::faded(&ramp),
            by: self.by,
            key: deep_canvas::canon::sha256_hex(key.as_bytes()),
        }))
    }

    fn heat_marks(&self, view: &View) -> Result<Vec<Mark>, Refused> {
        let Some(heat) = self.heat(view)?.filter(|h| !h.field.is_empty()) else {
            return Ok(Vec::new());
        };
        let asset = format!("grid:{}", heat.key);
        let bounds = heat.bounds();
        Ok(vec![Mark::Image {
            item: self.id.clone(),
            asset,
            bounds,
            fit: ImageFit::Fill,
            sampling: ImageSampling::Linear,
            crop: None,
            opacity: 1.0,
            adjust: crate::paint::Adjust::default(),
            tile: None,
            turn: 0.0,
            grid: Some(Arc::new(Drawn::of_heat(heat, bounds))),
        }])
    }

    pub fn marks(&self, view: &View) -> Result<Vec<Mark>, Refused> {
        match &self.kind {
            Kind::Cluster(_) => self.cluster_marks(view),
            Kind::Hex { .. } => self.hex_marks(view),
            Kind::Heat { .. } => self.heat_marks(view),
        }
    }

    pub fn drawn(&self, view: &View) -> Result<Drawing, Refused> {
        Ok(Drawing {
            marks: self.marks(view)?,
            ..Drawing::default()
        })
    }

    fn keys(&self, members: &[u32]) -> Vec<String> {
        (members.iter())
            .map(|i| self.field.keys[*i as usize].clone())
            .collect()
    }

    pub fn groups(&self, bucket: i32) -> Vec<Group> {
        let view = View::from(ops::powi(2.0, bucket));
        if let Some(level) = self.level(&view) {
            let group = |c: &cluster::Cluster| {
                let run = &level.members[level.run(c)];
                Group {
                    key: self.field.keys[run[0] as usize].clone(),
                    count: run.len() as u32,
                    sum: level.sum(c),
                    value: level.sum(c),
                    members: self.keys(run),
                }
            };
            return level.clusters.iter().map(group).collect();
        }
        let group = |(cell, told, members): (Cell, Told, Vec<u32>)| Group {
            key: cell.written(),
            count: members.len() as u32,
            sum: told.sum,
            value: told.value,
            members: self.keys(&members),
        };
        self.bins(bucket).into_iter().map(group).collect()
    }

    pub fn conserved(&self, bucket: i32) -> Vec<Broken> {
        let lost = |bucket: i32, expected: Value, drawn: Value| Broken {
            code: LOST,
            actual: json!({
                "set": self.id, "bucket": bucket, "expected": expected, "drawn": drawn,
            }),
        };
        let buckets = match &self.kind {
            Kind::Cluster(rule) => 0..=rule.max,
            Kind::Hex {
                grid: Grid::Plane(Size::Px(_)),
                ..
            } => 0..=DEEPEST,
            _ => bucket..=bucket,
        };
        let (mut out, mut twice) = (Vec::new(), std::collections::BTreeSet::new());
        for bucket in buckets {
            if let Some(sigma) = self.sigma(bucket) {
                let (expected, drawn) = (self.field.whole(), self.field.mass(sigma));
                if (drawn - expected).abs() > WITHIN * expected {
                    out.push(lost(bucket, json!(expected), json!(drawn)));
                }
                continue;
            }
            let members = match (&self.kind, self.cut(bucket)) {
                (Kind::Cluster(rule), _) => {
                    let wrong = match self.wrong {
                        Some(Wrong::AntimeridianDrop) => Some(cluster::Wrong::AntimeridianDrop),
                        Some(Wrong::RowDrawnTwice) => Some(cluster::Wrong::RowDrawnTwice),
                        _ => None,
                    };
                    Level::alone(&self.field, rule, bucket, wrong).members
                }
                (_, Some(cut)) => self.field.cells(cut).members.clone(),
                _ => Vec::new(),
            };
            let mut seen = vec![false; self.field.len()];
            for i in &members {
                if std::mem::replace(&mut seen[*i as usize], true) {
                    twice.insert(*i);
                }
            }
            let drawn = seen.iter().filter(|s| **s).count();
            if drawn != seen.len() {
                out.push(lost(bucket, json!(seen.len()), json!(drawn)));
            }
        }
        out.extend(twice.into_iter().map(|i| Broken {
            code: TWICE,
            actual: json!({"set": self.id, "row": self.field.keys[i as usize]}),
        }));
        out
    }

    fn framed(&self, heat: &mut Heat, view: &View, rect: [f64; 4]) {
        if self.wrong == Some(Wrong::HeatDomainPerFrame) {
            let seen = heat.density(&Cells::covering(rect, heat.cell_px / view.zoom));
            heat.domain[1] = seen.iter().fold(0.0, |most, v| f64::from(*v).max(most));
        }
    }

    pub fn picked(
        &self,
        (view, rect): (&View, [f64; 4]),
        name: Option<&str>,
        at: [f64; 2],
    ) -> Result<Value, Refused> {
        if let Some(mut heat) = self.heat(view)? {
            self.framed(&mut heat, view, rect);
            let cells = Cells {
                from: at.map(|v| v - heat.cell_px / view.zoom / 2.0),
                side: [heat.cell_px / view.zoom; 2],
                size: [1, 1],
            };
            let density = f64::from(heat.density(&cells)[0]);
            let [r, g, b, _] = heat.color(density);
            return Ok(json!({"id": self.id, "density": density, "color": [r, g, b]}));
        }
        let key = name.and_then(|n| n.strip_prefix(&self.id)?.strip_prefix('#'));
        let Some(key) = key else {
            return Ok(Value::Null);
        };
        let bucket = self.bucket(view);
        let members = match self.level(view) {
            Some(level) => {
                let own = level.clusters.iter().find(|c| {
                    let run = &level.members[level.run(c)];
                    run.iter().any(|i| self.field.keys[*i as usize] == key)
                });
                own.map(|c| self.keys(&level.members[level.run(c)]))
            }
            None => (self.groups(bucket).into_iter())
                .find(|g| g.key == key)
                .map(|g| g.members),
        };
        let id = match self.kind {
            Kind::Cluster(_) => members.as_ref().map(|m| format!("{}#{}", self.id, m[0])),
            _ => name.map(str::to_string),
        };
        Ok(members.map_or(Value::Null, |keys| json!({"id": id, "keys": keys})))
    }

    pub fn report(
        &self,
        view: &View,
        rect: [f64; 4],
        shown: &dyn Fn([f64; 2]) -> [f64; 2],
    ) -> Result<Map<String, Value>, Refused> {
        let mut out = Map::new();
        if let Some(mut heat) = self.heat(view)? {
            self.framed(&mut heat, view, rect);
            let cells = Cells::covering(rect, heat.cell_px / view.zoom);
            let density = heat.density(&cells);
            let bytes: Vec<u8> = density.iter().flat_map(|v| v.to_le_bytes()).collect();
            out.insert(
                "heat".into(),
                json!({
                    "grid": cells.size, "px": heat.cell_px, "unit": self.unit(),
                    "domain": heat.domain, "density": deep_canvas::base64::encode(&bytes),
                }),
            );
            return Ok(out);
        }
        let told = |at: [f64; 3]| json!(self.on(at).map(shown));
        out.extend(self.gathered(view, &told));
        Ok(out)
    }

    pub fn report_in_space(
        &self,
        view: &View,
        on: &dyn Fn([f64; 3]) -> [f64; 3],
    ) -> Map<String, Value> {
        let told = |at: [f64; 3]| {
            let at = match &self.field.ground {
                Ground::Ball { radius } => at.map(|v| v * radius),
                _ => [at[0], 0.0, at[1]],
            };
            json!(on(at))
        };
        self.gathered(view, &told)
    }

    fn gathered(&self, view: &View, told: &dyn Fn([f64; 3]) -> Value) -> Map<String, Value> {
        let mut out = Map::new();
        if matches!(self.kind, Kind::Hex { .. }) {
            let bins = self.groups(self.bucket(view)).into_iter().map(|g| {
                json!({
                    "cell": g.key, "count": g.count, "value": g.value, "members": g.members,
                })
            });
            out.insert("bins".into(), bins.collect());
            return out;
        }
        let Some(level) = self.level(view) else {
            return out;
        };
        let ground = &self.field.ground;
        let (mut clusters, mut singles) = (Vec::new(), Vec::new());
        for c in &level.clusters {
            let run = &level.members[level.run(c)];
            let key = &self.field.keys[run[0] as usize];
            if run.len() < 2 {
                singles.push(key.clone());
                continue;
            }
            clusters.push(json!({
                "key": key, "count": run.len(), "sum": level.sum(c),
                "at": told(level.rests(ground, c, view, self.spread)),
                "members": self.keys(run),
            }));
        }
        let mut places = Map::new();
        for part in &level.parts {
            let at = told(level.place(ground, part, view, self.spread));
            for i in &level.members[part.members.start as usize..part.members.end as usize] {
                places.insert(self.field.keys[*i as usize].clone(), at.clone());
            }
        }
        out.insert("bucket".into(), json!(level.bucket));
        out.insert("clusters".into(), Value::Array(clusters));
        out.insert("singles".into(), json!(singles));
        out.insert("places".into(), Value::Object(places));
        out
    }
}

fn settle<T>(reads: &mut Reads<T>, field: &Field) {
    if let Reads::By(through) = reads {
        match through.column {
            Column::Count => through.over(field.len() as f64),
            Column::Sum => through.over(field.whole()),
            Column::Value | Column::Density => {}
        }
    }
}

#[cfg(test)]
mod tests;
