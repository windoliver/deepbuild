//! The operators that build scene3d's and the building module's items (issue #420): `build`
//! runs an item's builder and its modifier stack, keyed on the item's geometry-class paths, its
//! modifiers and the items it reads; `mark` holds a mark's geometry-class params; `shade` its
//! other params. Each node keys on its own class's paths alone (Dirty classes), so a change to a
//! shading path never rebuilds a mesh, and one a node doesn't read never reruns it.

use deep_canvas::registry::{Applies, Keyed, Registrar};
use deep_canvas::schedule::core_ops::Edits;
use deep_canvas::schedule::{canonical, Canonical, OpError, Val, View};
use std::collections::BTreeMap;
use std::sync::{Arc, OnceLock};

use serde_json::{json, Map, Value};

use crate::builders::{self, Ctx, Plants};
use crate::geom::Mesh;
use crate::spec::{self, Spec};
use crate::stack::{self, Row};

/// What a `build` node leaves: the builder's mesh and the mesh after its stack, the vertex
/// count declared before either was built, the stack's rows, the geometry params as resolved,
/// and a curve's samples.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Built {
    pub kind: String,
    pub built: Option<Mesh>,
    pub mesh: Option<Mesh>,
    pub declared: u64,
    pub rows: Vec<Row>,
    pub resolved: Value,
    pub curve: Vec<[f64; 3]>,
    /// The welded points, edges and faces declared before the build.
    pub welded: Option<[u64; 3]>,
    /// The block count the stack ran at.
    pub blocks: usize,
}

impl Canonical for Built {
    fn encode(&self, out: &mut Vec<u8>) {
        self.kind.encode(out);
        for m in [&self.built, &self.mesh] {
            match m {
                Some(m) => {
                    out.push(1);
                    m.encode(out);
                }
                None => out.push(0),
            }
        }
        self.declared.encode(out);
        let rows: Vec<Value> = self.rows.iter().map(Row::to_json).collect();
        canonical(&json!([rows, self.resolved])).encode(out);
        self.curve.encode(out);
        self.welded.encode(out);
        (self.blocks as u64).encode(out);
    }
}

/// A node's params of one class, as resolved.
#[derive(Clone, Debug, PartialEq)]
pub struct Shaded(pub Value);

impl Canonical for Shaded {
    fn encode(&self, out: &mut Vec<u8>) {
        canonical(&self.0).encode(out);
    }
}

/// cache: entries 30, bytes 4_194_304
static SPECS: OnceLock<BTreeMap<&'static str, Arc<Spec>>> = OnceLock::new();

pub fn spec_of(kind: &str) -> Option<Arc<Spec>> {
    let specs = SPECS.get_or_init(|| {
        spec::SCENE3D
            .iter()
            .filter_map(|&k| Some((k, Arc::new(spec::of(k)?))))
            .collect()
    });
    specs
        .get(kind)
        .cloned()
        .or_else(|| spec::of(kind).map(Arc::new))
}

fn kind_of(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

fn is_builder(_: &Value, _: &str, item: &Value) -> bool {
    let k = kind_of(item);
    (builders::KINDS.contains(&k) || k == "curve@1" || k == "mesh.asset@1")
        && !stack::reads_time_by_kind(item)
        && !crate::vars::reads(item)
}

/// A builder whose stack holds a modifier that reads time by its nature (sway, bob, wave,
/// spin), or a formula whose vars read a control, a channel, an item or t (#224): its node
/// reads `t`, so it alone rebuilds while playing.
fn is_live_builder(_: &Value, _: &str, item: &Value) -> bool {
    let k = kind_of(item);
    (builders::KINDS.contains(&k) && stack::reads_time_by_kind(item))
        || ((builders::KINDS.contains(&k) || k == "curve@1") && crate::vars::reads(item))
}

fn is_mark(_: &Value, _: &str, item: &Value) -> bool {
    let k = kind_of(item);
    (k.starts_with("mark.") || k.starts_with("light.") || crate::light::is_material(Some(k)))
        && spec_of(k).is_some()
}

/// An item with params of a class other than geometry.
pub fn has_shading(_: &Value, _: &str, item: &Value) -> bool {
    spec_of(kind_of(item)).is_some_and(|s| s.params.iter().any(|p| p.class != "geometry"))
}

/// The items a builder reads: a tube's curve, a sweep's, and each enabled modifier's (Modifier: "A
/// disabled modifier reads nothing").
pub(crate) fn refs(item: &Value, planted: Option<&str>) -> Vec<String> {
    let mut out = stack::refs(item, planted);
    let params = item.get("params").unwrap_or(&Value::Null);
    match kind_of(item) {
        crate::road::KIND => out.extend(crate::road::curves(params).map(str::to_string)),
        "plate@1" => out.extend(crate::road::meets::roads(params).map(str::to_string)),
        _ => {}
    }
    for at in ["/params/path", "/params/along/curve", "/params/of"] {
        if let Some(p) = item.pointer(at).and_then(Value::as_str) {
            out.push(p.split('#').next().unwrap_or(p).to_string());
        }
    }
    out.sort();
    out.dedup();
    out
}

pub const KEEPS_MESH_BY_POSITIONS: &str = "mesh_key_positions_indices";
pub const SWEEP_KEYED_BY_CURVE_ID: &str = "sweep_keyed_on_curve_id";

fn met_key(doc: &Value, id: &str, item: &Value, planted: Option<&str>) -> Option<String> {
    let params = item.get("params").filter(|_| kind_of(item) == "plate@1")?;
    let get = crate::road::items_of(doc);
    let met = crate::road::meets::of(&get, id, params, planted).ok()??;
    Some(met.key.hex())
}

fn keyed_build(doc: &Value, id: &str, item: &Value, planted: Option<&str>) -> Value {
    let kind = kind_of(item);
    let met = met_key(doc, id, item, planted);
    let params = item.get("params").unwrap_or(&Value::Null);
    let roads: Vec<&str> = (met.iter())
        .flat_map(|_| crate::road::meets::roads(params))
        .collect();
    let read: Map<String, Value> = refs(item, planted)
        .into_iter()
        .filter(|id| !roads.contains(&id.as_str()))
        .filter_map(|id| Some((id.clone(), doc.get("items")?.get(&id)?.clone())))
        .collect();
    let mut key = json!({"kind": kind, "params": spec::params_of(item, kind, true, planted),
           "modifiers": item.get("modifiers"), "refs": read});
    if let Some(met) = met {
        key["meets"] = json!(met);
    }
    // #226: what a module's deform reads, never where it is placed.
    if let Some(reads) = crate::contributed::keyed(doc, item) {
        key["reads"] = reads;
    }
    // #524: a skin's positions move its vertices, so they key its build.
    if let Some(skin) = item.get("skin") {
        key["skin"] = skin.clone();
    }
    // #224: a formula's vars read the controls, the track, channels and items, all in the
    // document.
    if crate::vars::reads(item) {
        key["vars"] = doc.clone();
    }
    key
}

fn keyed_mark(_: &Value, _: &str, item: &Value, planted: Option<&str>) -> Value {
    let kind = kind_of(item);
    json!({"kind": kind, "params": spec::params_of(item, kind, true, planted)})
}

fn keyed_shade(_: &Value, _: &str, item: &Value, planted: Option<&str>) -> Value {
    let kind = kind_of(item);
    json!({"kind": kind, "params": spec::params_of(item, kind, false, planted)})
}

/// Registers a module's `build` and `shade` operators (scene3d's also `mark`): `build` on the
/// items `applies` names, keyed by `keyed`, and `shade` on those `shades` names.
pub fn operators(
    r: &mut Registrar,
    module: &'static str,
    applies: Applies,
    shades: Applies,
    keyed: Keyed,
) {
    let (built, shaded) = if module == "scene3d" {
        ("scene3d.built", "scene3d.shaded")
    } else {
        ("building.built", "building.shaded")
    };
    r.array(built, "built", "item", "geometry", "items");
    r.array(shaded, "shaded", "item", "shading", "items");
    if module == "scene3d" {
        r.array("scene3d.marked", "built", "item", "geometry", "items");
        r.operator(
            "build",
            "items",
            &["self", "refs", "motion.fields"],
            &[built],
        )
        .applies(applies)
        .keyed(keyed)
        .run(run_scene3d);
        r.array("scene3d.livebuilt", "built", "item", "geometry", "items");
        r.operator(
            "rebuild",
            "items",
            &["self", "refs", "motion.fields", "t"],
            &["scene3d.livebuilt"],
        )
        .applies(is_live_builder)
        .keyed(keyed)
        .run(run_scene3d_live);
        r.operator(
            "mark",
            "items",
            &["self", "motion.fields"],
            &["scene3d.marked"],
        )
        .applies(is_mark)
        .keyed(keyed_mark)
        .run(run_mark);
        r.operator("shade", "items", &["self", "motion.fields"], &[shaded])
            .applies(shades)
            .keyed(keyed_shade)
            .run(run_shade_scene3d);
    } else {
        r.operator(
            "build",
            "items",
            &["self", "refs", "motion.fields"],
            &[built],
        )
        .applies(applies)
        .keyed(keyed)
        .run(run_building);
        r.operator("shade", "items", &["self", "motion.fields"], &[shaded])
            .applies(shades)
            .keyed(keyed_shade)
            .run(run_shade_building);
    }
}

/// One of scene3d's items with params of a class other than geometry.
fn scene3d_shades(d: &Value, i: &str, item: &Value) -> bool {
    (is_builder(d, i, item) || is_live_builder(d, i, item) || is_mark(d, i, item))
        && has_shading(d, i, item)
}

/// scene3d's builders and curve: their applies and keys.
pub fn register_scene3d(r: &mut Registrar) {
    operators(r, "scene3d", is_builder, scene3d_shades, keyed_build);
}

/// The item at t: the document's item with the edits motion's channels make to it.
fn item_at(v: &mut View<'_>) -> Result<Value, OpError> {
    let item = v.item()?.clone();
    Ok(match v.typed::<Edits>("motion.fields")? {
        Some(edits) => edits.applied(&item),
        None => item,
    })
}

/// A fault, carrying a terrain plate's block as written where it names the plate's terrain, so
/// a plate past its cap is named with its size and spacing (#2014).
fn fault_of(id: &str, item: &Value, path: String) -> OpError {
    let e = fault(id, path);
    match item.pointer("/params/terrain") {
        Some(t) if e.path.starts_with(&format!("items/{id}/params/terrain")) => e.with(t.clone()),
        _ => e,
    }
}

pub(crate) fn fault(id: &str, path: String) -> OpError {
    if path == crate::hull::FLAT {
        return OpError::new(crate::hull::FLAT, format!("items/{id}"));
    }
    // A refusal with its own code (#443): a missing module is named as itself.
    if let Some((code, at)) = path.split_once(builders::CODED) {
        let code = code_of(code);
        // #1781: an attribute's refusal carries what it found after its path.
        let (at, found) = at.split_once(builders::CODED).unwrap_or((at, ""));
        let at = if code == "module_missing" || at.starts_with("items/") {
            at.to_string()
        } else {
            format!("items/{id}/{at}")
        };
        let e = OpError::new(code, at);
        return match serde_json::from_str::<Value>(found) {
            Ok(mut found) => {
                if code == crate::faces::TOO_WIDE || crate::bevel::params::CODES.contains(&code) {
                    found["item"] = json!(id);
                }
                e.with(found)
            }
            Err(_) => e,
        };
    }
    OpError::new("out_of_range", format!("items/{id}/{path}"))
}

/// A coded fault's code: one an outline source, a module's deform, an offset or a box or mesh
/// deform refuses with, else `out_of_range`.
pub(crate) fn code_of(code: &str) -> &'static str {
    builders::OUTLINE_CODES
        .into_iter()
        .chain(crate::contributed::CODES)
        .chain(crate::attrs::CODES)
        .chain([crate::faces::TOO_WIDE])
        .chain(crate::bevel::params::CODES)
        .chain(crate::bind::CODES)
        .find(|c| *c == code)
        .unwrap_or("out_of_range")
}

/// A builder's mesh and stack at `t` seconds, or a curve's samples.
pub fn built(
    doc: &Value,
    id: &str,
    item: &Value,
    run: &stack::Run,
    t: f64,
) -> Result<Built, String> {
    let planted = run.planted.as_deref();
    let kind = kind_of(item).to_string();
    let params = item.get("params").cloned().unwrap_or(json!({}));
    let spec = spec_of(&kind).ok_or("kind")?;
    let resolved = spec::resolved(&spec, &params, true, planted);
    if kind == "mesh.asset@1" {
        // Its mesh is the asset's: the store's bytes, read where the frame is drawn.
        return Ok(Built {
            kind,
            resolved,
            ..Built::default()
        });
    }
    if kind == "curve@1" {
        let sampled = crate::curve::sample(&params)?;
        return Ok(Built {
            kind,
            resolved,
            curve: sampled.points,
            ..Built::default()
        });
    }
    let ctx = Ctx {
        doc,
        id,
        plants: planted.and_then(Plants::named).unwrap_or_default(),
        outlines: &run.outlines,
        planted,
        pool: run.pool.as_ref().map(|(p, n)| (p.as_ref(), *n)),
    };
    let counts = builders::counts(&kind, &params, &ctx)?;
    let mesh = builders::build(&kind, &params, &ctx)?;
    let (last, rows) = stack::apply(mesh.clone(), item, doc, id, t, run)?;
    let mut last = crate::skin::applied(last, item)?;
    if planted == Some(crate::attrs::KEPT_AS_F32) {
        crate::attrs::kept_as_f32(&mut last);
    }
    let declared = stack::estimate(
        counts,
        item,
        &|k| Ok(stack::apply(mesh.clone(), &stack::prefix(item, k), doc, id, t, run)?.0),
        crate::bevel::params::plants(planted),
    )?;
    Ok(Built {
        kind,
        built: Some(mesh),
        mesh: Some(last),
        declared: declared.vertices,
        rows,
        resolved,
        curve: Vec::new(),
        welded: declared.welded,
        blocks: run.blocks(),
    })
}

/// The binds this node's last run kept in `array` (#1929), by modifier.
fn kept(v: &View<'_>, array: &str) -> Vec<Option<crate::bind::Bind>> {
    let last = v.last(array).and_then(|b| b.as_typed::<Built>());
    last.map(|b| b.rows.iter().map(|r| r.bind.clone()).collect())
        .unwrap_or_default()
}

fn run_scene3d(v: &mut View<'_>) -> Result<(), OpError> {
    if let Some(last) = crate::still::unchanged(v, "scene3d.built")? {
        return v.write("scene3d.built", last);
    }
    let id = v.id().unwrap_or_default().to_string();
    let item = item_at(v)?;
    let doc = v.document()?;
    let run = stack::Run {
        planted: v.planted().map(str::to_string),
        outlines: v.outlines().to_vec(),
        fills: v.fills().to_vec(),
        pool: v.pool(),
        kept: kept(v, "scene3d.built"),
        ..Default::default()
    };
    let mut out = built(doc, &id, &item, &run, 0.0).map_err(|p| fault_of(&id, &item, p))?;
    let swept = item.pointer("/params/along/curve").is_some();
    let planted = run.planted.as_deref();
    let by_curve_id = planted == Some(SWEEP_KEYED_BY_CURVE_ID) && swept;
    if planted == Some(KEEPS_MESH_BY_POSITIONS) || by_curve_id {
        if let Some(last) = v.last("scene3d.built").and_then(|b| b.as_typed::<Built>()) {
            let same = |a: &Option<Mesh>, b: &Option<Mesh>| match (a, b) {
                (Some(a), Some(b)) => {
                    by_curve_id || (a.positions == b.positions && a.indices == b.indices)
                }
                _ => false,
            };
            if same(&last.mesh, &out.mesh) {
                out.mesh = last.mesh.clone();
            }
            if same(&last.built, &out.built) {
                out.built = last.built.clone();
            }
        }
    }
    crate::still::write_seen(v, "scene3d.built", Val::typed(out))
}

fn run_scene3d_live(v: &mut View<'_>) -> Result<(), OpError> {
    let id = v.id().unwrap_or_default().to_string();
    let flicks = v.t()?;
    let t = flicks as f64 / deep_canvas::camera::FLICKS_PER_SECOND as f64;
    let mut item = item_at(v)?;
    let edits = v.typed::<Edits>("motion.fields")?;
    let planted = v.planted();
    let doc = v.document()?;
    // #224: a formula's vars bound at t, before the builder reads them.
    let lowered =
        crate::vars::at(doc, flicks, planted).map_err(|r| OpError::new(r.code, &r.path))?;
    if let Some(low) = &lowered {
        let raw = low["items"][&id].clone();
        item = match &edits {
            Some(e) => e.applied(&raw),
            None => raw,
        };
    }
    let doc = lowered.as_ref().unwrap_or(doc);
    let run = stack::Run {
        planted: v.planted().map(str::to_string),
        outlines: v.outlines().to_vec(),
        fills: v.fills().to_vec(),
        pool: v.pool(),
        kept: kept(v, "scene3d.livebuilt"),
        ..Default::default()
    };
    let out = built(doc, &id, &item, &run, t).map_err(|p| fault_of(&id, &item, p))?;
    v.write("scene3d.livebuilt", Val::typed(out))
}

fn run_building(v: &mut View<'_>) -> Result<(), OpError> {
    let id = v.id().unwrap_or_default().to_string();
    let item = item_at(v)?;
    let doc = v.document()?;
    let kind = kind_of(&item).to_string();
    let spec = spec_of(&kind).ok_or_else(|| fault(&id, "kind".into()))?;
    let params = item.get("params").cloned().unwrap_or(json!({}));
    let resolved = spec::resolved(&spec, &params, true, v.planted());
    let mesh = crate::building::build(doc, &id, &item, v.planted()).map_err(|p| fault(&id, p))?;
    let declared = mesh.positions.len() as u64;
    v.write(
        "building.built",
        Val::typed(Built {
            kind,
            built: Some(mesh.clone()),
            mesh: Some(mesh),
            declared,
            rows: Vec::new(),
            resolved,
            curve: Vec::new(),
            welded: None,
            blocks: 1,
        }),
    )
}

fn run_mark(v: &mut View<'_>) -> Result<(), OpError> {
    if let Some(last) = crate::still::unchanged(v, "scene3d.marked")? {
        return v.write("scene3d.marked", last);
    }
    let item = item_at(v)?;
    let kind = kind_of(&item).to_string();
    let spec = spec_of(&kind).ok_or_else(|| OpError::new("unknown_kind", v.path()))?;
    let resolved = spec::resolved(
        &spec,
        item.get("params").unwrap_or(&json!({})),
        true,
        v.planted(),
    );
    let out = Val::typed(Built {
        kind,
        resolved,
        ..Built::default()
    });
    crate::still::write_seen(v, "scene3d.marked", out)
}

fn shaded(v: &mut View<'_>) -> Result<Shaded, OpError> {
    let item = item_at(v)?;
    let kind = kind_of(&item).to_string();
    let spec = spec_of(&kind).ok_or_else(|| OpError::new("unknown_kind", v.path()))?;
    Ok(Shaded(spec::resolved(
        &spec,
        item.get("params").unwrap_or(&json!({})),
        false,
        v.planted(),
    )))
}

fn run_shade_scene3d(v: &mut View<'_>) -> Result<(), OpError> {
    if let Some(last) = crate::still::unchanged(v, "scene3d.shaded")? {
        return v.write("scene3d.shaded", last);
    }
    let out = shaded(v)?;
    crate::still::write_seen(v, "scene3d.shaded", Val::typed(out))
}

fn run_shade_building(v: &mut View<'_>) -> Result<(), OpError> {
    let out = shaded(v)?;
    v.write("building.shaded", Val::typed(out))
}
