//! The scene3d canvas module (technical design: Canvas modules, the module table's scene3d row),
//! registered through the registry and seal (#305): its manifest, its R2 subset's kinds (Marks in
//! 3D) and the two passes its render module adds to the frame, the geometry of its 3D writer
//! layers and the output pass that tone-maps and encodes them. A build without it refuses a
//! document holding one of these kinds with `module_missing`, and so does a camera that sets
//! `near` or `far`, which the core's camera entry already names as scene3d's.

use std::sync::Arc;

use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::refs::{kind as names, Decl, Holds};
use deep_canvas::registry::{Dependency, Manifest, Module, Range, Registrar, Semver};
use deep_canvas::schedule::{Canonical, OpError, Val, View};
use serde_json::{json, Value};

use crate::light::{self, Tie};
use crate::still::Still;

pub const EXR_READER: &str = "exr_reader";

/// The items a builder reads (#1801): a tube's or a sweep's curve, a hull's item.
const BUILDER_REFS: &[Decl] = &[
    Decl::new("params/path", Holds::Item, names::TARGET),
    Decl::new("params/along/curve", Holds::Item, names::TARGET),
    Decl::new("params/of", Holds::Item, names::TARGET),
    Decl::new("params/lines/*/curve", Holds::Item, names::TARGET),
    Decl::new("params/meets/roads/*", Holds::Item, names::TARGET),
];

/// The vertices a builder's item builds, counted from its params without building it (#1801:
/// the meter charges its passes' per-vertex terms on them).
fn built_vertices(doc: &Value, id: &str, item: &Value) -> Option<f64> {
    let kind = item.get("kind")?.as_str()?;
    let ctx = crate::builders::Ctx {
        doc,
        id,
        plants: Default::default(),
        outlines: &[],
        planted: None,
        pool: None,
    };
    let n = crate::builders::estimate(kind, item.get("params")?, &ctx).ok()?;
    Some(n as f64)
}

/// The maps a material samples, each an asset (#1801; Material: texture maps).
const MATERIAL_REFS: &[Decl] = &[
    Decl::new("params/maps/*", Holds::Asset, names::MATERIAL),
    Decl::new("params/normal_map", Holds::Asset, names::MATERIAL),
];

const FUNCTION_REFS: &[Decl] = &[Decl::new("params/function", Holds::Item, names::TARGET)];

const EMISSION_REFS: &[Decl] = &[
    Decl::new("params/emission", Holds::Item, names::TARGET),
    Decl::new("params/emission", Holds::Asset, names::ASSET),
];

/// The pass that draws every 3D writer layer's batches into the linear, object-ID and depth
/// targets.
pub const GEOMETRY_PASS: &str = "scene3d.geometry";
/// The one pass that writes the final frame: exposure, tone map and the sRGB encode.
pub const OUTPUT_PASS: &str = "scene3d.output";
/// #465: the mirror's pass, its view and its picture over the mirror's parts, after the geometry.
pub const MIRROR_PASS: &str = "scene3d.mirror";
/// #465: the flare, added into the linear image before tone mapping.
pub const FLARE_PASS: &str = "scene3d.flare";
/// #468: depth of field over the linear image, after the geometry and before bloom.
pub const DOF_PASS: &str = "scene3d.dof";
pub const LENS_RESAMPLE_PASS: &str = "scene3d.lens_resample";
pub const HELD_PASS: &str = "scene3d.held";
pub const SHAFTS_PASS: &str = "scene3d.shafts";
pub const FROXEL_PASS: &str = "scene3d.froxels";
pub const VOLUME_PASS: &str = "scene3d.volumes";
pub const DATA_VOLUME_PASS: &str = "scene3d.data_volume";
/// #971: the look's local tone map over the linear image, just before the output pass reads it.
pub const LOCAL_TONE_PASS: &str = "scene3d.local_tone";
/// #166: the water's parts, drawn after the geometry and the mirror's view.
pub const WATER_PASS: &str = "scene3d.water";
/// #506: each view inset's own view, drawn whole before the frame's geometry reads its picture: in
/// the shadows place, beside the other passes that draw the scene from another eye first.
pub const INSET_VIEW_PASS: &str = "scene3d.inset_view";
/// #506: the unlit projected insets, after tone mapping, the grade and the upscale.
pub const INSET_UNLIT_PASS: &str = "scene3d.inset_unlit";
/// The key light's shadow map: the solids' vertex stage under the light's clip matrix, depth
/// only (the core's shadow pass, in the frame's shadows place).
pub const SHADOW_PASS: &str = "scene3d.shadow";
/// The key sun's cascades (#422; Light policy: cascades): one depth layer each, by the shadow
/// pass's steps.
pub const CASCADE_PASS: &str = "scene3d.cascade";
/// One face of a local light's shadow map (#446; Light policy: local shadows), by the shadow
/// pass's steps.
pub const LOCAL_SHADOW_PASS: &str = "scene3d.local_shadow";
pub const COLORED_PASS: &str = "scene3d.colored";
/// Instancers above 256 elements culled per view and per shadow map on the GPU (#484; Instance
/// `instance@1`), the core's own compute pass before the frame's draws.
pub const CULL_PASS: &str = "scene3d.cull";
/// The camera's occluders drawn depth-only, the depth pyramid built from them and the occlusion
/// test of the camera's lists against it (#1637; Instance `instance@1`), each frame, from that
/// frame's depth alone, after the cull and before anything draws.
pub const PYRAMID_PASS: &str = "scene3d.depth_pyramid";
/// The fill lights listed cell by cell in the light policy's grid (#1634; Light and the light
/// policy), when a light or the view changes, before the geometry reads the lists.
pub const FILL_PASS: &str = "scene3d.light_clusters";
/// Ambient occlusion (#418; Look `look@1`: ao): the opaque solids' depth and normal prepass, the
/// occlusion and its blur, before the geometry pass reads it; drawn only while the look has ao on.
pub const AO_PASS: &str = "scene3d.ao";
/// The object-ID target's writes: each draw's pick ID where it covers at least half the pixel.
/// They run inside the geometry pass's draws, which carry their time and the target's bytes; the
/// registry lists them apart so the steps they compile from resolve at the seal (#200).
pub const OBJECT_ID_PASS: &str = "scene3d.object_id";
/// The `gpu.step@1` steps the shadow pass compiles from (scene3d.wgsl's `mesh_vs`): each row of
/// the instance's world matrix dotted with the vertex plus its offset, the camera's clip matrix
/// times the world point (#200).
pub const SHADOW_STEPS: &[&str] = &["camera@1", "compose@1", "dot@1", "add@1", "mul@1"];
/// The steps the object-ID writes compile from: the pick ID selected where coverage is at least
/// one half (lines.wgsl's `line_fs`, scene3d_labels_sky.wgsl's `point_fs` and `text_fs`).
pub const OBJECT_ID_STEPS: &[&str] = &["ge@1", "select@1"];

fn manifest() -> Manifest {
    Manifest {
        name: "scene3d".into(),
        version: Semver {
            major: 1,
            minor: 0,
            patch: 0,
        },
        core: Range::parse("*").expect("a range"),
        depends_on: [(
            "motion".to_string(),
            Dependency {
                range: Range::parse("^1").expect("a range"),
                optional: false,
            },
        )]
        .into_iter()
        .collect(),
        feature: "scene3d".into(),
        license: "Apache-2.0".into(),
        implements: "scene3d@1".into(),
        implementation: deep_canvas::registry::Implementation::reference(
            "scene3d",
            deep_canvas::registry::Semver::parse("1.0.0").expect("a version"),
        ),
    }
}

/// The scene3d module.
pub fn module() -> Module {
    Module {
        manifest: manifest(),
        register,
    }
}

fn param(name: &'static str, ty: ParamType, default: Value) -> Param {
    Param {
        name,
        ty,
        unit: "",
        default,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    }
}

/// A structured param with the forms its reader takes (#1973), as spec.rs declares the same field.
fn json_param(name: &'static str, form: &'static str) -> Param {
    param(name, ParamType::Json(form), Value::Null)
}

fn str_param(name: &'static str, default: &str) -> Param {
    param(name, ParamType::Str, json!(default))
}

/// A mark's `fog` (Marks in 3D; #1992): whether the sky's fog applies to it.
fn fog(default: bool) -> Param {
    param("fog", ParamType::Json("bool"), json!(default))
}

fn kind(name: &'static str, params: Vec<Param>) -> Entry {
    Entry {
        family: "mark",
        name,
        versions: vec![Version {
            major: 1,
            minor: 0,
            params,
        }],
        migrations: Vec::new(),
    }
}

/// What every mark in 3D carries (Marks in 3D: common fields), with `open`, the deeper document
/// it loads by reference once it is large enough on screen (Level of detail; #383).
fn common(mut params: Vec<Param>) -> Vec<Param> {
    params.push(str_param("size_space", "screen"));
    params.push(json_param("paint", crate::spec::PAINT));
    params.push(json_param("status", crate::spec::STATUS));
    params.push(json_param("open", crate::spec::OPEN));
    params
}

fn pass<'r>(r: &'r mut Registrar, name: &str, place: &str) -> &'r mut Registrar {
    r.pass(name, place)
        .pass_on(crate::passes::on(name))
        .pass_declares(crate::passes::declared(name));
    if crate::passes::ON_THE_FLAT_VIEW.contains(&name) {
        r.pass_spread(LENS_RESAMPLE_PASS, crate::mapped_lens::frame_flat_px);
    }
    r
}

fn register(r: &mut Registrar) {
    register_with(r, Tie::Id);
}

/// The view's light policy as the module evaluates it (Light and the light policy; #421): the
/// lights it shades, each with its weight, and the ones its budget left out, by ID. The kit's
/// `bit` part compares it with the reference's, so an implementation of scene3d@1 that ranks
/// lights another way fails, naming the fixture and this array.
#[derive(Clone)]
pub struct Lit {
    pub shaded: Vec<(String, f64)>,
    pub left_out: Vec<String>,
    still: Option<Arc<Still>>,
}

impl PartialEq for Lit {
    fn eq(&self, other: &Lit) -> bool {
        (&self.shaded, &self.left_out) == (&other.shaded, &other.left_out)
    }
}

impl std::fmt::Debug for Lit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Lit")
            .field("shaded", &self.shaded)
            .field("left_out", &self.left_out)
            .finish()
    }
}

impl Canonical for Lit {
    fn encode(&self, out: &mut Vec<u8>) {
        self.shaded.encode(out);
        self.left_out.encode(out);
    }
}

/// A document with a light.
fn has_light(doc: &Value, _: &str, _: &Value) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(|items| {
            items.values().any(|i| {
                i.get("kind")
                    .and_then(Value::as_str)
                    .is_some_and(|k| k.starts_with("light.") && !k.starts_with("light.probe@"))
            })
        })
}

/// The document's scene at t under the session's look, and its light policy at its camera,
/// ties broken by `tie`.
fn lit(v: &mut View<'_>, tie: Tie) -> Result<(), OpError> {
    let t = v.t()?;
    let held = (v.document_key()?, v.look()?, v.planted());
    if let Some(last) = v.last("scene3d.lights") {
        let still = last.as_typed::<Lit>().and_then(|l| l.still.clone());
        if still.is_some_and(|s| s.holds(held, t)) {
            return v.write("scene3d.lights", last);
        }
    }
    let roles = v
        .look()?
        .iter()
        .filter_map(|(role, c)| {
            let c: Vec<u8> = c
                .as_array()?
                .iter()
                .filter_map(|x| x.as_u64().and_then(|x| u8::try_from(x).ok()))
                .collect();
            Some((role.clone(), <[u8; 3]>::try_from(c.as_slice()).ok()?))
        })
        .collect();
    let doc = v.document()?;
    let look = crate::look::Look3::from_roles(roles);
    type Kept = (
        deep_canvas::schedule::Key,
        Arc<deep_canvas_motion::program::Program>,
        std::cell::RefCell<crate::contributed::Memo>,
    );
    let refused = |r: crate::scene::Refused| OpError::new(r.code, r.path);
    let (program, memo) = match v.retained::<Option<Kept>>() {
        Some((key, program, memo)) if key == held.0 => (program, memo),
        _ => (
            crate::scene::program_any(doc, None).map_err(refused)?,
            Default::default(),
        ),
    };
    let fills = crate::contributed::Fills {
        outlines: v.outlines(),
        module: v.fills(),
        planted: v.planted(),
        memo: Some(&memo),
        clock_ms: None,
        logic: None,
        bake: None,
    };
    let labels = &mut crate::scene::Labels::unplaced();
    let beside = crate::scene::Beside::default();
    let scene =
        crate::scene::evaluate_compiled(doc, &beside, &program, t, &look, labels, None, fills)
            .map_err(refused)?;
    memo.borrow_mut().take_mapped();
    v.retain(Some((held.0, program.clone(), memo)));
    let policy = light::policy_by(&scene.lights, &scene.camera, tie);
    let still = Still::of(doc, held, program, t, &scene.lights).map(Arc::new);
    v.write(
        "scene3d.lights",
        Val::typed(Lit {
            shaded: policy
                .shaded
                .iter()
                .map(|&(i, w)| (scene.lights[i].id.clone(), w))
                .collect(),
            left_out: policy.left_out,
            still,
        }),
    )
}

fn lit_by_id(v: &mut View<'_>) -> Result<(), OpError> {
    lit(v, Tie::Id)
}

fn lit_by_order(v: &mut View<'_>) -> Result<(), OpError> {
    lit(v, Tie::Order)
}

const MARKS: &[(&str, [f64; 6], f64)] = &[
    ("mark.box", [-0.5, -0.5, -0.5, 0.5, 0.5, 0.5], 24.0),
    ("mark.cylinder", [-0.5, -0.5, -0.5, 0.5, 0.5, 0.5], 256.0),
    ("mark.line", [0.0, 0.0, 0.0, 1.0, 0.0, 0.0], 4.0),
    ("mark.point", [-0.5, -0.5, 0.0, 0.5, 0.5, 0.0], 4.0),
    ("mark.sphere", [-0.5, -0.5, -0.5, 0.5, 0.5, 0.5], 256.0),
    ("mark.text", [0.0, -0.5, 0.0, 1.0, 0.5, 0.0], 4.0),
];

const MODIFIERS: &[(&str, &str, u64)] = &[
    ("mod.array@1", "generate", 16),
    ("mod.mirror@1", "generate", 16),
    ("mod.subdivide@1", "generate", 26),
];

fn fill_marks_and_modifiers(r: &mut Registrar) {
    for (family, b, vertices) in MARKS {
        r.entry(
            "mark@1",
            &format!("{family}@1"),
            json!({"draws": "mesh", "fixture": {"bounds": b, "drawn": b}}),
            "R2",
        );
        r.mark_vertices.push((family.to_string(), *vertices));
    }
    for (name, class, after) in MODIFIERS {
        r.entry(
            "modifier@1",
            name,
            json!({"class": class, "fixture": {"vertices_in": 8, "vertices_out": after}}),
            "R2",
        );
    }
}

/// scene3d's registration with its light policy breaking ties by `tie`: by ID in the shipped
/// module, by registration order in #421's planted implementation of scene3d@1.
pub fn register_with(r: &mut Registrar, tie: Tie) {
    fill_marks_and_modifiers(r);
    // #2777: the lists of words a document sets outside the kinds' params that this module reads,
    // each with the words its reader takes.
    let gpu: Vec<&str> = crate::stack::KINDS
        .iter()
        .filter(|k| k.2)
        .map(|k| k.0)
        .collect();
    r.further_views = Some(crate::views::counted);
    r.budget_caps(&[
        "puffs",
        "lod_px",
        "distributions",
        "receiver_sets",
        "caster_sets",
        "probes/reflection",
        "probes/irradiance",
    ]);
    r.word_list(
        "emitter.distance.model",
        "emitter",
        "distance",
        &crate::emitters::DISTANCE_MODELS,
    )
    .word_list("light.kind", "light", "kind", &crate::light::KINDS)
    .word_list("modifier.gpu", "modifier", "kind", &gpu);
    r.rule("light.sun", crate::unaimed::unaimed);
    r.rule("light.spot", crate::unaimed::unaimed);
    r.rule("light.area", crate::emission::rule);
    r.rule("camera", crate::leaves_out::refusals);
    r.rule("camera", crate::mapped_lens::refusals);
    r.document_rule(crate::held::refusals);
    r.entry(
        "logic.service@1",
        crate::shade::NAME,
        crate::shade::entry(),
        "R6",
    );
    r.entry_described("whether a point sees a light and where a caster's shadow falls, which a logic item reads after its step, from the casters' drawn triangles at that step's poses");
    r.entry(
        "export.target@1",
        "exr",
        json!({"writer": "scene3d", "fidelity": ["export.fidelity"], "reader": EXR_READER, "hidden": "left_out"}),
        "R6",
    );
    crate::profiles::register(r);
    r.entry(
        "export.target@1",
        "gltf",
        json!({"writer": "scene3d", "fidelity": ["asset.validate", "asset.roundtrip"], "reader": crate::gltf::IMPORTER, "hidden": "left_out"}),
        "R6",
    );
    for solid in ["box", "cylinder", "sphere"] {
        r.kind(
            kind(solid, common(vec![json_param("size", crate::spec::SIZE)])),
            &[],
            "",
        );
        crate::descriptions::describe(r, &format!("mark.{solid}@1"));
    }
    r.kind(
        kind(
            "line",
            common(vec![
                json_param("points", crate::spec::POINTS),
                str_param("mode", "strip"),
                json_param("width", "px | [px]"),
                json_param("dash", "[px] ≤ 2"),
                json_param("ends", crate::spec::ENDS),
                json_param("cap", "butt | round | square"),
                json_param("join", "miter | round | bevel"),
                // A line of a mesh's edges in place of points (Marks in 3D: mesh edges; #420).
                json_param("edges", crate::spec::EDGES),
                // Marks in 3D: trail (#450), which a piece's check takes too (#265).
                json_param("trail", crate::spec::TRAIL),
                // The style a mesh-edge line's spans behind opaque geometry draw in (#1782).
                json_param("hidden", crate::spec::HIDDEN),
                // Marks in 3D: whether the sky's fog applies to it (#537's live lines set false).
                fog(true),
            ]),
        ),
        &[],
        "",
    )
    // #1801: a line's points may be items it runs between.
    .refs(&[Decl::new("params/points", Holds::Item, names::TARGET)]);
    crate::descriptions::describe(r, "mark.line@1");
    r.kind(
        kind(
            "point",
            common(vec![
                json_param("size", "px"),
                str_param("shape", "dot"),
                // A set from a depth video's frame at t (Marks in 3D: from video; #503).
                json_param(
                    "from",
                    "video {asset, frames, depth: luma | r, near, far, fov: [deg, deg], step}",
                ),
                json_param("vertices", "{of: ID (or ID#part)}"),
                fog(true),
            ]),
        ),
        &[],
        "",
    )
    .refs(&[Decl::new("params/vertices/of", Holds::Item, names::TARGET)]);
    crate::descriptions::describe(r, "mark.point@1");
    r.kind(
        kind(
            "text",
            common(vec![
                str_param("text", ""),
                str_param("font", "body"),
                json_param("size", "px | m"),
                str_param("facing", "camera"),
                fog(false),
            ]),
        ),
        &[],
        "",
    );
    crate::descriptions::describe(r, "mark.text@1");
    // A picture on one quad (Marks in 3D; #1992), by hash as Image `image@1` names one.
    r.kind(
        kind(
            "image",
            common(vec![
                json_param("asset", "sha256"),
                str_param("alt", ""),
                json_param("size", "[w, h]"),
                str_param("facing", "camera"),
                fog(true),
            ]),
        ),
        &[],
        "",
    )
    // #1801: the picture it draws, an asset by its hash.
    .refs(&[Decl::new("params/asset", Holds::Asset, names::ASSET)]);
    crate::descriptions::describe(r, "mark.image@1");
    // The key light (Light and the light policy): it shines along its local −Z, shades the solids
    // and, with `shadow`, casts the shadow map.
    r.kind(
        Entry {
            family: "light",
            name: "sun",
            // Minor 1 (#421): a color temperature and a flicker channel. Minor 2 (#422): its
            // shadow's cascades (Light policy: cascades).
            versions: vec![Version {
                major: 1,
                minor: 3,
                params: vec![
                    param("illuminance", ParamType::Json("lux"), json!(10_000)),
                    param("shadow", ParamType::Json("bool"), json!(false)),
                    param("angle", ParamType::Json("deg"), json!(0.53)),
                    json_param("color", crate::spec::COLOR),
                    param("priority", ParamType::Json("integer"), json!(0)),
                    Param {
                        minor: 1,
                        ..json_param("temperature", "K")
                    },
                    Param {
                        minor: 1,
                        ..json_param("flicker", "f32 | channel")
                    },
                    Param {
                        minor: 2,
                        ..param("cascades", ParamType::Json("1 to 4"), json!(3))
                    },
                    Param {
                        minor: 2,
                        ..param("split", ParamType::Json("f32"), json!(0.5))
                    },
                    Param {
                        minor: 2,
                        ..param("shadow_far", ParamType::Json("m | auto"), json!("auto"))
                    },
                    Param {
                        minor: 2,
                        ..param("fade", ParamType::Json("bool"), json!(true))
                    },
                    Param {
                        minor: 3,
                        ..param(
                            "receivers",
                            ParamType::Json(crate::spec::COLLECTIONS),
                            json!("all"),
                        )
                    },
                    Param {
                        minor: 3,
                        ..param(
                            "casters",
                            ParamType::Json(crate::spec::COLLECTIONS),
                            json!("all"),
                        )
                    },
                ],
            }],
            migrations: Vec::new(),
        },
        &[],
        "",
    );
    crate::descriptions::describe(r, "light.sun@1");
    // The trusted builders and the curve, named bare as the design names them, with their
    // build, mark and shade operators (Builder; Curve `curve@1`; #420).
    for spec in crate::spec::scene3d() {
        if crate::builders::KINDS.contains(&spec.kind) || spec.kind == "curve@1" {
            let name = &spec.kind[..spec.kind.len() - "@1".len()];
            r.kind(crate::spec::entry(&spec, "", name), &[], "")
                .refs(BUILDER_REFS)
                .vertices(name, built_vertices);
            crate::descriptions::describe(r, spec.kind);
            // A recipe repeats over a builder's elements (Recipe: repeat over elements; #2015).
            if spec.kind != "curve@1" {
                r.elements(name, crate::measures::elements);
            }
        }
        if spec.kind == "mesh.asset@1" {
            r.kind(crate::spec::entry(&spec, "mesh", "asset"), &[], "")
                .refs(&[Decl::new("params/sha256", Holds::Asset, names::ASSET)]);
            crate::descriptions::describe(r, spec.kind);
        }
        if spec.kind == "mesh.sequence@1" {
            r.kind(crate::spec::entry(&spec, "mesh", "sequence"), &[], "")
                .refs(&[Decl::new("params/asset", Holds::Asset, names::ASSET)]);
            crate::descriptions::describe(r, spec.kind);
        }
        // The local and area lights and the material (#421).
        for (kind, family, name) in [
            ("light.point@1", "light", "point"),
            ("light.spot@1", "light", "spot"),
            ("light.area@1", "light", "area"),
            ("light.probe@1", "light", "probe"),
            ("material@1", "", "material"),
            (light::slabs::KIND, "material", "slabs"),
            ("sky@1", "", "sky"),
            ("puff@1", "", "puff"),
        ] {
            if spec.kind == kind {
                r.kind(crate::spec::entry(&spec, family, name), &[], "");
                crate::descriptions::describe(r, kind);
                if kind == "material@1" {
                    r.refs(MATERIAL_REFS);
                }
                if ["point", "spot", "area"].contains(&name) {
                    r.refs(FUNCTION_REFS);
                }
                if name == "area" {
                    r.refs(EMISSION_REFS);
                }
            }
        }
    }
    // #424: the cutaway and the instancer, read by the scene as data.
    for (kind, name) in [
        ("cutaway@1", "cutaway"),
        ("instance@1", "instance"),
        ("effect@1", "effect"),
        (crate::inset::KIND, "inset"),
        (crate::volume::KIND, "volume"),
    ] {
        if let Some(spec) = crate::spec::of(kind) {
            r.kind(crate::spec::entry(&spec, "", name), &[], "");
            crate::descriptions::describe(r, kind);
            if kind == "instance@1" {
                r.refs(&[
                    Decl::new("params/of", Holds::Item, names::INSTANCER),
                    Decl::new("params/from/distribute/on", Holds::Item, names::INSTANCER),
                    Decl::new(
                        "params/from/distribute/avoid",
                        Holds::Item,
                        names::INSTANCER,
                    ),
                ]);
            }
            if kind == crate::inset::KIND {
                r.refs(&[
                    Decl::new("params/face", Holds::Item, names::TARGET),
                    Decl::new("params/view/through", Holds::Item, names::TARGET),
                ]);
            }
        }
    }
    if let Some(spec) = crate::spec::of(crate::bars::KIND) {
        r.kind(crate::spec::entry(&spec, "mark", "bar"), &[], "");
        crate::descriptions::describe(r, crate::bars::KIND);
        r.refs(&[Decl::new("params/anchor", Holds::Item, names::INSTANCER)]);
    }
    if let Some(spec) = crate::spec::of(crate::logic_mesh::KIND) {
        r.kind(crate::spec::entry(&spec, "mesh", "logic"), &[], "");
        crate::descriptions::describe(r, crate::logic_mesh::KIND);
    }
    crate::flow3d::register(r);
    // #419's stand-in for the physics module's baked world, which the scene draws body by body
    // (#405: a document's checks reach it as a kind this module knows).
    r.kind(
        crate::spec::entry(&crate::fixtures::world_spec(), "fixture", "world"),
        &[],
        "",
    )
    .described("a stand-in for the physics module's baked world: balls under gravity on a floor, drawn body by body");
    crate::build::register_scene3d(r);
    // #2013: rest_on onto true shapes, solved at check (Constraint: rest_on).
    crate::rest::register(r);
    // #2013: an instancer's scatter, laid out at check (Attribute and field: distribute).
    crate::distribute::register(r);
    // A solid's modifier stack, every prefix kept by its content key (Modifier; #411).
    r.array("scene3d.stack", "stack", "item", "geometry", "items");
    r.operator("stack", "items", &["self"], &["scene3d.stack"])
        .applies(crate::modifiers::has_modifiers)
        .run(crate::modifiers::stack);
    r.array("scene3d.lights", "lights", "document", "shading", "items");
    r.operator(
        "lights",
        "items",
        &["refs", "t", "look"],
        &["scene3d.lights"],
    )
    .document()
    .applies(has_light)
    .run(match tie {
        Tie::Id => lit_by_id,
        Tie::Order => lit_by_order,
    });
    pass(r, CULL_PASS, "compute");
    pass(r, PYRAMID_PASS, "compute");
    pass(r, FILL_PASS, "compute");
    pass(r, AO_PASS, "geometry");
    pass(r, GEOMETRY_PASS, "geometry");
    // #200: the shadow and object-ID passes compile from the core's base steps, which the seal
    // resolves in gpu.step@1, so a build without effects still has every step they need.
    pass(r, SHADOW_PASS, "shadows").pass_steps(SHADOW_STEPS);
    // #422: the key sun's cascades, drawn by the shadow pass's own steps, one layer each.
    pass(r, CASCADE_PASS, "shadows").pass_steps(SHADOW_STEPS);
    pass(r, LOCAL_SHADOW_PASS, "shadows").pass_steps(SHADOW_STEPS);
    pass(r, COLORED_PASS, "shadows").pass_steps(SHADOW_STEPS);
    pass(r, OBJECT_ID_PASS, "geometry").pass_steps(OBJECT_ID_STEPS);
    pass(r, MIRROR_PASS, "geometry");
    pass(r, WATER_PASS, "geometry");
    pass(r, SHAFTS_PASS, "geometry");
    pass(r, FROXEL_PASS, "shadows");
    pass(r, VOLUME_PASS, "geometry");
    pass(r, DATA_VOLUME_PASS, "geometry");
    pass(r, LENS_RESAMPLE_PASS, "geometry");
    pass(r, DOF_PASS, "geometry");
    pass(r, HELD_PASS, "geometry");
    pass(r, INSET_VIEW_PASS, "shadows");
    pass(r, INSET_UNLIT_PASS, "upscale");
    pass(r, FLARE_PASS, "bloom");
    pass(r, LOCAL_TONE_PASS, "tone_mapping");
    pass(r, OUTPUT_PASS, "tone_mapping");
    // Headless, the kit proves what reaches the check: the figure's kinds and fields pass it
    // with no issue. Its pixels need the GPU, and the acceptance suite draws them there.
    r.fixture("figure", figure(), None).sidecar(json!({
        "codes": [],
        "covers": {
            "kinds": ["mark.box@1", "mark.cylinder@1", "mark.line@1", "mark.text@1"],
            "fields": [
                "mark.box@1/params/size", "mark.box@1/params/paint",
                "mark.line@1/params/points", "mark.line@1/params/width",
                "mark.text@1/params/text", "mark.text@1/params/size", "mark.text@1/params/size_space",
            ],
        },
    }));
    // Two more suns than the light policy shades, all of one score, registered against their
    // IDs' order: the policy keeps the first 32 by ID, so one that breaks the tie by registration
    // order keeps others (#421).
    r.fixture("lights", lights(), None).sidecar(json!({
        "codes": [],
        "covers": {"kinds": ["light.sun@1"], "fields": ["light.sun@1/params/illuminance"]},
    }));
    // A solid under a modifier stack, so the stack's operator has a node the kit evaluates (#411).
    r.fixture("stack", stack(), None).sidecar(json!({
        "codes": [],
        "covers": {"kinds": ["mark.box@1"], "fields": ["mark.box@1/params/size"]},
    }));
    // #2013: a scattered garden, so the scatter's and the rest's operators have nodes the kit
    // evaluates: shrubs pruned by their bounds around a table, and a vase resting on it.
    r.fixture("garden", garden(), None).sidecar(json!({
        "codes": [],
        "covers": {"kinds": ["instance@1"], "fields": ["instance@1/params/of", "instance@1/params/from"]},
    }));
    // #2363: the same rest with a moving support, and a time-dependent builder.
    let mut moving = garden();
    moving["channels"] = json!({"lift": {"target": "items/table/at/pos/1", "type": "f32",
        "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"},
                 "k1": {"t": "1s", "value": 0.2, "interp": "linear"}}}});
    moving["items"]["flower"]["modifiers"] = json!([
        {"kind": "mod.bob@1", "params": {"amount": 0.1, "hz": 1}}
    ]);
    r.fixture("moving-garden", moving, None)
        .sidecar(json!({"codes": []}));
    // #2363: motion's arrangement operators get their nodes here, since the solids an
    // arrangement places are this module's and the r1 set holds motion without them.
    r.fixture("arrangement", arrangement(), None)
        .sidecar(json!({"codes": []}));
    let mut ribbon = figure();
    ribbon["title"] = json!("Two parts and a ribbon");
    ribbon["items"]["pour"] =
        json!({"id": "pour", "kind": "group@1", "name": "Pour", "order": "a5", "params": {}});
    ribbon["items"]["ribbon"] = json!({"id": "ribbon", "kind": "mesh.ribbon@1", "name": "Ribbon", "order": "a6",
        "parent": "pour", "params": {"from": "block", "to": "drum", "value": 1, "scale": 0.05}});
    r.fixture("ribbon", ribbon, None)
        .sidecar(json!({"codes": ["unknown_kind"]}));
    // #2013: a ball told to rest on a shelf it doesn't stand over, which raises `no_support`.
    r.fixture("rest-no-support", unsupported(), None)
        .planted()
        .sidecar(json!({
            "codes": ["no_support"],
            "covers": {"kinds": ["mark.sphere@1"], "fields": ["mark.sphere@1/params/size"]},
        }));
    r.fixture("shared-mesh", shared_mesh(), None)
        .sidecar(json!({
            "codes": [],
            "covers": {
                "kinds": ["slab@1", "extrude@1", "curve@1"],
                "fields": ["slab@1/params/uv_scale", "slab@1/params/uv0", "extrude@1/params/along"],
            },
        }));
    r.fixture("inset", recessed_screen(), None).sidecar(json!({
        "codes": [],
        "covers": {
            "kinds": ["inset@1", "display@1"],
            "fields": [
                "inset@1/params/face", "inset@1/params/size", "inset@1/params/px_per_unit",
                "inset@1/params/recess", "inset@1/params/content",
            ],
        },
    }));
    light::slabs::register(r);
    // #486: the lobe outputs, occlusion and normal in gpu.output@1, core.bump@1 in gpu.function@1.
    crate::gpu::register(r);
    // #2776: every kind above draws in 3D, and says what each path does with it.
    r.in_3d(include_str!("paths.json"));
}

fn shared_mesh() -> Value {
    let slab = |pos: f64, order: &str| {
        json!({"kind": "slab@1", "name": "Slab", "order": order, "at": {"pos": [pos, 0, 0]},
        "params": {"size": [1, 1, 1], "uv_scale": 1, "uv0": "natural",
                   "paint": {"fill": {"role": "accent"}}},
        "modifiers": [
            {"kind": "mod.subdivide@1", "params": {"levels": 1, "uv": "keep_corners"}},
            {"kind": "mod.normals@1", "params": {"weight": "area"}}
        ]})
    };
    let mut left = slab(-1.5, "a1");
    left["id"] = json!("left");
    let mut right = slab(1.5, "a2");
    right["id"] = json!("right");
    json!({
        "format": 1, "profile": "figure", "title": "Two equal slabs and a swept rail",
        "description": "Two slabs built from equal params, and a rail swept along a curve.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "isometric", "target": [0, 0.5, 0], "view_width": 8}},
            "left": left,
            "right": right,
            "path": {"id": "path", "kind": "curve@1", "name": "Path", "order": "a3",
                     "params": {"points": [[-1, 0, 1.5], [0, 0, 2], [1, 0, 1.5]], "mode": "linear"}},
            "rail": {"id": "rail", "kind": "extrude@1", "name": "Rail", "order": "a4",
                     "params": {"outline": [[-0.05, -0.05], [0.05, -0.05], [0.05, 0.05], [-0.05, 0.05]],
                                "along": {"curve": "path", "rings": 8},
                                "paint": {"fill": {"role": "muted"}}}}
        },
    })
}

pub fn recessed_screen() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "A recessed screen",
        "description": "A display with a screen set back into its face.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "position": [0.4, 0.3, 1.4], "target": [0, 0, 0], "fov": 40}},
            "monitor": {"id": "monitor", "kind": "display@1", "name": "Monitor", "order": "a1",
                        "params": {"size": [0.8, 0.5], "bezel": 0.02, "paint": {"fill": {"role": "ink"}}}},
            "screen": {"id": "screen", "kind": "inset@1", "name": "Screen", "order": "a2",
                       "params": {"face": "monitor#screen", "size": [0.5, 0.3], "px_per_unit": {"proxy": "auto"},
                                  "recess": {"depth": 0.03, "bezel": 0.03},
                                  "content": {"ground": {"kind": "rect@1", "order": "a0",
                                      "params": {"box": [0, 0, 200, 120], "paint": {"fill": {"role": "accent"}}}}}}},
        },
    })
}

/// A 10 × 10 m plate with bushes and flowers scattered over it at least 0.5 m apart, none in
/// the table or passing into another, and a vase written above the table that rests on its top.
pub fn garden() -> Value {
    let part = |id: &str,
                name: &str,
                order: &str,
                kind: &str,
                params: Value,
                pos: [f64; 3],
                role: &str| {
        let mut params = params;
        params["paint"] = json!({"fill": {"role": role}});
        json!({"id": id, "kind": kind, "name": name, "order": order, "params": params, "at": {"pos": pos}})
    };
    let mut bush = part(
        "bush",
        "Bush",
        "a4",
        "slab@1",
        json!({"size": [0.9, 0.7, 0.9]}),
        [0.0; 3],
        "accent",
    );
    let mut flower = part(
        "flower",
        "Flower",
        "a5",
        "slab@1",
        json!({"size": [0.2, 0.3, 0.2]}),
        [0.0; 3],
        "ink",
    );
    bush["visible"] = json!(false);
    flower["visible"] = json!(false);
    json!({
        "format": 1, "profile": "figure", "title": "A scattered garden",
        "description": "Bushes and flowers scattered over a plate around a table, and a vase resting on the table.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "constraints": {"rest": {"owner": "vase", "kind": "rest_on", "on": "table"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "isometric", "target": [0, 0.5, 0], "view_width": 14}},
            "ground": part("ground", "Ground", "a1", "plate@1", json!({"grid": [1, 1], "size": [10, 10]}), [0.0; 3], "muted"),
            "table": part("table", "Table", "a2", "slab@1", json!({"size": [1.2, 0.75, 0.8]}), [0.0; 3], "ground"),
            "vase": part("vase", "Vase", "a3", "lathe@1", json!({"outline": [[0.0, 0.0], [0.08, 0.0], [0.12, 0.15], [0.05, 0.3]]}), [0.2, 2.0, 0.1], "accent"),
            "bush": bush,
            "flower": flower,
            "shrubs": {"id": "shrubs", "kind": "instance@1", "name": "Shrubs", "order": "a6",
                       "params": {"of": ["bush", "flower"], "from": {"distribute": {
                           "on": "ground", "mode": "poisson", "min_distance": 0.5, "margin": 0.5,
                           "prune": "larger_first", "avoid": ["table"], "seed": 2013}}}}
        }
    })
}

/// A small box an `arrange@1` places near a larger one, without passing into it.
fn arrangement() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "Two arranged boxes",
        "description": "A small box placed near a larger one without passing into it.",
        "size": [320, 200], "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "items": {
            "fixed": {"id": "fixed", "kind": "mark.box@1", "name": "Fixed", "order": "a0",
                "params": {"size": [1, 1, 1]}},
            "near": {"id": "near", "kind": "mark.box@1", "name": "Near", "order": "a1",
                "params": {"size": [0.4, 0.4, 0.4]}, "at": {"pos": [3, 0, 0]}},
            "set": {"id": "set", "kind": "arrange@1", "name": "Arrangement", "order": "a2",
                "params": {"items": ["near"], "relations": [{"a": "near", "rel": "near", "b": "fixed", "d": 0.5}]}}
        }
    })
}

/// A ball 3 m to the side of the shelf its `rest_on` names: nothing of the shelf lies under it.
fn unsupported() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "A ball beside a shelf",
        "description": "A ball told to rest on a shelf it doesn't stand over, so its rest finds no support.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "constraints": {"rest": {"owner": "ball", "kind": "rest_on", "on": "shelf"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "isometric", "target": [0, 0.5, 0], "view_width": 8}},
            "shelf": {"id": "shelf", "kind": "mark.box@1", "name": "Shelf", "order": "a1",
                      "params": {"size": [1, 0.1, 1], "paint": {"fill": {"role": "muted"}}}},
            "ball": {"id": "ball", "kind": "mark.sphere@1", "name": "Ball", "order": "a2",
                     "params": {"size": [0.2, 0.2, 0.2], "paint": {"fill": {"role": "accent"}}},
                     "at": {"pos": [3, 1, 0]}}
        }
    })
}

/// 34 suns of 10,000 lx each, `s00` to `s33`, ordered last ID first.
fn lights() -> Value {
    let mut items = serde_json::Map::new();
    items.insert(
        "cam".into(),
        json!({"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
               "params": {"projection": "isometric", "target": [0, 0, 0], "view_width": 6}}),
    );
    for n in 0..light::SHADED + 2 {
        let id = format!("s{n:02}");
        items.insert(
            id.clone(),
            json!({"id": id, "kind": "light.sun@1", "name": format!("Sun {n}"),
                   "order": format!("b{:02}", light::SHADED + 1 - n),
                   "params": {"illuminance": 10_000}}),
        );
    }
    json!({
        "format": 1, "profile": "figure", "title": "Tied suns",
        "description": "Thirty-four suns of one illuminance under an isometric camera, ordered against their IDs.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": items
    })
}

/// A box under a subdivide, an array of three and a mirror: 26 × 3 × 2 vertices after the stack.
fn stack() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "A stacked hull",
        "description": "A box subdivided once, arrayed three times along x and mirrored across x.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "isometric", "target": [0, 0, 0], "view_width": 12}},
            "hull": {"id": "hull", "kind": "mark.box@1", "name": "Hull", "order": "a1",
                     "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}},
                     "modifiers": [
                         {"kind": "mod.subdivide@1", "params": {"levels": 1}},
                         {"kind": "mod.array@1", "params": {"count": 3, "offset": [1.5, 0, 0]}},
                         {"kind": "mod.mirror@1", "params": {"axes": ["x"]}}
                     ]}
        }
    })
}

/// The module's fixture: a small isometric figure, a box and a cylinder joined by a wire, with a
/// label that faces the camera.
fn figure() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "Two parts and a wire",
        "description": "A box and a cylinder under an isometric camera, a wire between them and a label over the box.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "isometric", "target": [0, 0.5, 0], "view_width": 6}},
            "block": {"id": "block", "kind": "mark.box@1", "name": "Block", "order": "a1",
                      "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}},
                      "at": {"pos": [-1, 0.5, 0]}},
            "drum": {"id": "drum", "kind": "mark.cylinder@1", "name": "Drum", "order": "a2",
                     "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "muted"}}},
                     "at": {"pos": [1, 0.5, 0]}},
            "wire": {"id": "wire", "kind": "mark.line@1", "name": "Wire", "order": "a3",
                     "params": {"points": ["block", "drum"], "width": [2, 4], "paint": {"fill": {"role": "ink"}}}},
            "tag": {"id": "tag", "kind": "mark.text@1", "name": "Tag", "order": "a4",
                    "params": {"text": "Block", "size": 0.3, "size_space": "world", "paint": {"fill": {"role": "ink"}}},
                    "at": {"pos": [-1, 1.4, 0]}}
        }
    })
}
