use super::*;
use crate::rounding::RoundedAs;

/// [`evaluate_with`] whose extrudes read their outlines through `outlines` (#443), and whose module
/// deforms and kinds run and draw through its module fills (#226).
pub fn evaluate_sourced(
    doc: &Value,
    t: i64,
    look: &Look3,
    labels: &mut Labels,
    assets: Assets<'_>,
    outlines: Outlines<'_>,
) -> Result<Scene, Refused> {
    evaluate_any(doc, t, look, labels, Some(assets), outlines)
}

/// [`evaluate_sourced`] with or without an asset store (#226: the scheduler's lights read a
/// module's deforms and kinds too).
pub fn evaluate_any(
    doc: &Value,
    t: i64,
    look: &Look3,
    labels: &mut Labels,
    assets: Option<Assets<'_>>,
    outlines: Outlines<'_>,
) -> Result<Scene, Refused> {
    evaluate_beside(
        doc,
        &Beside::default(),
        None,
        t,
        look,
        labels,
        assets,
        outlines,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn evaluate_beside(
    doc: &Value,
    beside: &Beside,
    held: Option<&Program>,
    t: i64,
    look: &Look3,
    labels: &mut Labels,
    assets: Option<Assets<'_>>,
    outlines: Outlines<'_>,
) -> Result<Scene, Refused> {
    let lowered = assets.and_then(|read| crate::skinning::with_spans(doc, read));
    if let (Some(program), None) = (held, &lowered) {
        return evaluate_compiled(doc, beside, program, t, look, labels, assets, outlines);
    }
    let doc = lowered.as_ref().unwrap_or(doc);
    let program = program_any(doc, beside.size)?;
    evaluate_compiled(doc, beside, &program, t, look, labels, assets, outlines)
}

pub fn evaluate_posed(
    doc: &Value,
    motion: &Program,
    t: i64,
    look: &Look3,
    labels: &mut Labels,
    assets: Assets<'_>,
    outlines: Outlines<'_>,
) -> Result<Scene, Refused> {
    let Some(map) = doc.as_object() else {
        return refused("out_of_range", "");
    };
    let camera = map.get("camera").and_then(Value::as_str);
    let bound = motion.fields.iter().any(|f| {
        f.item
            .is_some_and(|i| Some(motion.items[i].as_str()) == camera)
    });
    if bound || bound_hidden(map).is_some() {
        return evaluate_any(doc, t, look, labels, Some(assets), outlines);
    }
    check_motion(map)?;
    evaluate_beside(
        doc,
        &Beside::default(),
        Some(motion),
        t,
        look,
        labels,
        Some(assets),
        outlines,
    )
}

pub fn program_any(doc: &Value, size: Option<[u32; 2]>) -> Result<Arc<Program>, Refused> {
    let Some(map) = doc.as_object() else {
        return refused("out_of_range", "");
    };
    // #506: an item a view-class control's value hides (Control: `binds` on its `visible`, as
    // the core's draw reads it), such as a card its close button closed.
    let unbound = bound_hidden(map);
    let map = unbound.as_ref().unwrap_or(map);
    check_motion(map)?;
    let size = size.filter(|s| map.get("size") != Some(&Value::from(s.to_vec())));
    compiled_once(map, size)
}

fn check_motion(map: &Map<String, Value>) -> Result<(), Refused> {
    // #265: a wake or a trail behind an item a live drag moves, refused at check before anything
    // else.
    crate::water::dragged(map)?;
    // #268: a shore item that anything moves or reshapes, refused at check.
    crate::shore::static_items(map)
}

type CompiledOf = (deep_canvas::schedule::Key, Arc<Program>);

thread_local! {
    static LAST_COMPILED: std::cell::RefCell<Option<CompiledOf>> =
        const { std::cell::RefCell::new(None) };
}

pub fn revision_key(doc: &Map<String, Value>) -> deep_canvas::schedule::Key {
    revision_hasher(doc).finish()
}

fn revision_hasher(doc: &Map<String, Value>) -> deep_canvas::schedule::Hasher {
    let mut h = deep_canvas::schedule::Hasher::new("scene3d.compiled");
    let mut gathered = Vec::new();
    fingerprint_fields(&mut h, &mut gathered, doc);
    h.bytes(&gathered);
    h
}

fn compiled_once(
    map: &Map<String, Value>,
    size: Option<[u32; 2]>,
) -> Result<Arc<Program>, Refused> {
    let mut h = revision_hasher(map);
    if let Some([w, h_]) = size {
        h.int(i64::from(w)).int(i64::from(h_));
    }
    let of = h.finish();
    let last = LAST_COMPILED.with_borrow(|last| {
        last.as_ref()
            .filter(|(key, _)| *key == of)
            .map(|(_, program)| program.clone())
    });
    if let Some(program) = last {
        return Ok(program);
    }
    let options = deep_canvas_motion::program::Options {
        size: size.map(|s| s.map(f64::from)),
        ..Default::default()
    };
    let program = Arc::new(Program::compile_with(map, options).map_err(|r| Refused {
        code: r.code,
        path: r.path,
    })?);
    LAST_COMPILED.set(Some((of, program.clone())));
    Ok(program)
}

const GATHERED: usize = 1 << 16;

fn gather(h: &mut deep_canvas::schedule::Hasher, gathered: &mut Vec<u8>, bytes: &[u8]) {
    if gathered.len() + bytes.len() > GATHERED {
        h.bytes(gathered);
        gathered.clear();
    }
    if bytes.len() > GATHERED {
        h.bytes(bytes);
    } else {
        gathered.extend_from_slice(bytes);
    }
}

fn fingerprint_fields(
    h: &mut deep_canvas::schedule::Hasher,
    gathered: &mut Vec<u8>,
    fields: &Map<String, Value>,
) {
    for (k, v) in fields {
        gather(h, gathered, &(k.len() as u64).to_le_bytes());
        gather(h, gathered, k.as_bytes());
        fingerprint(h, gathered, v);
    }
}

fn fingerprint(h: &mut deep_canvas::schedule::Hasher, gathered: &mut Vec<u8>, v: &Value) {
    let (kind, bits) = match v {
        Value::Null => (0, 0),
        Value::Bool(b) => (1, u64::from(*b)),
        Value::Number(n) => match (n.as_i64(), n.as_u64()) {
            (Some(i), _) => (2, i as u64),
            (None, Some(u)) => (3, u),
            (None, None) => (4, n.as_f64().unwrap_or(f64::NAN).to_bits()),
        },
        Value::String(s) => (5, s.len() as u64),
        Value::Array(a) => (6, a.len() as u64),
        Value::Object(o) => (7, o.len() as u64),
    };
    let mut field = [kind; 9];
    field[1..].copy_from_slice(&bits.to_le_bytes());
    gather(h, gathered, &field);
    match v {
        Value::String(s) => gather(h, gathered, s.as_bytes()),
        Value::Array(a) => a.iter().for_each(|x| fingerprint(h, gathered, x)),
        Value::Object(o) => fingerprint_fields(h, gathered, o),
        _ => {}
    }
}

/// The document with each item hidden that a view-class control bound to its `visible` holds
/// off (#506); `None` when no such control is off.
pub(super) fn bound_hidden(map: &Map<String, Value>) -> Option<Map<String, Value>> {
    let hidden: Vec<String> = map
        .get("controls")
        .and_then(Value::as_object)?
        .values()
        .filter(|c| c.get("class").and_then(Value::as_str) == Some("view"))
        .filter(|c| c.get("default") == Some(&Value::Bool(false)))
        .flat_map(|c| {
            c.get("binds")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
        })
        .filter_map(|b| b.as_str()?.strip_prefix("items/")?.strip_suffix("/visible"))
        .map(str::to_string)
        .collect();
    if hidden.is_empty() {
        return None;
    }
    let mut out = map.clone();
    let items = out.get_mut("items").and_then(Value::as_object_mut)?;
    for id in hidden {
        if let Some(item) = items.get_mut(&id).and_then(Value::as_object_mut) {
            item.insert("visible".into(), Value::Bool(false));
        }
    }
    Some(out)
}

/// The items a scatter's field names: an item's ID (a part's `<item>#<part>` as its item), or a
/// collection's members in ID order; `None` for a name that is neither.
pub(super) fn named_items(
    map: &Map<String, Value>,
    items: &Items<'_>,
    name: &str,
) -> Option<Vec<String>> {
    let id = name.split('#').next().unwrap_or(name);
    if items.contains_key(id) {
        return Some(vec![id.to_string()]);
    }
    let list = map
        .get("collections")?
        .get(name)?
        .get("members")?
        .as_array()?;
    let mut ids: Vec<String> = list
        .iter()
        .filter_map(|m| m.as_str().map(str::to_string))
        .collect();
    ids.sort();
    ids.dedup();
    Some(ids)
}

/// The faces of `on` (`<item>` or `<item>#<part>`) in the world: a builder's mesh, or a box's
/// six sides, whose parts are `top`, `bottom` and `side`, and `front`, `back`, `right` and `left`.
pub(super) fn faces_of(
    doc: &Value,
    items: &Items<'_>,
    on: &str,
    seconds: f64,
    outlines: Outlines<'_>,
) -> Option<Vec<crate::distribute::Tri>> {
    let (id, part) = match on.split_once('#') {
        Some((id, part)) => (id, Some(part)),
        None => (on, None),
    };
    let item = items.get(id)?;
    let m = world(items, id);
    let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
    let mut out = Vec::new();
    if kind == "mark.box@1" {
        let h = size3(item.pointer("/params/size"), [1.0; 3])?.map(|x| x / 2.0);
        for axis in 0..3 {
            for sign in [-1.0, 1.0] {
                let name = match (axis, sign > 0.0) {
                    (1, true) => "top",
                    (1, false) => "bottom",
                    _ => "side",
                };
                let facing = match (axis, sign > 0.0) {
                    (0, true) => "right",
                    (0, false) => "left",
                    (2, true) => "front",
                    (2, false) => "back",
                    _ => name,
                };
                if part.is_some_and(|p| p != name && p != facing) {
                    continue;
                }
                let (a, b) = ((axis + 1) % 3, (axis + 2) % 3);
                let corner = |x: f64, y: f64| {
                    let mut p = [0.0; 3];
                    p[axis] = sign * h[axis];
                    p[a] = x * h[a];
                    p[b] = y * h[b] * sign;
                    apply(&m, p)
                };
                let q = [
                    corner(-1.0, -1.0),
                    corner(1.0, -1.0),
                    corner(1.0, 1.0),
                    corner(-1.0, 1.0),
                ];
                out.extend(
                    [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
                        .into_iter()
                        .filter_map(crate::distribute::Tri::new),
                );
            }
        }
        return Some(out);
    }
    if !crate::builders::KINDS.contains(&kind) {
        return None;
    }
    let mesh = mesh_of(doc, id, item, seconds, outlines).ok()?;
    let all: Vec<u32>;
    let tris: &[u32] = match part {
        Some(name) => mesh
            .parts
            .get(name)
            .or_else(|| mesh.closed.get(name).map(|c| &c.0))?,
        None => {
            all = (0..mesh.triangles() as u32).collect();
            &all
        }
    };
    for &t in tris {
        let k = 3 * t as usize;
        let p = [0, 1, 2].map(|j| apply(&m, mesh.positions[mesh.indices[k + j] as usize]));
        out.extend(crate::distribute::Tri::new(p));
    }
    Some(out)
}

/// #2013: the elements of instancer `id` from its `from: {distribute}` (`from`), laid out over
/// what the scatter names as the items stand: its prototypes and each element in ID order.
#[allow(clippy::too_many_arguments)]
pub(super) fn scattered(
    map: &Map<String, Value>,
    doc: &Value,
    items: &Items<'_>,
    id: &str,
    params: &Value,
    from: &Value,
    seconds: f64,
    outlines: Outlines<'_>,
    planted: Option<&str>,
) -> Result<(Vec<String>, Arc<Vec<crate::distribute::Row>>), Refused> {
    let path = format!("items/{id}/params");
    let of = crate::cut::prototypes(params, &path)?;
    let at = format!("{path}/from/distribute");
    let Some(d) = from.get("distribute").filter(|d| d.is_object()) else {
        return refused("out_of_range", format!("{path}/from"));
    };
    // Rows come from the scatter or from written columns, never both.
    if let Some(column) = ["ids", "pos", "rot", "yaw", "proto", "hidden"]
        .into_iter()
        .find(|c| params.get(c).is_some_and(|v| !v.is_null()))
    {
        return refused("out_of_range", format!("{path}/{column}"));
    }
    let shapes_of =
        |name: &str, field: String| -> Result<Vec<deep_canvas::geometry_audit::Shape>, Refused> {
            let ids = named_items(map, items, name).ok_or(Refused {
                code: "ref_unresolved",
                path: field,
            })?;
            Ok(ids
                .iter()
                .filter_map(|x| {
                    crate::shapes::of(doc, x, items.get(x)?, &world(items, x), seconds)
                        .ok()
                        .flatten()
                })
                .flat_map(|(s, _)| s)
                .collect())
        };
    let on = d.get("on").and_then(Value::as_str).ok_or(Refused {
        code: "ref_unresolved",
        path: format!("{at}/on"),
    })?;
    if !items.contains_key(on.split('#').next().unwrap_or(on)) {
        return refused("ref_unresolved", format!("{at}/on"));
    }
    let Some(faces) = faces_of(doc, items, on, seconds, outlines) else {
        return refused("out_of_range", format!("{at}/on"));
    };
    let mut avoid = Vec::new();
    match d.get("avoid") {
        None | Some(Value::Null) => {}
        Some(Value::Array(list)) => {
            for (k, name) in list.iter().enumerate() {
                let name = name.as_str().ok_or(Refused {
                    code: "out_of_range",
                    path: format!("{at}/avoid/{k}"),
                })?;
                avoid.extend(shapes_of(name, format!("{at}/avoid/{k}"))?);
            }
        }
        Some(_) => return refused("out_of_range", format!("{at}/avoid")),
    }
    let project = match d.get("project") {
        None | Some(Value::Null) => Vec::new(),
        Some(p) => {
            let to = p.get("to").and_then(Value::as_str).ok_or(Refused {
                code: "ref_unresolved",
                path: format!("{at}/project/to"),
            })?;
            shapes_of(to, format!("{at}/project/to"))?
        }
    };
    let identity = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let protos = of
        .iter()
        .map(|p| {
            let shapes = items.get(p).and_then(|i| {
                crate::shapes::of(doc, p, i, &identity, seconds)
                    .ok()
                    .flatten()
            });
            let mut b = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];
            for s in shapes.iter().flat_map(|(s, _)| s) {
                let [lo, hi] = s.aabb();
                for k in 0..3 {
                    b[0][k] = b[0][k].min(lo[k]);
                    b[1][k] = b[1][k].max(hi[k]);
                }
            }
            if b[0][0] <= b[1][0] {
                b
            } else {
                [[0.0; 3]; 2]
            }
        })
        .collect();
    let scene = crate::distribute::Scene {
        on: faces,
        avoid,
        project,
        protos,
        world: world(items, id),
        id,
        planted,
    };
    Ok((of, Arc::new(crate::distribute::rows(d, &at, &scene)?)))
}

/// #2013: the elements instancer `id` places at `t` (flicks): its `from: {distribute}`'s, or its
/// written rows, each as its columns hold it (`{id, proto, pos, yaw | rot, scale}`), in ID
/// order; `None` for an item that is no instancer.
pub fn elements_at(
    doc: &Value,
    t: i64,
    id: &str,
    planted: Option<&str>,
) -> Result<Option<Vec<crate::distribute::Row>>, Refused> {
    let Some(map) = doc.as_object() else {
        return refused("out_of_range", "");
    };
    let program = Program::compile(map).map_err(|r| Refused {
        code: r.code,
        path: r.path,
    })?;
    let mut state = program.state();
    program.evaluate_local(t, eval::Validity::Full, &mut state);
    let empty = Map::new();
    let doc_items = map
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let written = eval::written(map, &program, &state);
    let mut items = Items::new(doc_items, &written, &state, &program);
    let seconds = t as f64 / deep_canvas::camera::FLICKS_PER_SECOND as f64;
    rest(
        doc,
        &program,
        &mut items,
        seconds,
        Rests::All,
        &mut Vec::new(),
    );
    let Some(item) = items
        .get(id)
        .filter(|i| i.get("kind").and_then(Value::as_str) == Some("instance@1"))
    else {
        return Ok(None);
    };
    let empty = Value::Object(Map::new());
    let params = item.get("params").unwrap_or(&empty);
    let mut rows = match params.get("from").filter(|f| !f.is_null()) {
        Some(from) => scattered(
            map,
            doc,
            &items,
            id,
            params,
            from,
            seconds,
            Outlines::default(),
            planted,
        )?
        .1
        .to_vec(),
        None => crate::cut::elements(params, &format!("items/{id}/params"))?
            .1
            .into_iter()
            .map(|e| {
                let r = rotation_of(&e.at);
                let scale = sqrt(
                    e.at[0][0] * e.at[0][0] + e.at[1][0] * e.at[1][0] + e.at[2][0] * e.at[2][0],
                );
                crate::distribute::Row {
                    id: e.id as u32,
                    proto: e.proto,
                    pos: origin(&e.at),
                    yaw: deep_canvas::ops::deg(deep_canvas::ops::atan2(r[0][2], r[0][0])),
                    turn: Some(r),
                    scale,
                }
            })
            .collect(),
    };
    rows.sort_by_key(|r| r.id);
    Ok(Some(rows))
}

/// Each item of `doc` at `t` as evaluated, in item order, with its world transform without its
/// size: what the spatial index (#421) bounds and queries.
pub fn placed_at(doc: &Value, t: i64) -> Result<Vec<(String, Value, Affine3)>, Refused> {
    items_at(doc, t, |_, items| {
        (items.iter())
            .map(|(id, item)| (id.clone(), item.clone(), world(items, id)))
            .collect()
    })
}

pub(super) fn items_at<R>(
    doc: &Value,
    t: i64,
    read: impl FnOnce(&Map<String, Value>, &Items<'_>) -> R,
) -> Result<R, Refused> {
    let Some(map) = doc.as_object() else {
        return refused("out_of_range", "");
    };
    let program = compiled_once(map, None)?;
    let mut state = program.state();
    program.evaluate_local(t, eval::Validity::Full, &mut state);
    let empty = Map::new();
    let doc_items = map
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let written = eval::written(map, &program, &state);
    let mut items = Items::new(doc_items, &written, &state, &program);
    let seconds = t as f64 / deep_canvas::camera::FLICKS_PER_SECOND as f64;
    rest(
        doc,
        &program,
        &mut items,
        seconds,
        Rests::All,
        &mut Vec::new(),
    );
    Ok(read(map, &items))
}

/// An item's Object shadow flag: true unless it says false.
pub(super) fn shadows(item: &Value, name: &str) -> bool {
    item.get(name).and_then(Value::as_bool).unwrap_or(true)
}

/// Whether a solid casts: its Object flag, and its material's `shadow` (#421).
pub(super) fn casts(item: &Value, material: &Option<Material>) -> bool {
    shadows(item, "cast_shadow") && material.as_ref().is_none_or(|m| m.casts || m.colored)
}

/// A solid's outline: its own stroke, else its material's ink in the ink's role at its weight;
/// an ink on a part the outline can't follow is refused as a stroke there is (#421).
pub(super) fn inked(
    own: Option<Stroke>,
    material: &Option<Material>,
    shape: Shape,
    path: &str,
) -> Result<Option<Stroke>, Refused> {
    let Some((color, width)) = material.as_ref().and_then(|m| m.ink) else {
        return Ok(own);
    };
    if own.is_some() {
        return Ok(own);
    }
    if !matches!(shape, Shape::Box | Shape::Built(_)) {
        return refused("stroke_shape", format!("{path}/material"));
    }
    Ok(Some(Stroke {
        color,
        width,
        exact: false,
    }))
}

/// A light's face axes: its local +X and +Y in the world, unit.
pub(super) fn axes(m: &Affine3) -> [Vec3; 2] {
    [
        normalize(turn(m, [1.0, 0.0, 0.0])),
        normalize(turn(m, [0.0, 1.0, 0.0])),
    ]
}

/// A light's flicker: a gain, or the value at t of the document channel its `flicker` names; 1
/// with none.
pub(super) fn flicker(
    program: &Program,
    state: &State,
    params: &Value,
    path: &str,
) -> Result<f64, Refused> {
    match params.get("flicker") {
        None | Some(Value::Null) => Ok(1.0),
        Some(Value::Number(_)) => num(params.get("flicker")).ok_or(Refused {
            code: "out_of_range",
            path: format!("{path}/flicker"),
        }),
        Some(v) => v
            .as_str()
            .and_then(|c| program.channel_value(state, c))
            .ok_or(Refused {
                code: "ref_unresolved",
                path: format!("{path}/flicker"),
            }),
    }
}

/// A `mesh.asset@1`'s mesh, read from the store, with the name every item of that asset and
/// node shares; with a soft volume's skin written on `item` (#2457) its vertices are where the
/// skin puts them, and the mesh is that item's alone.
pub(super) fn asset_mesh(
    (read, files): Stored<'_>,
    id: &str,
    params: &Value,
    item: &Value,
) -> Result<(Arc<crate::geom::Mesh>, Option<String>), Refused> {
    let path = format!("items/{id}/params");
    let Some(sha) = params.get("sha256").and_then(Value::as_str) else {
        return refused("out_of_range", format!("{path}/sha256"));
    };
    let node = params.get("node").cloned().unwrap_or(Value::from(0));
    let name = format!("{sha}#{node}");
    let mesh = files.mesh(name.clone(), || {
        let Some(bytes) = read(sha) else {
            return refused("asset_missing", format!("{path}/sha256"));
        };
        crate::gltf::mesh(&bytes, &node).map_err(|p| match crate::gltf::code(&p) {
            "out_of_range" => Refused {
                code: "out_of_range",
                path: format!("{path}/sha256"),
            },
            code => Refused {
                code,
                path: format!("items/{id}/{p}"),
            },
        })
    })?;
    if item.get("skin").is_none() {
        return Ok((mesh, Some(name)));
    }
    let mesh = crate::skin::applied(Arc::unwrap_or_clone(mesh), item).map_err(|at| Refused {
        code: "out_of_range",
        path: format!("items/{id}/{at}"),
    })?;
    Ok((Arc::new(mesh), None))
}

/// An item's level of detail (#425): its `lod` bands and, for a mesh the simplify job gave
/// levels, those levels keyed off its `hash`; none when it has neither.
pub(crate) fn lod_of(
    item: &Value,
    path: &str,
    bounds: [Vec3; 2],
    mesh: Option<(&Arc<crate::geom::Mesh>, u64)>,
    doc: &Map<String, Value>,
) -> Result<Option<Arc<crate::lod::Lod>>, Refused> {
    let bands = crate::lod::bands_of(item, path.trim_end_matches("/params"))?;
    let leveled = mesh.filter(|(m, _)| !m.lods.is_empty());
    if bands.is_none() && leveled.is_none() {
        return Ok(None);
    }
    let crate::lod::Bands {
        bands,
        margin,
        proxy,
    } = bands.unwrap_or(crate::lod::Bands {
        bands: Vec::new(),
        margin: 0.1,
        proxy: None,
    });
    let (levels, extent) = match leveled {
        Some((m, h)) => (crate::lod::levels(m, h), m.lod_extent),
        None => {
            let sides = [0, 1, 2].map(|k| bounds[1][k] - bounds[0][k]);
            (Vec::new(), sides.into_iter().fold(0.0, f64::max))
        }
    };
    // A mesh without levels draws a proxy band as the proxy the renderer makes of it (#2738).
    let proxy_source = match (proxy, mesh) {
        (Some(_), Some((m, h))) if levels.is_empty() => Some((m.clone(), h)),
        _ => None,
    };
    Ok(Some(Arc::new(crate::lod::Lod {
        bands,
        margin,
        bounds,
        levels,
        extent,
        lod_px: crate::lod::lod_px(doc),
        proxy,
        proxy_source,
        proxy_mesh: None,
        tile: None,
    })))
}

fn deforming_lod(
    item: &Value,
    id: &str,
    (mesh, hash): (&Arc<crate::geom::Mesh>, u64),
    skin: &crate::skinning::SolidSkin,
    doc: &Map<String, Value>,
) -> Result<Option<Arc<crate::lod::Lod>>, Refused> {
    let proxy = crate::lod::proxy_band(item, id);
    let bands = match (proxy, crate::gltf::planted("admits_posed_proxy")) {
        (Some(at), false) => return refused("out_of_range", at),
        (Some(_), true) => item,
        (None, _) => &Value::Null,
    };
    let at = format!("items/{id}");
    let mut lod = lod_of(bands, &at, skin.bounds, Some((mesh, hash)), doc)?;
    if let Some(l) = &mut lod {
        Arc::make_mut(l).extent *= skin.scale();
    }
    Ok(lod)
}

/// A built solid's world bounds' corners.
pub(crate) fn corners_of(s: &Solid) -> Vec<Vec3> {
    let Some(mesh) = &s.mesh else {
        return Vec::new();
    };
    let bounds = match (&s.skin, &s.strands) {
        (Some(k), _) => k.bounds,
        (None, Some(k)) => k.bounds,
        (None, None) => mesh.bounds(),
    };
    bounds_corners(&s.model, bounds).into()
}

pub(super) fn bounds_corners(model: &Affine3, bounds: [Vec3; 2]) -> [Vec3; 8] {
    std::array::from_fn(|c| {
        let point = std::array::from_fn(|axis| bounds[(c >> axis) & 1][axis]);
        apply(model, point)
    })
}

/// Object: `materials` (#1636): an item's mesh split by material, each part `named` drawn in its
/// material and the rest in the item's `material`: per material the item naming it, its
/// triangles over all the mesh's vertices (so each vertex keeps its place, as a level's do), and
/// a hash keyed off `hash` by those triangles, so equal meshes split alike share their shapes.
pub(super) fn by_material(
    items: &Items<'_>,
    id: &str,
    item: &Value,
    named: &Value,
    mesh: &Arc<crate::geom::Mesh>,
    hash: u64,
) -> Result<Vec<(Value, crate::geom::Mesh, u64)>, Refused> {
    let Some(named) = named.as_object() else {
        return refused("out_of_range", format!("items/{id}/materials"));
    };
    let own = item.get("material").and_then(Value::as_str);
    for (part, m) in named {
        let unresolved = || Refused {
            code: "ref_unresolved",
            path: format!("items/{id}/materials/{part}"),
        };
        if !mesh.parts.contains_key(part) && !mesh.closed.contains_key(part) {
            return Err(unresolved());
        }
        let material = |m: &&str| {
            let kind = items.get(m).and_then(|i| i.get("kind"));
            light::is_material(kind.and_then(Value::as_str))
        };
        m.as_str().filter(material).ok_or_else(unresolved)?;
    }
    // Each triangle's material: the first part naming it, else the item's own.
    let mut groups: BTreeMap<Option<&str>, Vec<u32>> = BTreeMap::new();
    for (t, m) in mesh.materials(named, own).into_iter().enumerate() {
        groups.entry(m).or_default().push(t as u32);
    }
    let holder = |m: Option<&str>| {
        let mut h = item.clone();
        if let Some(m) = m.filter(|m| Some(*m) != own) {
            h["material"] = Value::from(m);
        }
        h
    };
    if groups.len() == 1 {
        let m = groups.into_keys().next().flatten();
        return Ok(vec![(holder(m), crate::geom::Mesh::clone(mesh), hash)]);
    }
    let whole = RoundedAs::of(mesh);
    Ok(groups
        .into_iter()
        .map(|(m, tris)| {
            let indices: Vec<u32> = (tris.iter())
                .flat_map(|&t| {
                    mesh.indices[3 * t as usize..3 * t as usize + 3]
                        .iter()
                        .copied()
                })
                .collect();
            let mut h = deep_canvas::schedule::Hasher::new("scene3d.material_part");
            h.text(&hash.to_string());
            let bytes: Vec<u8> = tris.iter().flat_map(|t| t.to_le_bytes()).collect();
            h.bytes(&bytes);
            let key = h.finish().0;
            let part = crate::geom::Mesh {
                positions: mesh.positions.clone(),
                normals: mesh.normals.clone(),
                indices,
                uv0: mesh.uv0.clone(),
                uv1: mesh.uv1.clone(),
                tangents: mesh.tangents.clone(),
                attributes: mesh.attributes.clone(),
                sway: mesh.sway.clone(),
                terrain: mesh.terrain.clone(),
                rounded_as: Some(whole.clone()),
                ..Default::default()
            };
            let hash = u64::from_le_bytes([
                key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
            ]);
            (holder(m), part, hash)
        })
        .collect())
}

/// Whether the node a `mesh.asset@1` names has a primitive that names one of the file's materials
/// (#423), so it draws with them rather than with the item's paint.
fn asset_has_materials((read, files): Stored<'_>, params: &Value) -> bool {
    let Some(sha) = params.get("sha256").and_then(Value::as_str) else {
        return false;
    };
    let node = params.get("node").cloned().unwrap_or(Value::from(0));
    files.shaded((sha.to_string(), node.to_string()), || {
        Some(crate::gltf::node_materials(&read(sha)?, &node))
    })
}

pub(super) fn drawn_by_its_file(stored: Stored<'_>, params: &Value, item: &Value) -> bool {
    params.pointer("/node/scene").is_some()
        || (item.get("material").is_none() && asset_has_materials(stored, params))
        || crate::skinning::skinned_node(stored.0, params)
}

/// A `mesh.asset@1` naming a file's scene (#423): one solid per triangle primitive of each node,
/// picked as `<item>#<node name>` (or its index), placed at the item's `model` × the node's world
/// matrix, shaded by the `material@1` the import made of its glTF material. Naming one node, it
/// draws that node's primitives alone, in the node's own space, picked as the item; with a soft
/// volume's skin written on `item` (#2457) their vertices are where the skin puts them, welded
/// across the node's primitives as its mesh is.
#[allow(clippy::type_complexity)]
pub(super) fn asset_scene(
    (read, files): Stored<'_>,
    (id, params, item): (&str, &Value, &Value),
    (items, around): (&Items<'_>, &crate::skinning::Around<'_, '_>),
    model: &Affine3,
    look: &Look3,
    (program, t): (&Program, i64),
) -> Result<
    (
        Vec<Solid>,
        Vec<([[f64; 4]; 3], Value)>,
        Vec<(Shape, String)>,
        Option<Arc<crate::skinning::Posed>>,
    ),
    Refused,
> {
    let path = format!("items/{id}/params/sha256");
    let Some(sha) = params.get("sha256").and_then(Value::as_str) else {
        return refused("out_of_range", path);
    };
    let held = || {
        read(sha).ok_or_else(|| Refused {
            code: "asset_missing",
            path: path.clone(),
        })
    };
    let scene_i = params
        .pointer("/node/scene")
        .and_then(Value::as_u64)
        .unwrap_or(0) as usize;
    let one = params.get("node").filter(|n| n.get("scene").is_none());
    let at = format!("items/{id}/params");
    let asked = crate::strands::asked(params, &at)?;
    let imported = files.scene((sha.to_string(), scene_i, asked.is_some()), || {
        crate::gltf::import_lines(&held()?, sha, scene_i, read, asked.is_some()).map_err(|p| {
            Refused {
                code: crate::gltf::code(&p),
                path: format!("items/{id}/{p}"),
            }
        })
    })?;
    let bound = (asked.as_ref())
        .map(|a| crate::strands::bound(read, sha, a, &at))
        .transpose()?;
    let mut scalp = None;
    let skinned = match one.filter(|_| item.get("skin").is_some()) {
        Some(node) => {
            let off = |at: &str| Refused {
                code: "out_of_range",
                path: format!("items/{id}/{at}"),
            };
            let mesh = files.mesh(format!("{sha}#{node}"), || {
                crate::gltf::mesh(&held()?, node).map_err(|_| off("params/sha256"))
            })?;
            let mesh = crate::skin::applied(Arc::unwrap_or_clone(mesh), item);
            Some(mesh.map_err(|at| off(&at))?)
        }
        None => None,
    };
    let mut posed = match skinned {
        Some(_) => None,
        None => crate::skinning::posed(read, (sha, around, params), id, model, (program, t))
            .map_err(|p| match p.split_once(": ") {
                Some(("cycle", bones)) => Refused {
                    code: "cycle",
                    path: format!("items/{id}#{bones}"),
                },
                Some(("out_of_range", at)) => Refused {
                    code: "out_of_range",
                    path: at.to_string(),
                },
                Some(("skeleton_mismatch", bone)) => Refused {
                    code: "skeleton_mismatch",
                    path: format!("items/{id}#{bone}"),
                },
                Some(("ref_unresolved", bone)) => Refused {
                    code: "ref_unresolved",
                    path: format!("items/{id}#{bone}"),
                },
                Some(("array_unresolved", at)) => Refused {
                    code: "ref_unresolved",
                    path: at.to_string(),
                },
                Some(("bad_column", at)) => Refused {
                    code: "bad_column",
                    path: at.to_string(),
                },
                _ if p == "skin/pose" => Refused {
                    code: "out_of_range",
                    path: format!("items/{id}/params/skin/pose"),
                },
                _ => Refused {
                    code: crate::gltf::code(&p),
                    path: format!("items/{id}/params/sha256"),
                },
            })?,
    };
    if let Some(ps) = posed.as_mut().filter(|ps| !ps.pointed.is_empty()) {
        ps.materials = (imported.materials.iter().enumerate())
            .map(|(m, mat)| {
                let file = ps.skeleton.materials.get(m).unwrap_or(&Value::Null);
                let at = (m, file, &mat.params);
                crate::gltf::pointers::material_params(at, &imported.kept, &ps.pointed)
            })
            .collect();
    }
    let model = &posed.as_ref().map_or(*model, |ps| ps.model);
    let variant = match params.get("variant") {
        None => None,
        Some(v) => Some(
            imported
                .variants
                .iter()
                .position(|n| Some(n.as_str()) == v.as_str())
                .ok_or_else(|| Refused {
                    code: "out_of_range",
                    path: format!("items/{id}/params/variant"),
                })?,
        ),
    };
    let lobe_ops: Vec<Option<SolidOp>> = imported
        .materials
        .iter()
        .enumerate()
        .map(|(m, material)| {
            let item = crate::gltf::lobe_operator(material)?;
            Some(SolidOp {
                id: format!("{id}#operator{m}"),
                item: Arc::new(item),
                t: 0.0,
                doc_seed: 0,
                lobe_inputs: true,
                wide_fetches: false,
            })
        })
        .collect();
    // How many of the skinned mesh's vertices the primitives before this one hold.
    let mut before = 0;
    let mut out = Vec::new();
    let mut drawn_as = Vec::new();
    // The file's punctual lights at their world transforms under the item's (#428).
    let keyed = |k: usize| {
        let pointed = posed.as_ref().map_or(&[][..], |ps| &ps.pointed[..]);
        let light = crate::gltf::pointers::Pointed::Light(k);
        pointed
            .iter()
            .find(|(p, _)| *p == light)
            .and_then(|(_, v)| v.first().copied())
    };
    let lights = (imported.lights.iter().enumerate())
        .map(|(k, (w, l))| {
            let mut l = l.clone();
            if let Some(v) = keyed(k) {
                l["intensity"] = serde_json::json!(v);
            }
            (matmul(model, w), l)
        })
        .collect();
    let kept_ids = params.get("import_ids").and_then(Value::as_array);
    let mut reach: f64 = 0.0;
    for (k, node) in imported.nodes.iter().enumerate() {
        let node_id = kept_ids
            .and_then(|ids| ids.get(node.index)?.as_str())
            .unwrap_or(&node.id);
        let overrides = params.get("overrides").and_then(|o| o.get(node_id));
        let named = |n: &Value| match n {
            Value::Number(i) => i.as_u64() == Some(node.index as u64),
            Value::String(s) => *s == node.name,
            _ => false,
        };
        if one.is_some_and(|n| !named(n)) {
            continue;
        }
        let skinned_node = posed.as_mut().and_then(|ps| {
            let k = ps
                .skeleton
                .skinned
                .iter()
                .position(|s| s.node == node.index)?;
            ps.drawn.push(node.index);
            Some(k)
        });
        let solid_model = match (one, &posed, skinned_node) {
            (_, _, Some(_)) => *model,
            (Some(_), _, _) => *model,
            (None, Some(ps), None) if ps.moves => matmul(model, &ps.worlds[node.index]),
            (None, _, None) => matmul(model, &node.world),
        };
        for (p, prim) in node.primitives.iter().enumerate() {
            let mut mesh = prim.mesh.clone();
            let drawn = prim.material_under(variant);
            let chosen = chosen_op(items, (id, item), node_id, (around.doc, program, t))?;
            let op = chosen.or_else(|| drawn.and_then(|m| lobe_ops.get(m).cloned().flatten()));
            let bind = op
                .as_ref()
                .filter(|o| crate::skinning::bind::in_bind_space(o));
            let held = posed.as_ref().zip(skinned_node).and_then(|(ps, k)| {
                let at = (ps.skeleton.skinned[k].primitives.iter())
                    .position(|sp| sp.index == prim.index)?;
                Some((ps, k, at))
            });
            if let Some(o) = bind {
                crate::skinning::bind::admitted(o, id, held.is_some(), &prim.mesh)?;
            }
            if let Some(s) = &skinned {
                let own = before..before + mesh.positions.len();
                before = own.end;
                let (Some(positions), Some(normals)) =
                    (s.positions.get(own.clone()), s.normals.get(own))
                else {
                    return refused("out_of_range", format!("items/{id}/skin/positions"));
                };
                let own = Arc::make_mut(&mut mesh);
                (own.positions, own.normals) = (positions.to_vec(), normals.to_vec());
                own.rounded_as = None;
            }
            if mesh.triangles() == 0 {
                continue;
            }
            let pick = match one {
                Some(_) => id.to_string(),
                None => format!("{id}#{node_id}"),
            };
            let mat_id = format!("{id}#material{}", drawn.map_or(-1, |m| m as i64));
            let keyed = posed.as_ref().and_then(|ps| ps.materials.get(drawn?));
            let fields = drawn
                .and_then(|m| imported.materials.get(m))
                .map(|m| keyed.unwrap_or(&m.params))
                .map_or_else(|| serde_json::json!({"metallic": 1.0, "roughness": 1.0, "base_color": [1, 1, 1, 1]}), Value::clone);
            let mut mat_item = chosen_material(items, (id, item), node_id)?
                .unwrap_or_else(|| serde_json::json!({"kind": "material@1", "params": fields}));
            for (field, value) in overrides.and_then(Value::as_object).into_iter().flatten() {
                mat_item["params"][field] = value.clone();
            }
            let holder = serde_json::json!({"material": mat_id});
            let named = |n: &str| (n == mat_id).then_some(&mat_item);
            let material = light::material(&holder, named, look, id)?;
            let maps = light::maps(&holder, named, &Map::new(), &material)?;
            let lobe_maps = drawn
                .and_then(|m| imported.materials.get(m))
                .is_some_and(|m| !m.lobes.is_empty());
            let tint = vertex_colored(&mut mesh, material.as_ref(), maps.as_deref(), lobe_maps);
            if held.is_some() && tint.is_some() {
                Arc::make_mut(&mut mesh)
                    .tangents
                    .clone_from(&prim.mesh.tangents);
            }
            let mut h = deep_canvas::schedule::Hasher::new("scene3d.mesh");
            match (&skinned, &held) {
                // A skinned mesh is drawn as what it holds, as a built item's is.
                (Some(_), _) => h.bytes(&deep_canvas::schedule::Canonical::canonical_bytes(&*mesh)),
                (None, Some(_)) => h.text(&format!(
                    "{sha}#scene{scene_i}#{k}#{p}{}#skin{id}",
                    tint.as_deref().unwrap_or_default()
                )),
                (None, None) => h.text(&format!(
                    "{sha}#scene{scene_i}#{k}#{p}{}",
                    tint.unwrap_or_default()
                )),
            };
            let key = h.finish().0;
            let hash = u64::from_le_bytes([
                key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
            ]);
            let skin = match held {
                Some((ps, k, at)) => {
                    let (bones, grow) = match bind {
                        Some(o) => {
                            let skin = ps.skeleton.skinned[k].skin;
                            let bones = crate::skinning::bind::bones(o, ps, skin)?;
                            (bones, crate::skinning::bind::reach(o))
                        }
                        None => (Vec::new(), 0.0),
                    };
                    reach = reach.max(grow);
                    Some(ps.solid_skin((k, at), (bones, grow), (Shape::Built(hash), &mesh)))
                }
                None => None,
            };
            let lod = match &skin {
                Some(k) => deforming_lod(item, id, (&mesh, hash), k, around.doc)?,
                None => None,
            };
            // Its coverage: the factor's alpha, which a mask's cutoff and a blend read with the
            // base color map's (opaque parts whole).
            let alpha = material.as_ref().map_or(1.0, |m| match m.alpha_mode {
                light::AlphaMode::Opaque => 1.0,
                _ => m.base[3],
            });
            let solid = Solid {
                id: pick,
                shape: Shape::Built(hash),
                model: solid_model,
                color: material
                    .as_ref()
                    .map_or([204; 3], |m| [m.base[0], m.base[1], m.base[2]].map(encode8)),
                stroke: None,
                mesh: Some(mesh),
                lod,
                mask: None,
                cast_only: false,
                receiver_sets: 0,
                caster_sets: 0,
                inset: Default::default(),
                cast_shadow: true,
                receive_shadow: true,
                emission: material.as_ref().map_or([0.0; 3], |m| m.emission),
                material: material.map(std::sync::Arc::new),
                sort_bias: 0.0,
                alpha,
                maps,
                op,
                cut: false,
                per_pixel: false,
                adjust: None,
                batch: 0,
                row: 0,
                sway: None,
                skin,
                strands: None,
                dent: None,
            };
            drawn_as.push((solid.shape, mat_id.clone()));
            let rooted = |b: &crate::strands::Bound| {
                (b.root_node, b.root_primitive) == (node.index, prim.index)
            };
            if bound.as_deref().is_some_and(rooted) {
                scalp = Some(solid.clone());
            }
            match one.is_none() && !node.instances.is_empty() {
                false => out.push(solid),
                true => out.extend(node.instances.iter().enumerate().map(|(r, w)| Solid {
                    id: format!("{id}#{}.{r}", node.id),
                    model: matmul(model, w),
                    ..solid.clone()
                })),
            }
        }
    }
    if let Some(ps) = posed.as_mut() {
        ps.reach = reach;
    }
    if let (Some(asked), Some(bound)) = (asked, bound) {
        let Some(scalp) = scalp else {
            return refused("out_of_range", format!("{at}/strands/root"));
        };
        let fields = (bound.material)
            .and_then(|m| imported.materials.get(m))
            .map_or_else(
                || serde_json::json!({"roughness": 1.0}),
                |m| m.params.clone(),
            );
        let mut mat_item = chosen_material(items, (id, item), &asked.from)?
            .unwrap_or_else(|| serde_json::json!({"kind": "material@1", "params": fields}));
        let overrides = params.get("overrides").and_then(|o| o.get(&asked.from));
        for (field, value) in overrides.and_then(Value::as_object).into_iter().flatten() {
            mat_item["params"][field] = value.clone();
        }
        let mat_id = format!("{id}#strands");
        let holder = serde_json::json!({"material": mat_id});
        let named = |n: &str| (n == mat_id).then_some(&mat_item);
        let mut material = light::material(&holder, named, look, id)?;
        if let Some(m) = &mut material {
            m.double_sided = true;
        }
        let color = (material.as_ref())
            .map_or([204; 3], |m| [m.base[0], m.base[1], m.base[2]].map(encode8));
        let solid =
            crate::strands::solid(id, asked, bound, &scalp, (material.map(Arc::new), color));
        drawn_as.push((solid.shape, mat_id));
        out.push(solid);
    }
    Ok((out, lights, drawn_as, posed.map(Arc::new)))
}

fn chosen_op(
    items: &Items<'_>,
    (id, item): (&str, &Value),
    part: &str,
    (doc, program, t): (&Map<String, Value>, &Program, i64),
) -> Result<Option<SolidOp>, Refused> {
    let named = item.get("materials").and_then(|m| m.get(part));
    let Some(name) = named
        .or_else(|| item.get("material"))
        .filter(|m| !m.is_null())
    else {
        return Ok(None);
    };
    let holder = serde_json::json!({ "material": name });
    op_of(items, doc, program, t, id, &holder)
}

fn chosen_material(
    items: &Items<'_>,
    (id, item): (&str, &Value),
    part: &str,
) -> Result<Option<Value>, Refused> {
    let (name, path) = match item.get("materials").and_then(|m| m.get(part)) {
        Some(m) => (m, format!("items/{id}/materials/{part}")),
        None => match item.get("material").filter(|m| !m.is_null()) {
            Some(m) => (m, format!("items/{id}/material")),
            None => return Ok(None),
        },
    };
    let material = name
        .as_str()
        .and_then(|n| items.get(n))
        .filter(|m| light::is_material(m.get("kind").and_then(Value::as_str)));
    match material {
        Some(m) => Ok(Some(serde_json::json!({
            "kind": m["kind"],
            "params": m.get("params").cloned().unwrap_or_else(|| serde_json::json!({})),
        }))),
        None => refused("ref_unresolved", path),
    }
}

fn vertex_colored(
    mesh: &mut Arc<crate::geom::Mesh>,
    material: Option<&light::Material>,
    maps: Option<&light::Maps>,
    lobe_maps: bool,
) -> Option<String> {
    let m = material?;
    let channels = ["color.r", "color.g", "color.b"];
    if !channels.iter().all(|c| mesh.attributes.contains_key(*c)) {
        return None;
    }
    let mesh = Arc::make_mut(mesh);
    for (k, c) in channels.iter().enumerate() {
        for v in mesh.attributes.get_mut(*c).into_iter().flatten() {
            let linear = deep_canvas::color::srgb_decode(*v) * m.base[k];
            *v = deep_canvas::color::srgb_encode(linear);
        }
    }
    let reads_tangent =
        maps.is_some_and(|m| m.normal.is_some()) || m.lobes.anisotropy != 0.0 || lobe_maps;
    if !reads_tangent {
        mesh.tangents = vec![[0.0; 4]; mesh.positions.len()];
    }
    Some(format!("#tint{:?}{reads_tangent}", &m.base[..3]))
}

/// A figure lights one item at most (Object: `tone`, "one lit per figure"), and every tone is
/// of the closed list.
pub(super) fn tones(map: &Map<String, Value>) -> Result<(), Refused> {
    let mut lit = false;
    for (id, item) in map
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let Some(tone) = item.get("tone") else {
            continue;
        };
        match tone.as_str() {
            Some("lit") if lit && map.get("profile").and_then(Value::as_str) == Some("figure") => {
                return refused("out_of_range", format!("items/{id}/tone"));
            }
            Some("lit") => lit = true,
            Some("faint" | "lo" | "mid" | "hi") => {}
            _ => return refused("out_of_range", format!("items/{id}/tone")),
        }
    }
    Ok(())
}

/// The material operator a solid's material names, on the solid's own clock (#429): inside a
/// time-remapped recipe instance, child time.
pub(super) fn solid_op(
    items: &Items<'_>,
    map: &Map<String, Value>,
    program: &Program,
    t: i64,
    id: &str,
    item: &Value,
) -> Result<Option<SolidOp>, Refused> {
    let op = op_of(items, map, program, t, id, item)?;
    if let Some(o) = &op {
        crate::skinning::bind::admitted(o, id, false, &crate::geom::Mesh::default())?;
    }
    Ok(op)
}

fn op_of(
    items: &Items<'_>,
    map: &Map<String, Value>,
    program: &Program,
    t: i64,
    id: &str,
    item: &Value,
) -> Result<Option<SolidOp>, Refused> {
    let Some((op, op_item)) = light::material_op(item, |m| items.get(m))? else {
        return Ok(None);
    };
    let motion = &program.motion;
    let own = motion.item_time(id, eval::position(motion, t).0) - motion.transport.start;
    Ok(Some(SolidOp {
        id: op.to_string(),
        item: Arc::new(crate::gpu::grouped(op_item, |g| items.get(g)).into_owned()),
        t: own as f64 / deep_canvas::camera::FLICKS_PER_SECOND as f64,
        doc_seed: deep_canvas::document::seed(map),
        lobe_inputs: false,
        wide_fetches: matches!(
            map.get("budget").and_then(|b| b["class"].as_str()),
            Some("showpiece" | "export")
        ),
    }))
}
