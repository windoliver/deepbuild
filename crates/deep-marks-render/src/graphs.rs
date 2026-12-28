//! Issue #399: `graph@1` and `label@1` where this crate draws a document. Each graph is laid out
//! from its nodes' measured sizes (a node that names an item takes that item's box, as the auto
//! layout measures it), its node labels are placed, then its edges are routed around its nodes,
//! its groups' titles and those labels; it then draws as marks2d's items: a box per node that
//! names no item, the named item moved to its node's place, a titled frame per group and a path per
//! route. Labels place last, against every mark the frame draws, by the graph module's placement.

use std::cell::RefCell;
use std::collections::BTreeMap;

use deep_canvas_graph::labels::{
    self, along, Along, Anchor, Avoid, BucketCache, Fold, Label, Placement, Spot, NODE_ANCHORS,
};
use deep_canvas_graph::route::{Obstacle, Point};
use deep_canvas_graph::view::{self, Drawn, Router};
use deep_canvas_marks::check::density;
use deep_canvas_marks::data::grouped::counts::Said;
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::places::{cluster, View};
use deep_canvas_marks::scene::{Frame, Mark};
use serde_json::{json, Map, Value};

/// Each graph item's view, by item ID.
pub(crate) type Graphs = BTreeMap<String, Drawn>;

/// What a route keeps clear of a node, a node label or a title by default (Route: clearance).
const CLEARANCE: f64 = 8.0;

thread_local! {
    static SHAPER: RefCell<deep_text::Shaper> = RefCell::new(deep_text::Shaper::new());
}

fn refused(code: &str, path: &str) -> Value {
    json!({"ok": false, "code": code, "path": path})
}

/// A graph's or a label's refusal code, as the document check raises it.
pub(crate) fn code(refusal: &Value) -> &'static str {
    const CODES: [&str; 8] = [
        "ref_unresolved",
        "layout.cycle",
        "layout.not_a_tree",
        "layout.seed_required",
        "layout.algo_unsupported",
        "graph.bad_edge",
        "graph.duplicate_id",
        "layout.relayout_needed",
    ];
    let code = refusal["code"].as_str().unwrap_or("");
    CODES.into_iter().find(|c| *c == code).unwrap_or("bad_doc")
}

pub(crate) fn point(pick: Option<&Value>) -> Option<Option<(f64, f64)>> {
    match pick {
        None => Some(None),
        Some(at) => Some(Some((at.get(0)?.as_f64()?, at.get(1)?.as_f64()?))),
    }
}

pub(crate) fn pick(mut answer: Value, at: Option<(f64, f64)>) -> Value {
    let nodes = answer.pointer("/graph/nodes").and_then(Value::as_object);
    if let (Some((x, y)), Some(nodes)) = (at, nodes) {
        let holds = |b: &Value| {
            let side = |k: usize| b[k].as_f64().unwrap_or(f64::NAN);
            x >= side(0) && x <= side(0) + side(2) && y >= side(1) && y <= side(1) + side(3)
        };
        let picked = nodes
            .iter()
            .rev()
            .find(|(_, b)| holds(b))
            .map(|(id, _)| id.clone());
        answer["graph"]["picked"] = json!(picked);
    }
    answer
}

fn kind(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

/// One label item as placement reads it, its target still a name.
struct Read {
    id: String,
    target: String,
    text: String,
    face: (String, f64),
    aim: Aim,
    glides: Option<i32>,
    label: Label,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Aim {
    Named,
    Cell,
    Cluster,
}

impl Read {
    fn arrived(&self, view: &View) -> f64 {
        let Some(bucket) = self.glides else {
            return 1.0;
        };
        let left = 1.0 - cluster::share(view, bucket);
        (1.0 - left / labels::FADE_MARGIN).max(0.0)
    }
}

fn read_label(id: &str, item: &Value) -> Result<Read, Value> {
    let path = format!("items/{id}/params");
    let p = &item["params"];
    let text = p["text"]
        .as_str()
        .ok_or_else(|| refused("bad_doc", &format!("{path}/text")))?;
    let along = match p.get("along") {
        None => None,
        Some(a) => Some(read_along(a).ok_or_else(|| refused("bad_doc", &format!("{path}/along")))?),
    };
    let target = match &along {
        Some((line, _)) => line.as_str(),
        None => p["target"]
            .as_str()
            .filter(|t| t.contains('#'))
            .ok_or_else(|| refused("bad_doc", &format!("{path}/target")))?,
    };
    let [w, h] = match p.get("size").and_then(Value::as_array).map(Vec::as_slice) {
        Some([w, h]) => match (w.as_f64(), h.as_f64()) {
            (Some(w), Some(h)) if w > 0.0 && h > 0.0 => [w, h],
            _ => return Err(refused("bad_doc", &format!("{path}/size"))),
        },
        _ => sized(text),
    };
    let anchors = match p.get("anchors") {
        None => NODE_ANCHORS.to_vec(),
        Some(Value::Array(list)) => list
            .iter()
            .map(|a| a.as_str().and_then(Anchor::read))
            .collect::<Option<Vec<_>>>()
            .ok_or_else(|| refused("bad_doc", &format!("{path}/anchors")))?,
        Some(_) => return Err(refused("bad_doc", &format!("{path}/anchors"))),
    };
    let fold = match p.get("fold").and_then(Value::as_str) {
        None => Fold::Dot,
        Some(f) => Fold::read(f).ok_or_else(|| refused("bad_doc", &format!("{path}/fold")))?,
    };
    let number = |k: &str, d: f64| p.get(k).and_then(Value::as_f64).unwrap_or(d);
    let zoom = match p.get("zoom").and_then(Value::as_array).map(Vec::as_slice) {
        Some([lo, hi]) => [
            lo.as_f64().unwrap_or(0.0),
            hi.as_f64().unwrap_or(f64::INFINITY),
        ],
        _ => [0.0, f64::INFINITY],
    };
    let face = (
        p.get("font")
            .and_then(Value::as_str)
            .unwrap_or("body")
            .to_string(),
        number("font_size", 12.0),
    );
    Ok(Read {
        id: id.to_string(),
        target: target.to_string(),
        text: text.to_string(),
        face,
        aim: Aim::Named,
        glides: None,
        label: Label {
            id: id.to_string(),
            target: [0.0; 4],
            w,
            h,
            priority: p.get("priority").and_then(Value::as_i64).map_or(0, |v| {
                v.clamp(i64::from(i16::MIN), i64::from(i16::MAX)) as i16
            }),
            needs_you: p.get("needs_you") == Some(&Value::Bool(true)),
            anchors,
            offset: number("offset", 4.0),
            padding: number("padding", 2.0),
            fold,
            zoom,
            along: along.map(|(_, a)| a),
        },
    })
}

const BESIDE: [Anchor; 4] = [Anchor::N, Anchor::E, Anchor::S, Anchor::W];

fn sized(text: &str) -> [f64; 2] {
    [text.chars().count() as f64 * 7.0, 14.0]
}

pub(crate) fn stop_zoom(bucket: i32) -> f64 {
    let whole = deep_canvas::ops::powi(2.0, bucket.div_euclid(2));
    match bucket.rem_euclid(2) {
        0 => whole,
        _ => whole * std::f64::consts::SQRT_2,
    }
}

pub(crate) fn counts(doc: &Map<String, Value>) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    (items.into_iter().flatten()).any(|(_, item)| density::target(item).is_some())
}

fn each_count(
    r: &Read,
    doc: &Map<String, Value>,
    (frame, zoom): (&Frame, f64),
) -> Result<Vec<Read>, Value> {
    let unresolved = || refused("ref_unresolved", &format!("items/{}/params/target", r.id));
    let owner = r.target.trim_end_matches("#*");
    let set = frame.grouped.iter().find(|set| set.id == owner);
    let set = set.ok_or_else(unresolved)?;
    let view = set.seen(&zoom.into());
    let bucket = set.held.bucket(&view);
    let said = (set.held).said(&r.text, bucket, density::marks_of(doc));
    let gliding = set.held.gliding(bucket);
    let mut boxes = BTreeMap::new();
    for drawn in frame.layers.iter().flat_map(|l| l.marks.iter()) {
        let name = drawn.mark.item();
        if name.strip_prefix(owner).is_some_and(|n| n.starts_with('#')) {
            boxes.insert(name.to_string(), drawn.extent());
        }
    }
    let aim = match set.held.clustered(&view) {
        Some(_) => Aim::Cluster,
        None => Aim::Cell,
    };
    let params = &doc["items"][&r.id]["params"];
    let fixed = params.get("size").is_some();
    let anchors = match params.get("anchors") {
        Some(_) => r.label.anchors.clone(),
        None => BESIDE.to_vec(),
    };
    let read = |one: Said| {
        let target = *boxes.get(&format!("{owner}#{}", one.key))?;
        let id = format!("{}#{}", r.id, one.key);
        let [w, h] = if fixed {
            [r.label.w, r.label.h]
        } else {
            sized(&one.text)
        };
        Some(Read {
            id: id.clone(),
            target: r.target.clone(),
            text: one.text,
            face: r.face.clone(),
            aim,
            glides: gliding.contains(one.key.as_str()).then_some(bucket),
            label: Label {
                id,
                target,
                w,
                h,
                anchors: anchors.clone(),
                ..r.label.clone()
            },
        })
    };
    let said = said.ok_or_else(unresolved)?;
    Ok(said.into_iter().filter_map(read).collect())
}

fn read_along(a: &Value) -> Option<(String, Along)> {
    let number = |k: &str, d: f64| match a.get(k) {
        None => Some(d),
        Some(v) => v.as_f64().filter(|v| v.is_finite()),
    };
    let repeat = match a.get("repeat") {
        None => None,
        Some(v) if v == "none" => None,
        Some(v) => Some(v.get("every")?.as_f64().filter(|e| *e > 0.0)?),
    };
    Some((
        a.get("path")?.as_str()?.to_string(),
        Along {
            path: Vec::new(),
            side: along::Side::read(a.get("side").map_or(Some("above"), Value::as_str)?)?,
            offset: number("offset", 3.0)?,
            stretches: u8::try_from(a.get("stretches").map_or(Some(7), Value::as_u64)?).ok()?,
            max_bend: number("max_bend", 30.0)?,
            repeat,
            advances: Vec::new(),
            graphemes: Vec::new(),
            ascent: 0.0,
            descent: 0.0,
        },
    ))
}

fn line_of(frame: &Frame, id: &str) -> Option<Vec<[f64; 2]>> {
    let (verbs, by) = frame
        .layers
        .iter()
        .flat_map(|l| &l.marks)
        .find_map(|d| match &d.mark {
            Mark::Path {
                item,
                geometry,
                offset,
                ..
            } if item == id => Some((&geometry.verbs, *offset)),
            Mark::Shape { item, verbs, .. } if item == id => Some((verbs, [0.0, 0.0])),
            _ => None,
        })?;
    let line = deep_canvas_marks::path::flatten(verbs, 0.05)
        .into_iter()
        .next()?;
    let mut points: Vec<[f64; 2]> = line
        .points
        .iter()
        .map(|p| [p[0] + by[0], p[1] + by[1]])
        .collect();
    if line.closed {
        points.push(*points.first()?);
    }
    Some(points)
}

fn shaped_along(
    r: &Read,
    ty: &deep_canvas_marks::scene::Type,
) -> Option<std::sync::Arc<deep_text::Shaped>> {
    let params = json!({"text": r.text, "font": r.face.0, "size": r.face.1});
    let spec =
        deep_canvas_marks::scene::text_spec_in("label", params.as_object()?, None, ty).ok()?;
    let spec = spec.shaper_spec()?;
    Some(SHAPER.with(|s| s.borrow_mut().shape(&spec)))
}

/// The labels of `items`, in ID order.
fn labels_of(items: &Map<String, Value>) -> Result<Vec<Read>, Value> {
    items
        .iter()
        .filter(|(_, i)| kind(i) == "label@1")
        .map(|(id, i)| read_label(id, i))
        .collect()
}

/// The size each node's named item draws at, as auto layout measures a frame, else its own box.
fn sizes(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    vectors: &crate::Vectors,
) -> BTreeMap<String, [f64; 2]> {
    let bound = doc.get("bound_values");
    let solved = SHAPER
        .with(|s| deep_canvas_marks::layout::solve_items(items, bound, &mut s.borrow_mut()))
        .unwrap_or_default();
    let mut out = BTreeMap::new();
    for g in items.values().filter(|i| kind(i) == "graph@1") {
        let nodes = g["params"]["graph"]["nodes"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        for n in nodes {
            let Some(named) = n.get("item").and_then(Value::as_str) else {
                continue;
            };
            let b = solved
                .get(named)
                .copied()
                .or_else(|| crate::place::box_of(doc, items, vectors, named));
            if let Some(b) = b {
                out.insert(named.to_string(), [b[2], b[3]]);
            }
        }
    }
    out
}

/// `items` with every graph laid out and drawn as marks2d's items, and each graph's view; labels
/// are left for [`place_labels`]. A graph's refusal is a drawing command's answer.
pub(crate) fn lower(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    vectors: &crate::Vectors,
    router: Router,
) -> Result<(Map<String, Value>, Graphs), Value> {
    let mut graphs = Graphs::new();
    if !items.values().any(|i| kind(i) == "graph@1") {
        return Ok((items.clone(), graphs));
    }
    let sizes = sizes(doc, items, vectors);
    let reads = labels_of(items)?;
    let frame = frame_box(doc);
    let mut out = items.clone();
    for (gid, g) in items.iter().filter(|(_, i)| kind(i) == "graph@1") {
        let path = format!("items/{gid}/params");
        let mut params = g["params"].clone();
        // A node that names an item takes that item's measured size.
        if let Some(Value::Array(nodes)) = params.pointer_mut("/graph/nodes") {
            for (k, n) in nodes.iter_mut().enumerate() {
                let Some(named) = n.get("item").and_then(Value::as_str).map(str::to_string) else {
                    continue;
                };
                let Some([w, h]) = sizes.get(&named) else {
                    return Err(refused(
                        "ref_unresolved",
                        &format!("{path}/graph/nodes/{k}/item"),
                    ));
                };
                n["w"] = json!(w);
                n["h"] = json!(h);
            }
        }
        let pos = g.get("at").and_then(|a| a.get("pos"));
        let origin = [
            pos.and_then(|p| p.get(0))
                .and_then(Value::as_f64)
                .unwrap_or(0.0),
            pos.and_then(|p| p.get(1))
                .and_then(Value::as_f64)
                .unwrap_or(0.0),
        ];
        let (graph, mut drawn) = view::place(&params, origin).map_err(|r| {
            refused(
                if r.code == "bad_input" {
                    "bad_doc"
                } else {
                    r.code
                },
                &format!("{path}/{}", r.names),
            )
        })?;
        // Its node labels place first, against its nodes and titles, so routes keep clear of them.
        let mut mine: Vec<Label> = Vec::new();
        for r in reads
            .iter()
            .filter(|r| r.target.starts_with(&format!("{gid}#")))
        {
            let node = &r.target[gid.len() + 1..];
            let Some(&b) = drawn.nodes.get(node) else {
                if graph.nodes.iter().any(|n| n.id == node) {
                    continue;
                }
                return Err(refused(
                    "ref_unresolved",
                    &format!("items/{}/params/target", r.id),
                ));
            };
            mine.push(Label {
                target: b,
                ..r.label.clone()
            });
        }
        let avoid = Avoid {
            boxes: drawn
                .nodes
                .values()
                .copied()
                .chain(drawn.groups.values().map(|g| g.title))
                .collect(),
            status: Vec::new(),
        };
        let spots = labels::place(&mine, &avoid, &placement(frame), 0);
        let around: Vec<Obstacle> = mine
            .iter()
            .filter_map(|l| match spots.get(&l.id) {
                Some(Spot::At { x, y, .. }) => Some(Obstacle {
                    id: l.id.clone(),
                    rect: [frame[0] + x, frame[1] + y, l.w, l.h],
                }),
                _ => None,
            })
            .collect();
        let clearance = params
            .pointer("/route/clearance")
            .and_then(Value::as_f64)
            .unwrap_or(CLEARANCE);
        let router = match router {
            Router::Orthogonal => view::router(&params),
            planted => planted,
        };
        view::routes(&graph, &mut drawn, &around, clearance, router);
        draw(&mut out, gid, g, &graph, &drawn);
        graphs.insert(gid.clone(), drawn);
    }
    Ok((out, graphs))
}

/// Replaces the graph item `gid` with what it draws: a group holding its routes, its groups'
/// frames and titles, and a box per node that names no item; a named item moves to its node.
fn draw(
    out: &mut Map<String, Value>,
    gid: &str,
    g: &Value,
    graph: &deep_canvas_graph::Graph,
    drawn: &Drawn,
) {
    let mut base = Map::new();
    for k in ["layer", "order", "name", "visible"] {
        if let Some(v) = g.get(k) {
            base.insert(k.into(), v.clone());
        }
    }
    let mut group = base.clone();
    group.insert("id".into(), json!(gid));
    group.insert("kind".into(), json!("group@1"));
    group.insert("params".into(), json!({}));
    if let Some(p) = g.get("parent") {
        group.insert("parent".into(), p.clone());
    }
    out.insert(gid.to_string(), Value::Object(group));
    let layer = g.get("layer").cloned().unwrap_or(json!("main"));
    let child = |id: String, kind: &str, order: &str, params: Value, pos: [f64; 2]| {
        (
            id.clone(),
            json!({"id": id, "kind": kind, "name": kind, "layer": layer, "order": order,
                   "parent": gid, "at": {"pos": [pos[0], pos[1], 0]}, "params": params}),
        )
    };
    for (name, b) in &drawn.groups {
        let r = b.rect;
        let (id, item) = child(
            format!("{gid}.group.{name}"),
            "frame@1",
            "a0",
            json!({"box": [0, 0, r[2], r[3]], "radius": 6, "overflow": "show",
                   "paint": {"stroke": {"role": "divider", "width": 1}}}),
            [r[0], r[1]],
        );
        out.insert(id, item);
        let t = b.title;
        let (id, item) = child(
            format!("{gid}.group.{name}.title"),
            "text@1",
            "a3",
            json!({"text": name, "font": "body", "size": 12, "weight": 600,
                   "paint": {"fill": {"role": "muted"}}}),
            [t[0], t[1]],
        );
        out.insert(id, item);
    }
    let appear = |node: &str| drawn.faded.get(node).copied().unwrap_or(1.0);
    let fade = |out: &mut Map<String, Value>, id: &str, opacity: f64| {
        if opacity < 1.0 {
            out[id]["adjust"] = json!({"opacity": opacity});
        }
    };
    for (edge, points) in &drawn.routes {
        if points.len() < 2 {
            continue;
        }
        let ends = graph.edges.iter().find(|e| e.id == *edge);
        let opacity = ends.map_or(1.0, |e| appear(&e.a).min(appear(&e.b)));
        let mut d = String::new();
        for (k, p) in points.iter().enumerate() {
            d.push_str(&format!(
                "{} {} {} ",
                if k == 0 { "M" } else { "L" },
                p.0,
                p.1
            ));
        }
        let (id, item) = child(
            format!("{gid}.edge.{edge}"),
            "path@1",
            "a1",
            json!({"d": d.trim_end(), "paint": {"stroke": {"role": "muted", "width": 1.5}}}),
            [0.0, 0.0],
        );
        out.insert(id.clone(), item);
        fade(out, &id, opacity);
        let (id, item) = child(
            format!("{gid}.edge.{edge}.end"),
            "path@1",
            "a1",
            json!({"d": arrow(points), "paint": {"fill": {"role": "muted"}}}),
            [0.0, 0.0],
        );
        out.insert(id.clone(), item);
        fade(out, &id, opacity);
    }
    for n in &graph.nodes {
        let named = n.item.as_deref().and_then(|named| out.get_mut(named));
        let Some(&b) = drawn.nodes.get(&n.id) else {
            if let Some(Value::Object(item)) = named.filter(|_| n.appear <= 0.0) {
                item.insert("visible".into(), json!(false));
            }
            continue;
        };
        if let Some(Value::Object(item)) = named {
            let at = item.entry("at").or_insert_with(|| json!({}));
            let z = at.pointer("/pos/2").and_then(Value::as_f64).unwrap_or(0.0);
            at["pos"] = json!([b[0], b[1], z]);
            if n.appear < 1.0 {
                item.insert("adjust".into(), json!({"opacity": n.appear}));
            }
            continue;
        }
        let (id, item) = child(
            format!("{gid}.node.{}", n.id),
            "frame@1",
            "a2",
            json!({"box": [0, 0, b[2], b[3]], "radius": 4,
                   "paint": {"fill": {"role": "raised"}, "stroke": {"role": "divider", "width": 1}}}),
            [b[0], b[1]],
        );
        out.insert(id.clone(), item);
        fade(out, &id, n.appear);
        let (id, item) = child(
            format!("{gid}.node.{}.name", n.id),
            "text@1",
            "a3",
            json!({"text": n.id, "font": "body", "size": 11, "paint": {"fill": {"role": "ink"}}}),
            [b[0] + 6.0, b[1] + (b[3] - 14.0) / 2.0],
        );
        out.insert(id.clone(), item);
        fade(out, &id, n.appear);
    }
}

/// A small filled arrowhead at a route's end, along its last segment.
fn arrow(points: &[Point]) -> String {
    let (a, b) = (points[points.len() - 2], points[points.len() - 1]);
    let len = ((b.0 - a.0).powi(2) + (b.1 - a.1).powi(2)).sqrt().max(1e-9);
    let (ux, uy) = ((b.0 - a.0) / len, (b.1 - a.1) / len);
    let (bx, by) = (b.0 - ux * 6.0, b.1 - uy * 6.0);
    let (px, py) = (-uy * 3.0, ux * 3.0);
    format!(
        "M {} {} L {} {} L {} {} Z",
        b.0,
        b.1,
        bx + px,
        by + py,
        bx - px,
        by - py
    )
}

fn frame_box(doc: &Map<String, Value>) -> [f64; 4] {
    let size = doc.get("size").and_then(Value::as_array);
    let at = |k: usize| {
        size.and_then(|s| s.get(k))
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
    };
    [0.0, 0.0, at(0), at(1)]
}

fn placement(frame: [f64; 4]) -> Placement {
    Placement {
        cell: 2.0,
        base: 1.0,
        frame,
        plant: along::Plant::None,
    }
}

/// The boxes every mark of a frame covers, in u: a path's per segment, so a label can sit beside
/// a route; and each mark's item name with its own box, for a label's target.
/// #1966: the box of a text's line or token, `<id>#line:n` or `<id>#tok:k`, where its run draws.
fn text_anchor(
    frame: &Frame,
    items: &Map<String, Value>,
    id: &str,
    part: &str,
) -> Option<[f64; 4]> {
    let (spec, origin) =
        frame
            .layers
            .iter()
            .flat_map(|l| &l.marks)
            .find_map(|d| match &d.mark {
                Mark::Text {
                    item, spec, origin, ..
                } if item == id => Some((spec, origin)),
                _ => None,
            })?;
    let shaped = deep_shell::ui::label::shape(&crate::status::label_of(spec)?);
    let params = items.get(id)?.get("params")?.as_object()?;
    let b = deep_canvas_marks::lines::anchor_box(params, &shaped, part)?;
    Some([origin[0] + b[0], origin[1] + b[1], b[2], b[3]])
}

fn region_anchor(items: &Map<String, Value>, id: &str, key: &str) -> Option<[f64; 4]> {
    let item = items
        .get(id)
        .filter(|i| deep_canvas_marks::data::geo::is_regions(i))?;
    let how = deep_canvas_marks::data::geo::How::default();
    let held = deep_canvas_marks::data::geo::anchors((id, item, items), how).ok()?;
    let [x, y] = held.into_iter().find(|(k, _)| k == key)?.1;
    Some([x, y, 0.0, 0.0])
}

fn mark_boxes(frame: &Frame, lines: &[&str]) -> (Vec<[f64; 4]>, BTreeMap<String, [f64; 4]>) {
    let mut avoid = Vec::new();
    let mut named = BTreeMap::new();
    let segments = |verbs: &[Verb], by: [f64; 2], width: f64, avoid: &mut Vec<[f64; 4]>| {
        let mut at: Option<[f64; 2]> = None;
        let mut start: Option<[f64; 2]> = None;
        for v in verbs {
            let (next, ctrl): ([f64; 2], Vec<[f64; 2]>) = match *v {
                Verb::Move(p) => {
                    at = Some(p);
                    start = Some(p);
                    continue;
                }
                Verb::Line(p) => (p, vec![]),
                Verb::Quad(c, p) => (p, vec![c]),
                Verb::Cubic(c1, c2, p) => (p, vec![c1, c2]),
                Verb::Close => match start {
                    Some(s) => (s, vec![]),
                    None => continue,
                },
            };
            if let Some(a) = at {
                let pts: Vec<[f64; 2]> = std::iter::once(a).chain(ctrl).chain([next]).collect();
                let (x0, x1) = pts.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |m, p| {
                    (m.0.min(p[0]), m.1.max(p[0]))
                });
                let (y0, y1) = pts.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |m, p| {
                    (m.0.min(p[1]), m.1.max(p[1]))
                });
                let h = width / 2.0;
                avoid.push([
                    x0 + by[0] - h,
                    y0 + by[1] - h,
                    x1 - x0 + width,
                    y1 - y0 + width,
                ]);
            }
            at = Some(next);
        }
    };
    for drawn in frame.layers.iter().flat_map(|l| l.marks.iter()) {
        let mark = &drawn.mark;
        match mark {
            Mark::Rect { item, bounds, .. } => {
                avoid.push(*bounds);
                named.insert(item.clone(), *bounds);
            }
            Mark::Circle {
                item, center, r, ..
            } => {
                let b = [center[0] - r, center[1] - r, 2.0 * r, 2.0 * r];
                avoid.push(b);
                named.insert(item.clone(), b);
            }
            Mark::Path { item, .. } | Mark::Shape { item, .. }
                if lines.contains(&item.as_str()) => {}
            Mark::Path {
                geometry, offset, ..
            } => segments(
                &geometry.verbs,
                *offset,
                geometry.stroke.unwrap_or(0.0),
                &mut avoid,
            ),
            Mark::Shape { verbs, stroke, .. } => segments(
                verbs,
                [0.0, 0.0],
                stroke.as_ref().map_or(0.0, |s| s.width),
                &mut avoid,
            ),
            Mark::Image { grid: Some(g), .. } if g.heat.is_some() => {}
            Mark::Image { item, bounds, .. } => {
                avoid.push(*bounds);
                named.insert(item.clone(), *bounds);
            }
            Mark::Text { .. } => {}
        }
    }
    (avoid, named)
}

/// The document's labels, read and aimed at their targets, with what they avoid: every mark of
/// `frame` (the document drawn without its labels), each rect's box, and each graph's titles.
pub(crate) struct Board {
    labels: Vec<Read>,
    placed: Vec<Label>,
    cache: BucketCache,
    planted: Option<BucketCache>,
    frame: [f64; 4],
    base: f64,
    after: Option<Box<Board>>,
}

pub(crate) fn board(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    graphs: &Graphs,
    (frame, ty): (&Frame, &deep_canvas_marks::scene::Type),
    base: f64,
) -> Result<Board, Value> {
    let mut labels = Vec::new();
    for r in labels_of(items)? {
        match r.target.ends_with("#*") {
            true => labels.extend(each_count(&r, doc, (frame, base))?),
            false => labels.push(r),
        }
    }
    let lines: Vec<&str> = labels
        .iter()
        .filter(|r| r.label.along.is_some())
        .map(|r| r.target.as_str())
        .collect();
    let (mut boxes, named) = mark_boxes(frame, &lines);
    for g in graphs.values() {
        boxes.extend(g.groups.values().map(|b| b.title));
    }
    // A status mark is a rect a status binding colors; every rect is avoided, status ones too.
    let mut status = Vec::new();
    for (id, item) in items {
        if kind(item) != "rect@1" {
            continue;
        }
        let Some([x, y, w, h]) = item
            .pointer("/params/box")
            .and_then(Value::as_array)
            .and_then(|b| b.iter().map(Value::as_f64).collect::<Option<Vec<_>>>())
            .and_then(|b| <[f64; 4]>::try_from(b.as_slice()).ok())
        else {
            continue;
        };
        let pos = |k: usize| {
            item.pointer(&format!("/at/pos/{k}"))
                .and_then(Value::as_f64)
                .unwrap_or(0.0)
        };
        let b = [x + pos(0), y + pos(1), w, h];
        let bound = doc
            .get("status_bindings")
            .and_then(Value::as_object)
            .is_some_and(|m| {
                m.values().any(|s| {
                    s.get("target")
                        .and_then(Value::as_str)
                        .is_some_and(|t| t.starts_with(&format!("items/{id}/")))
                })
            });
        if bound {
            status.push(b);
        } else {
            boxes.push(b);
        }
    }
    let mut placed = Vec::with_capacity(labels.len());
    for r in &labels {
        if let Some(a) = &r.label.along {
            let at = |k: &str| refused("ref_unresolved", &format!("items/{}/params/{k}", r.id));
            let run = shaped_along(r, ty).ok_or_else(|| at("font"))?;
            let ascent = run.glyphs.first().map_or(0.0, |g| f64::from(g.y));
            placed.push(Label {
                along: Some(Along {
                    path: line_of(frame, &r.target).ok_or_else(|| at("along/path"))?,
                    advances: run.glyphs.iter().map(|g| f64::from(g.advance)).collect(),
                    graphemes: run.glyphs.iter().map(|g| g.grapheme).collect(),
                    ascent,
                    descent: f64::from(run.line_height) - ascent,
                    ..a.clone()
                }),
                ..r.label.clone()
            });
            continue;
        }
        if r.aim != Aim::Named {
            placed.push(r.label.clone());
            continue;
        }
        let (owner, row) = r.target.split_once('#').unwrap_or((&r.target, ""));
        let target = match graphs.get(owner) {
            Some(g) => g.nodes.get(row).copied(),
            None => named
                .get(&r.target)
                .copied()
                .or_else(|| text_anchor(frame, items, owner, row))
                .or_else(|| region_anchor(items, owner, row)),
        }
        .ok_or_else(|| refused("ref_unresolved", &format!("items/{}/params/target", r.id)))?;
        placed.push(Label {
            target,
            ..r.label.clone()
        });
    }
    let frame = frame_box(doc);
    let placement = Placement {
        base,
        ..placement(frame)
    };
    Ok(Board {
        labels,
        cache: BucketCache::new(placed.clone(), Avoid { boxes, status }, placement),
        planted: None,
        placed,
        frame,
        base,
        after: None,
    })
}

/// Planted label placement (#399 AC7's wrong program): every label folds.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Placer {
    #[default]
    Honest,
    FoldsEveryLabel,
    Along(along::Plant),
}

impl Placer {
    pub(crate) fn named(planted: Option<&Value>) -> Option<Placer> {
        match planted {
            None => Some(Placer::Honest),
            Some(v) if v == "folds_every_label" => Some(Placer::FoldsEveryLabel),
            Some(v) => v.as_str().and_then(along::Plant::named).map(Placer::Along),
        }
    }
}

impl Board {
    pub(crate) fn then(self, after: Board) -> Board {
        Board {
            after: Some(Box::new(after)),
            ..self
        }
    }

    fn next(&mut self, bucket: i32, placer: Placer) -> BTreeMap<String, Spot> {
        let Some(after) = &mut self.after else {
            return self.bucket(bucket + 1, placer);
        };
        let mut spots = after.bucket(0, placer);
        let later: BTreeMap<&str, &str> = (after.labels.iter())
            .map(|r| (r.id.as_str(), r.text.as_str()))
            .collect();
        for (r, l) in self.labels.iter().zip(&self.placed) {
            if later.get(r.id.as_str()) != Some(&r.text.as_str()) {
                spots.insert(l.id.clone(), Spot::Folded(l.fold, None));
            }
        }
        spots
    }

    fn aimed(&self, (r, l): (&Read, &Label), zoom: f64) -> [f64; 4] {
        let [x, y, w, h] = l.target;
        let by = match r.aim {
            Aim::Cluster => self.base,
            _ => zoom,
        };
        let middle = [x + w / 2.0 - self.frame[0], y + h / 2.0 - self.frame[1]];
        let (w, h) = (w * by, h * by);
        [middle[0] * zoom - w / 2.0, middle[1] * zoom - h / 2.0, w, h]
    }

    fn shows(&self, view: &View, target: [f64; 4], label: [f64; 4]) -> bool {
        let Some([left, top, w, h]) = view.within else {
            return true;
        };
        let [x, y, tw, th] = target;
        let middle = [x + tw / 2.0, y + th / 2.0];
        let far = [label[0] + label[2], label[1] + label[3]];
        [middle, [label[0], label[1]], far].iter().all(|p| {
            let (x, y) = (
                self.frame[0] + p[0] / view.zoom - left,
                self.frame[1] + p[1] / view.zoom - top,
            );
            x >= 0.0 && y >= 0.0 && x <= w && y <= h
        })
    }

    fn bucket(&mut self, bucket: i32, placer: Placer) -> BTreeMap<String, Spot> {
        if let Placer::Along(plant) = placer {
            let cache = self
                .planted
                .get_or_insert_with(|| self.cache.planted(plant));
            return (*cache.bucket(bucket)).clone();
        }
        let mut spots = (*self.cache.bucket(bucket)).clone();
        if placer == Placer::FoldsEveryLabel {
            for l in &self.placed {
                spots.insert(l.id.clone(), Spot::Folded(l.fold, None));
            }
        }
        spots
    }

    /// One stop of a camera path at `zoom`: each label's state, its box in view px where it
    /// placed, and its opacity there, by zoom alone; and how many folded.
    pub(crate) fn stop(&mut self, zoom: f64, placer: Placer) -> (i32, Value, usize) {
        let bucket = labels::bucket(zoom, 1.0);
        let own = labels::bucket(zoom, self.base);
        let here = self.bucket(own, placer);
        let next = self.next(own, placer);
        let mut out = Map::new();
        let mut folded = 0;
        for (r, l) in self.labels.iter().zip(&self.placed) {
            let spot = &here[&l.id];
            let opacity =
                labels::opacity(spot, &next[&l.id], zoom, self.base) * r.arrived(&View::seen(zoom));
            let mut entry = match spot {
                Spot::At { anchor, .. } => {
                    // The bucket picked the anchor; the box is where it sits at this zoom.
                    let t = self.aimed((r, l), zoom);
                    let (x, y) = labels::anchored(*anchor, t, l.w, l.h, l.offset);
                    json!({"state": "placed", "box": [x, y, l.w, l.h], "opacity": opacity})
                }
                Spot::Along { fraction, runs } => along_row(l, *fraction, runs, opacity),
                Spot::Folded(_, reason) => {
                    folded += 1;
                    json!({"state": "folded", "box": null, "opacity": opacity,
                           "reason": reason.map(labels::Reason::name)})
                }
            };
            if r.aim != Aim::Named {
                entry["text"] = json!(r.text);
            }
            out.insert(l.id.clone(), entry);
        }
        (bucket, Value::Object(out), folded)
    }

    /// The labels drawn at `zoom` as marks2d's items: a text where each placed, and a line
    /// counting the folded ones at the frame's foot.
    pub(crate) fn draw(&mut self, items: &mut Map<String, Value>, placer: Placer, view: &View) {
        let zoom = view.zoom;
        let spots = self.bucket(0, placer);
        let mut folded = 0;
        for (r, l) in self.labels.iter().zip(&self.placed) {
            let layer = items
                .get(&r.id)
                .and_then(|i| i.get("layer"))
                .cloned()
                .unwrap_or(json!("main"));
            items.remove(&r.id);
            match &spots[&l.id] {
                Spot::Along { runs, .. } => draw_along(items, (r, l), &layer, runs, self.frame),
                Spot::At { anchor, x, y } => {
                    let opacity = r.arrived(view);
                    if opacity == 0.0 {
                        continue;
                    }
                    let target = self.aimed((r, l), zoom);
                    let still = self.base == 1.0 && zoom == 1.0;
                    let (x, y) = match still {
                        true => (*x, *y),
                        false => labels::anchored(*anchor, target, l.w, l.h, l.offset),
                    };
                    let whole = self.shows(view, target, [x, y, l.w, l.h]);
                    if r.aim != Aim::Named && !whole {
                        continue;
                    }
                    let size = (l.h - 2.0).clamp(6.0, 13.0);
                    let mut item = json!({"id": r.id, "kind": "text@1", "name": "Label", "layer": layer,
                               "order": "z0", "at": {"pos": [self.frame[0] + x / zoom, self.frame[1] + y / zoom, 0]},
                               "params": {"text": r.text, "font": "body", "size": size / zoom,
                                          "box": {"w": l.w / zoom, "h": l.h / zoom},
                                          "paint": {"fill": {"role": "ink"}}}});
                    if r.aim != Aim::Named {
                        item["params"]["align"] = json!(match anchor {
                            Anchor::E => "start",
                            Anchor::W => "end",
                            _ => "center",
                        });
                    }
                    if opacity < 1.0 {
                        item["adjust"] = json!({"opacity": opacity});
                    }
                    items.insert(r.id.clone(), item);
                }
                Spot::Folded(..) => folded += usize::from(r.aim == Aim::Named),
            }
        }
        if folded > 0 {
            let id = "labels.folded".to_string();
            items.insert(
                id.clone(),
                json!({"id": id, "kind": "text@1", "name": "Folded labels", "layer": "main", "order": "z1",
                       "at": {"pos": [8, self.frame[3] - 22.0, 0]},
                       "params": {"text": format!("{folded} more labels folded"), "font": "body", "size": 12,
                                  "paint": {"fill": {"role": "muted"}}}}),
            );
        }
    }
}

fn along_row(
    l: &Label,
    fraction: Option<along::Fraction>,
    runs: &[along::Run],
    opacity: f64,
) -> Value {
    let Some(a) = &l.along else {
        return Value::Null;
    };
    let placed = runs.iter().enumerate().filter(|(_, r)| r.refused.is_none());
    let glyphs: Vec<(usize, &along::Glyph, &usize)> = placed
        .flat_map(|(copy, run)| {
            run.glyphs
                .iter()
                .zip(&a.graphemes)
                .map(move |(g, k)| (copy, g, k))
        })
        .collect();
    let rows: Vec<Value> = glyphs
        .iter()
        .map(|(copy, g, k)| {
            let end = g.end();
            json!({"grapheme": k, "copy": copy, "advance": g.advance,
                   "center": [(g.x + end[0]) / 2.0, (g.y + end[1]) / 2.0],
                   "angle": deep_canvas::ops::deg(g.angle), "box": a.glyph_box(g)})
        })
        .collect();
    let run_box = along::union(glyphs.iter().map(|(_, g, _)| a.glyph_box(g)));
    json!({"state": "placed", "box": run_box, "opacity": opacity,
           "candidate": fraction.map(|(k, n)| format!("{k}/{n}")), "glyphs": rows})
}

fn draw_along(
    items: &mut Map<String, Value>,
    (r, l): (&Read, &Label),
    layer: &Value,
    runs: &[along::Run],
    frame: [f64; 4],
) {
    let graphemes = l.along.as_ref().map_or(&[][..], |a| &a.graphemes[..]);
    let starts = deep_text::unicode::grapheme_starts(&r.text);
    let grapheme = |k: usize| {
        let end = starts.get(k + 1).copied().unwrap_or(r.text.len());
        starts.get(k).map_or("", |&s| &r.text[s..end])
    };
    let placed = runs.iter().enumerate().filter(|(_, r)| r.refused.is_none());
    for (c, run) in placed {
        for (k, (g, &at)) in run.glyphs.iter().zip(graphemes).enumerate() {
            let text = grapheme(at);
            if text.trim().is_empty() {
                continue;
            }
            let end = g.end();
            let (x, y) = (frame[0] + g.x, frame[1] + g.y);
            let id = format!("{}.{c}.{k}", r.id);
            let line = format!("{id}.line");
            let to = [frame[0] + end[0], frame[1] + end[1]];
            items.insert(
                line.clone(),
                json!({"id": line, "kind": "path@1", "name": "Label line", "layer": layer, "order": "z0",
                       "params": {"d": format!("M {x} {y} L {} {}", to[0], to[1]),
                                  "paint": {"stroke": {"role": "ink", "opacity": 0}}}}),
            );
            items.insert(
                id.clone(),
                json!({"id": id, "kind": "text@1", "name": "Label", "layer": layer, "order": "z0",
                       "params": {"text": text, "font": r.face.0, "size": r.face.1, "on_curve": {"path": line},
                                  "paint": {"fill": {"role": "ink"}}}}),
            );
        }
    }
}
