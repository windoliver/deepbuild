//! The schemas of scene3d's and the building module's kinds (Item and kind: `schema`; issue
//! #420): every param with its type, unit, default, range, whether a channel may drive it, its
//! cost class and its dirty class, the paths a node of each class keys on, and for each kind a
//! fixture and two valid values per path, so a sweep can hold every path's incremental frame to
//! a clean rebuild.

use deep_canvas::kinds::{Entry, Param};
use serde_json::{json, Map, Value};

/// One param: its schema and the two values a sweep sets it to.
pub struct P {
    pub name: &'static str,
    /// What its value is, as the `kinds` call names it.
    pub ty: &'static str,
    pub unit: &'static str,
    pub default: Value,
    pub min: Option<f64>,
    pub max: Option<f64>,
    /// Its dirty class (Dirty classes): `geometry` rebuilds, the rest reshade.
    pub class: &'static str,
    pub sweep: (Value, Value),
    /// The forms its reader takes in the form language (`deep_canvas::form`, #1973), where `ty`
    /// alone doesn't say them; `None` declares `ty`.
    pub form: Option<&'static str>,
}

impl P {
    /// The param with the forms its reader takes, where they are more than `ty` says (#1973).
    pub(crate) fn takes(mut self, form: &'static str) -> P {
        self.form = Some(form);
        self
    }

    /// The forms its reader takes, in the form language.
    pub fn declared(&self) -> &'static str {
        self.form.unwrap_or(self.ty)
    }
}

/// A kind's schema, with the reads a building kind declares and the fixture its sweep runs on.
pub struct Spec {
    pub kind: &'static str,
    pub module: &'static str,
    pub params: Vec<P>,
    pub reads: Option<&'static [&'static str]>,
    /// The fixture's other items, beside its camera, and the item itself.
    pub fixture: Value,
}

pub(crate) fn p(
    name: &'static str,
    ty: &'static str,
    unit: &'static str,
    default: Value,
    class: &'static str,
    from: Value,
    to: Value,
) -> P {
    P {
        name,
        ty,
        unit,
        default,
        min: None,
        max: None,
        class,
        sweep: (from, to),
        form: None,
    }
}

pub(crate) fn from_default(
    name: &'static str,
    ty: &'static str,
    unit: &'static str,
    class: &'static str,
    from: impl Into<Value>,
    to: impl Into<Value>,
) -> P {
    let from = from.into();
    p(name, ty, unit, from.clone(), class, from, to.into())
}

pub(crate) fn without_default(
    name: &'static str,
    ty: &'static str,
    unit: &'static str,
    class: &'static str,
    from: impl Into<Value>,
    to: impl Into<Value>,
) -> P {
    p(name, ty, unit, Value::Null, class, from.into(), to.into())
}

pub(crate) fn ranged(mut p: P, min: f64, max: f64) -> P {
    p.min = Some(min);
    p.max = Some(max);
    p
}

pub(crate) const G: &str = "geometry";
pub(crate) const S: &str = "shading";

// #1973: forms more than one field takes, module.rs's marks and sun among them, so they agree.
/// `paint`, as `scene::paint` and `stroke` read it, and a drawing look its named fill.
pub(crate) const PAINT: &str =
    "{fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}";
/// A mark's status binding (Status binding), whose target is the mark itself.
pub(crate) const STATUS: &str = "{source: text, as_of?, legend?}";
/// Level of detail's `open`.
pub(crate) const OPEN: &str = "{at_px: px, doc: doc ID}";
/// A solid mark's size (`scene::size3`): one number for all three sides, or each.
pub(crate) const SIZE: &str = "m | [x, y, z]";
/// A color `light::color3` reads: its alpha, when given, is left out.
pub(crate) const COLOR: &str = "linear RGB | [r, g, b, a]";
pub(crate) const COLLECTIONS: &str = "collection | [collection] | all";
/// A color `sky::color` reads: linear RGB, or an sRGB `#rrggbb` or a look role by name.
const SKY_COLOR: &str = "linear RGB | [r, g, b, a] | role (or #rrggbb)";
/// A line's points (`scene::point_of`), or a logic array's elements (`points::of`).
pub(crate) const POINTS: &str =
    "[[x, y, z] | ID] | {array: <logic>.<name>, rows: [from, to] | all}";
/// A line of a mesh's edges (`geom::EdgeKind::read`).
pub(crate) const EDGES: &str =
    "{of: ID (or ID#part), kind: all | quads | cage | crease {angle: deg}, border: bool, material: bool}";
/// A mesh-edge line's hidden style (`scene::edge_line`; #1782).
pub(crate) const HIDDEN: &str = "{dash: [px] ≤ 2, paint}";
/// A line's ends, as Path `path@1` takes them; scene3d doesn't draw them yet.
pub(crate) const ENDS: &str = "{start | end: none | arrow | open | stealth | dot | ring | square | diamond | bar, size: f32, width: f32}";
/// A line's trail (`deep_canvas_motion::trail::read`).
pub(crate) const TRAIL: &str = "{of: ID, span: s, segments: 1 to 64, width: px, taper: f32, fade: f32, space: world | local, window: span | since {on, until, keep: 1 to 8} | whole {from}, rate: Hz, max_points: u32}";

fn paint() -> P {
    without_default(
        "paint",
        "paint",
        "",
        S,
        json!({"fill": {"role": "accent"}}),
        json!({"fill": {"role": "muted"}}),
    )
    .takes(PAINT)
}

/// A light's color as a blackbody temperature, in place of `color` (#421).
fn temperature() -> P {
    ranged(
        without_default("temperature", "K", "K", S, 6500, 2700),
        1000.0,
        40000.0,
    )
}

/// What scales a light's power at t (#421): a gain, or the channel whose value is one.
fn lit_set(name: &'static str) -> P {
    from_default(name, COLLECTIONS, "", S, "all", "solids")
}

fn flicker() -> P {
    from_default("flicker", "f32 | channel", "", S, 1, 0.5)
}

/// A mark in 3D's `fog` (Marks in 3D; #1992): whether the sky's fog applies to it.
pub(crate) fn fog(default: bool) -> P {
    from_default("fog", "bool", "", S, json!(default), json!(!default))
}

fn shade() -> P {
    from_default(
        "shade",
        "smooth | flat | by_angle {angle}",
        "",
        G,
        "smooth",
        "flat",
    )
    .takes("smooth | flat | by_angle {angle: deg}")
}

/// Every mark in 3D's common fields (Marks in 3D: common fields).
pub(crate) fn common(mut params: Vec<P>) -> Vec<P> {
    params.push(from_default(
        "size_space",
        "screen | world",
        "",
        G,
        "screen",
        "world",
    ));
    params.push(paint());
    params.push(
        without_default(
            "status",
            "status binding",
            "",
            S,
            json!({"binding": "build"}),
            json!({"binding": "ship"}),
        )
        .takes(STATUS),
    );
    params.push(
        without_default(
            "open",
            "level of detail",
            "",
            S,
            json!({"at_px": 600, "doc": "01JB420D0000000000000000090"}),
            json!({"at_px": 400, "doc": "01JB420D0000000000000000090"}),
        )
        .takes(OPEN),
    );
    params
}

pub(crate) fn item(kind: &str, params: Value) -> Value {
    json!({"kind": kind, "params": params})
}

fn post() -> Value {
    item(
        "mark.box@1",
        json!({"size": [1, 1, 1], "paint": {"fill": {"role": "muted"}}}),
    )
}

/// One of scene3d's kinds: the marks in 3D, the key light, the builders and the curve; each
/// built alone, so a key or a node reads one kind's schema without making the rest.
fn of_scene3d(kind: &str) -> Option<Spec> {
    match kind {
        "mesh.asset@1" => return Some(mesh_asset()),
        "mesh.sequence@1" => return Some(mesh_sequence()),
        crate::logic_mesh::KIND => return Some(crate::logic_mesh::spec()),
        _ => {}
    }
    let mut spec = base_scene3d(kind)?;
    spec.params.extend(extras(kind));
    if crate::builders::KINDS.contains(&kind) {
        // Builder: uv, on every builder.
        spec.params.push(
            from_default("uv0", "natural | box {size} | planar {axis} | cylinder {axis} | sphere", "", G, "natural", "box")
            .takes("natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere"),
        );
        spec.params.push(ranged(
            from_default("uv_scale", "m", "m", G, 1, 0.5),
            0.0,
            1000.0,
        ));
        spec.params.push(
            without_default(
                "scatter",
                "{count, part?}",
                "",
                G,
                json!({"count": 8}),
                json!({"count": 16}),
            )
            .takes("{count: 1 to 10000, part?: named part}"),
        );
    }
    Some(spec)
}

mod extras;
use extras::extras;
mod mesh_asset;
use mesh_asset::mesh_asset;

/// `mesh.sequence@1 {frames: [sha256 (glTF)], frame_rate, start, interpolate}`: frame
/// ⌊(t − start) × frame_rate⌋ of its per-frame meshes from the asset store (#419's form; #1729
/// registers it, so a check keeps it).
fn mesh_sequence() -> Spec {
    let (a, b) = ("a".repeat(64), "b".repeat(64));
    Spec {
        kind: "mesh.sequence@1",
        module: "scene3d",
        params: vec![
            without_default("frames", "[sha256]", "", G, json!([a]), json!([b])),
            without_default("asset", "sha256", "", G, json!(a), json!(b)),
            from_default("frame_rate", "f32", "", G, 24, 30),
            from_default("start", "s | text", "", G, 0, 1),
            from_default("interpolate", "none | linear", "", G, "none", "linear"),
            shade(),
            paint(),
        ],
        reads: None,
        fixture: json!({"it": item("mesh.sequence@1", json!({"frames": [a], "paint": {"fill": {"role": "accent"}}}))}),
    }
}

/// One of scene3d's kinds as its schema first lists it.
fn base_scene3d(kind: &str) -> Option<Spec> {
    let solid = |kind: &'static str| Spec {
        kind,
        module: "scene3d",
        params: common(vec![from_default(
            "size",
            "vec3",
            "m",
            G,
            json!([1, 1, 1]),
            json!([1, 2, 1]),
        )
        .takes(SIZE)]),
        reads: None,
        fixture: json!({"it": item(kind, json!({"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}))}),
    };
    let line = || Spec {
        kind: "mark.line@1",
        module: "scene3d",
        params: crate::points::params(common(vec![
            without_default(
                "points",
                "points | item IDs",
                "m",
                G,
                json!([[0, 0, 0], [1, 1, 0]]),
                json!([[0, 0, 0], [1, 2, 0]]),
            )
            .takes(POINTS),
            without_default("edges", "{of, kind}", "", G, json!(null), json!(null)).takes(EDGES),
            from_default(
                "mode",
                "strip | segments | loop",
                "",
                G,
                "strip",
                "segments",
            ),
            p("width", "px | [px]", "px", json!(1), S, json!(2), json!(3)),
            without_default("dash", "[px]", "px", S, json!([4, 2]), json!([6, 2]))
                .takes("[px] ≤ 2"),
            // #1782: the style a mesh-edge line's spans behind opaque geometry draw in.
            without_default(
                "hidden",
                "{dash, paint}",
                "",
                S,
                json!({"dash": [4, 2]}),
                json!({"dash": [6, 2]}),
            )
            .takes(HIDDEN),
            without_default(
                "ends",
                "{start, end}",
                "",
                S,
                json!({"end": "arrow"}),
                json!({"start": "arrow"}),
            )
            .takes(ENDS),
            from_default("cap", "butt | round | square", "", S, "butt", "round"),
            from_default("join", "miter | round | bevel", "", S, "miter", "round"),
            // #450: the path of the item it names, in place of points.
            without_default(
                "trail",
                "{of, span, segments, width, taper, fade, space, window, rate, max_points}",
                "",
                G,
                json!({"of": "cube", "span": 1}),
                json!({"of": "cube", "span": 2}),
            )
            .takes(TRAIL),
        ])),
        reads: None,
        fixture: json!({"it": item("mark.line@1", json!({"points": [[0, 0, 0], [1, 1, 0]], "width": 2, "paint": {"fill": {"role": "ink"}}}))}),
    };
    let edged = || {
        let mut line = line();
        // A line drawing its mesh's edges reads the solid it names.
        line.params[1].sweep = (
            json!({"of": "cube", "kind": "quads"}),
            json!({"of": "cube", "kind": "all"}),
        );
        line.fixture = json!({
            "cube": item("slab@1", json!({"size": [1, 1, 1], "paint": {"fill": {"role": "muted"}}})),
            "it": item("mark.line@1", json!({"points": [[0, 0, 0], [1, 1, 0]], "width": 2, "paint": {"fill": {"role": "ink"}}})),
        });
        line
    };
    let text = || Spec {
        kind: "mark.text@1",
        module: "scene3d",
        params: common(vec![
            p(
                "text",
                "text",
                "",
                json!(""),
                "text",
                json!("Block"),
                json!("Drum"),
            ),
            from_default("font", "role", "", "text", "body", "title"),
            without_default("size", "px | m", "px", G, 13, 15),
            from_default(
                "facing",
                "camera | upright | fixed",
                "",
                G,
                "camera",
                "upright",
            ),
            fog(false),
        ]),
        reads: None,
        fixture: json!({"it": item("mark.text@1", json!({"text": "Block", "size": 13, "paint": {"fill": {"role": "ink"}}}))}),
    };
    // A picture on one quad (Marks in 3D; #1992), by hash as Image `image@1` names one.
    let image = || {
        let (a, b) = ("a".repeat(64), "b".repeat(64));
        Spec {
            kind: "mark.image@1",
            module: "scene3d",
            params: common(vec![
                without_default("asset", "sha256", "", S, json!(a), json!(b)),
                p(
                    "alt",
                    "text",
                    "",
                    json!(""),
                    "text",
                    json!("A picture"),
                    json!("A plan"),
                ),
                without_default("size", "[w, h]", "px", G, json!([64, 64]), json!([96, 64])),
                from_default(
                    "facing",
                    "camera | upright | fixed",
                    "",
                    G,
                    "camera",
                    "upright",
                ),
                fog(true),
            ]),
            reads: None,
            fixture: json!({"it": item("mark.image@1", json!({"asset": a, "alt": "A picture", "size": [64, 64]}))}),
        }
    };
    let sun = || Spec {
        kind: "light.sun@1",
        module: "scene3d",
        params: vec![
            from_default("illuminance", "lux", "lx", S, 10_000, 20_000),
            from_default("shadow", "bool", "", S, false, true),
            from_default("angle", "deg", "deg", S, 0.53, 1.0),
            p(
                "color",
                "linear RGB",
                "",
                json!([1, 1, 1]),
                S,
                json!([1, 0.95, 0.9]),
                json!([0.9, 0.95, 1]),
            )
            .takes(COLOR),
            temperature(),
            from_default("priority", "integer", "", S, 0, 1),
            flicker(),
            // Its shadow's cascades (#422; Light policy: cascades).
            from_default("cascades", "1 to 4", "", S, 3, 4),
            from_default("split", "f32", "", S, 0.5, 0.75),
            p(
                "shadow_far",
                "m | auto",
                "m",
                json!("auto"),
                S,
                json!(50),
                json!(80),
            ),
            from_default("fade", "bool", "", S, true, false),
            // What it lights and what shadows it (#446; Light: receivers, casters).
            lit_set("receivers"),
            lit_set("casters"),
        ],
        reads: None,
        fixture: json!({"it": item("light.sun@1", json!({"illuminance": 10_000})), "post": post()}),
    };
    // A point, spot or area light (#421): its lumens counted over the whole sphere.
    let local = |kind: &'static str, spot: bool| {
        let mut params = vec![
            from_default("power", "lumens | from_file", "lm", S, 800, 1600),
            p("range", "m", "m", json!("auto"), S, json!(10), json!(20)).takes("m | auto"),
            from_default("radius", "m", "m", S, 0.05, 0.2),
            p(
                "color",
                "color",
                "",
                json!([1, 1, 1]),
                S,
                json!([1, 0.9, 0.8]),
                json!([0.8, 0.9, 1]),
            )
            .takes(COLOR),
            temperature(),
            from_default("priority", "integer", "", S, 0, 1),
            from_default("shadow", "bool", "", S, false, true),
            flicker(),
            lit_set("receivers"),
            lit_set("casters"),
            from_default("distribution", "sha256", "", S, Value::Null, Value::Null),
            from_default("distribution_rotation", "deg", "deg", S, 0, 90),
        ];
        params.extend(crate::light_fn::function_params());
        if kind != "light.area@1" {
            // #1634: a fill light, which its clusters shade and which casts no shadow.
            params.push(from_default("fill", "bool", "", S, false, true));
        }
        if kind == "light.area@1" {
            params.push(from_default("shape", "rect | disk", "", S, "rect", "disk"));
            params.push(from_default(
                "size",
                "[m, m]",
                "m",
                S,
                json!([0.5, 0.5]),
                json!([1, 0.25]),
            ));
        }
        if spot {
            params.push(ranged(
                from_default("inner", "deg", "deg", S, 0, 20),
                0.0,
                90.0,
            ));
            params.push(ranged(
                from_default("outer", "deg", "deg", S, 45, 60),
                0.0,
                90.0,
            ));
        }
        Spec {
            kind,
            module: "scene3d",
            params,
            reads: None,
            fixture: json!({"it": item(kind, json!({"power": 800})), "post": post()}),
        }
    };
    let unit = |name, default: f64, a: f64, b: f64| {
        ranged(
            p(name, "f32", "", json!(default), S, json!(a), json!(b)),
            0.0,
            1.0,
        )
    };
    let flag = |name| from_default(name, "bool", "", S, false, true);
    let material = || {
        Spec {
        kind: "material@1",
        module: "scene3d",
        params: vec![
            // `light::material` and `scene::surface` read it: a role, as a name or `{role}`, or
            // linear RGB with an alpha or without.
            from_default("base_color", "color | role", "", S, json!([0.8, 0.8, 0.8, 1]), json!([0.6, 0.3, 0.2, 1]))
            .takes("[r, g, b, a] | [r, g, b] | role | {role: role}"),
            unit("metallic", 0.0, 0.0, 1.0),
            unit("roughness", 0.5, 0.5, 0.2),
            from_default("specular_level", "f32", "", S, 0.5, 0.25),
            from_default("specular_color", "linear RGB", "", S, json!([1, 1, 1]), json!([1, 0.8, 0.6]))
            .takes(COLOR),
            from_default("emission", "color", "", S, json!([0, 0, 0]), json!([1, 0.5, 0]))
            .takes(COLOR),
            from_default("emission_strength", "f32", "", S, 1, 2),
            without_default("from", "material name", "", S, "steel", "glass"),
            unit("alpha", 1.0, 1.0, 0.5),
            from_default("alpha_mode", "opaque | mask | blend | add", "", S, "opaque", "blend"),
            // The alpha a mask part draws from (Material: texture maps, `alpha_cutoff`), which the
            // material already reads.
            from_default("alpha_cutoff", "f32", "", S, 0.5, 0.25),
            unit("coat", 0.0, 0.0, 1.0),
            unit("coat_roughness", 0.03, 0.03, 0.2),
            // The extra lobes (#428), each off at its zero.
            from_default("sheen", "{weight, color | base, roughness}", "", S, Value::Null, json!({"weight": 1, "color": [1, 1, 1], "roughness": 0.5}))
                .takes("{weight: 0..1, color: linear RGB | [r, g, b, a] | base, roughness: 0..1}"),
            from_default("anisotropy", "{strength, rotation}", "deg", S, Value::Null, json!({"strength": 0.8, "rotation": 30}))
                .takes("{strength: -1..1, rotation: deg}"),
            from_default("translucency", "{kind: thin | wrap, amount, color | base, wrap}", "", S, Value::Null, json!({"kind": "wrap", "amount": 1, "wrap": 0.5}))
                .takes("{kind: thin | wrap, amount: 0..1, color: linear RGB | [r, g, b, a] | base, wrap: 0..1}"),
            unit("transmission", 0.0, 0.0, 1.0),
            from_default("ior", "f32", "", S, 1.5, 1.33),
            from_default("absorption", "{thickness, attenuation: {color, distance}}", "m", S, Value::Null, json!({"thickness": 0.02, "attenuation": {"color": [0.5, 0.8, 1], "distance": 0.02}}))
                .takes("{thickness: m, attenuation: {color: linear RGB | [r, g, b, a], distance: m}}"),
            from_default("dispersion", "f32", "", S, 0, 1),
            from_default("iridescence", "{weight, ior, thickness: nm}", "nm", S, Value::Null, json!({"weight": 1, "ior": 1.3, "thickness": 400}))
                .takes("{weight: 0..1, ior: f32, thickness: nm}"),
            unit("diffuse_roughness", 0.0, 0.0, 1.0),
            unit("retroreflection", 0.0, 0.0, 1.0),
            from_default("flakes", "{weight, size, tilt, color | base}", "m", S, Value::Null, json!({"weight": 1, "size": 0.001, "tilt": 15}))
                .takes("{weight: 0..1, size: m, tilt: deg, color: linear RGB | [r, g, b, a] | base}"),
            from_default("subsurface", "{weight, color | base, radius: [m, m, m], thin}", "m", S, Value::Null, json!({"weight": 1, "radius": [0.0036, 0.0014, 0.0007], "thin": true}))
                .takes("{weight: 0..1, color: linear RGB | [r, g, b, a] | base, radius: [m, m, m], thin: bool}"),
            from_default("hair", "{melanin, redness, roughness, azimuthal_roughness, tilt: deg, ior}", "deg", S, Value::Null, json!({"melanin": 0.6, "redness": 0.3}))
                .takes("{melanin: 0..1, redness: 0..1, roughness: 0..1, azimuthal_roughness: 0..1, tilt: deg, ior: f32}"),
            // #465: the planar part it mirrors in.
            without_default("mirror", "{strength, blur: px, plane: named part}", "px", S, json!({"strength": 1, "blur": 0, "plane": "top"}), json!({"strength": 0.5, "blur": 2, "plane": "top"}))
                .takes("{strength: 0..1, blur: px, plane: named part}"),
            // #166: water on a plate's part.
            // `water::parse` also takes a wind's fields bare, in place of `{wind: {..}}`.
            without_default("water", "{waves: wind {speed, direction} | sea {wind, direction, spread, seed} | [{direction, length, amplitude, steepness}], ripples: {scale, strength}, rain, absorption: {color, depth}, distort: px, ior, foam: {threshold, speed}, flow: {along, speed, cycle} | none, wake: {item, span} | none, rings: {on, speed, span, strength} | none}", "m", S, json!({"waves": {"speed": 2, "direction": 0}}), json!({"waves": {"speed": 4, "direction": 90}}))
                .takes("{waves: wind {speed, direction} | sea {wind: m/s, direction: deg, spread: deg, seed} | {speed, direction} | [{direction, length, amplitude, steepness}] ≤ 4, ripples, rain: f32, absorption, distort: px, ior: f32, foam: {threshold, speed: m/s | none}, flow: {along: curve ID | field {x, z}, speed: m/s, cycle: s} | none, wake: {item, span} | none, rings: {on: occurrence list | {list: occurrence list} (filtered by kind, tags and where, as Spawn takes it), speed: m/s, span: s, strength: 0..1} | none, shore}"),
            from_default("pattern", "none | plaster | stone_courses | roof_tiles | wood | rock | grass | cobbles | glass_curtain | concrete | asphalt", "", S, "none", "plaster"),
            from_default("pattern_scale", "m", "m", S, 1, 2),
            // `light::seed` hashes any value's JSON text; the form language has no "any".
            without_default("pattern_seed", "seed", "", S, 1, 2).takes("seed | text"),
            without_default("ink", "{role, weight: px}", "", S, json!({"role": "accent", "weight": 1}), json!({"role": "muted", "weight": 2}))
            .takes("{role: role, weight: px}"),
            from_default("shadow", "auto | cast | none", "", S, "auto", "none"),
            from_default("catch", "none | shadow", "", S, "none", "shadow"),
            unit("catch_strength", 1.0, 1.0, 0.5),
            flag("unlit"),
            flag("double_sided"),
            // A `gpu.material@1` item whose outputs lay over these per pixel (#429).
            from_default("op", "ID", "", S, Value::Null, "shader"),
            // Material: texture maps (#423 reads them, #1938 declares them): each an image by
            // hash.
            without_default("maps", "{base_color, metallic_roughness, emission, occlusion: sha256 | {sha256, uv, transform, wrap, filter_taps, filter}}", "", S, json!({"base_color": "a".repeat(64)}), json!({"base_color": "b".repeat(64)})),
            without_default("normal_map", "sha256 | {sha256, uv, transform, wrap, filter_taps, filter}", "", S, json!("a".repeat(64)), json!("b".repeat(64))),
        ],
        reads: None,
        fixture: json!({"it": item("material@1", json!({"roughness": 0.4}))}),
    }
    };
    let rect = json!([[0, 0], [2, 0], [2, 1], [0, 1]]);
    Some(match kind {
        "mark.box@1" | "mark.cylinder@1" | "mark.sphere@1" => {
            solid(SCENE3D.iter().find(|k| **k == kind)?)
        }
        "mark.line@1" => edged(),
        "mark.point@1" => crate::cloud::spec(),
        "mark.text@1" => text(),
        "mark.image@1" => image(),
        "light.sun@1" => sun(),
        "light.point@1" => local("light.point@1", false),
        "light.spot@1" => local("light.spot@1", true),
        "light.area@1" => local("light.area@1", false),
        "light.probe@1" => Spec {
            kind: "light.probe@1",
            module: "scene3d",
            params: vec![
                from_default("type", "reflection | irradiance", "", S, "reflection", "irradiance"),
                from_default("size", "vec3", "m", S, json!([4, 3, 4]), json!([2, 2, 2])),
                from_default("shape", "box | ellipsoid", "", S, "box", "ellipsoid"),
                ranged(
                    from_default("falloff", "f32", "", S, 0.2, 0.5),
                    0.0,
                    1.0,
                ),
                from_default("priority", "i8", "", S, 0, 1),
            ],
            reads: None,
            fixture: json!({"it": item("light.probe@1", json!({"type": "irradiance"})),
                            "key": item("light.sun@1", json!({"illuminance": 10_000}))}),
        },
        "material@1" => material(),
        crate::light::slabs::KIND => crate::light::slabs::spec(),
        "sky@1" => Spec {
            kind: "sky@1",
            module: "scene3d",
            params: vec![
                p(
                    "top",
                    "color",
                    "",
                    Value::Null,
                    S,
                    json!([0.2, 0.4, 0.8, 1]),
                    json!([0.1, 0.2, 0.5, 1]),
                )
                .takes("linear RGB | [r, g, b, a] | role (or #rrggbb) | m (the atmosphere's height)"),
                p(
                    "low",
                    "color",
                    "",
                    Value::Null,
                    S,
                    json!([0.8, 0.8, 0.7, 1]),
                    json!([0.9, 0.6, 0.3, 1]),
                )
                .takes(SKY_COLOR),
                p(
                    "ambient_top",
                    "linear RGB",
                    "",
                    json!([0, 0, 0]),
                    S,
                    json!([0.3, 0.3, 0.4]),
                    json!([0.2, 0.2, 0.3]),
                )
                .takes(SKY_COLOR),
                p(
                    "ambient_low",
                    "linear RGB",
                    "",
                    json!([0, 0, 0]),
                    S,
                    json!([0.1, 0.1, 0.1]),
                    json!([0.2, 0.1, 0.1]),
                )
                .takes(SKY_COLOR),
                p(
                    "fog",
                    "color | background",
                    "",
                    json!([0, 0, 0, 1]),
                    S,
                    json!([0.8, 0.8, 0.8, 1]),
                    json!("background"),
                )
                .takes("background | linear RGB | [r, g, b, a] | role (or #rrggbb)"),
                from_default("fog_density", "1/m", "1/m", S, 0, 0.02),
                from_default("fog_curve", "exp | exp2 | linear {near: m, far: m}", "", S, "exp2", "exp"),
                without_default("fog_height", "{top, density}", "", S, json!({"top": 1, "density": 0}), json!({"top": 1, "density": 0.2}))
                .takes("{top: m, density: 1/m}"),
                ranged(
                    from_default("stars", "f32", "", S, 0, 0.5),
                    0.0,
                    1.0,
                ),
                from_default("moon", "{azimuth, elevation, radius}", "deg", S, Value::Null, json!({"azimuth": 30, "elevation": 20, "radius": 1}))
                .takes("{azimuth: deg, elevation: deg, radius: deg}"),
                from_default("sun", "light ID", "", S, Value::Null, "key"),
                without_default("exposure", "EV100", "", S, 10, 12),
                without_default("environment", "{from, intensity, rotation, size, mix}", "", S, json!({"from": "studio"}), json!({"from": "sky"}))
                .takes("{from: sky | studio | sha256, intensity: f32, rotation: deg, size: px, mix: {to: sha256, by: 0..1}}"),
                from_default("background", "auto | sky | environment | video", "", S, "auto", "sky")
                .takes("auto | sky | environment | video {asset: sha256, frames}"),
                from_default("background_intensity", "f32", "", S, 1, 0.25),
                ranged(
                    from_default("background_blur", "f32", "", S, 0, 0.5),
                    0.0,
                    1.0,
                ),
                from_default("background_ground", "{height, radius} | none", "m", S, "none", json!({"height": 1.5, "radius": 20}))
                .takes("{height: m, radius: m} | none"),
            ],
            reads: None,
            fixture: json!({"it": item("sky@1", json!({"top": [0.2, 0.4, 0.8, 1], "low": [0.8, 0.8, 0.7, 1], "environment": {"from": "studio"}, "background": "environment", "fog_density": 0.02})),
                            "key": item("light.sun@1", json!({"illuminance": 10_000, "shadow": true}))}),
        },
        // #465, #468: an Effect item; scene3d draws `kind: flare` (Effect: flare) and `kind: dof`
        // (Effect: dof). #508: the film kinds, which the effects module ranges and draws; each
        // kind's params sit under its name.
        "effect@1" => Spec {
            kind: "effect@1",
            module: "scene3d",
            params: vec![
                from_default("kind", "flare | dof | wave_field | plume | arc | airflow", "", S, "flare", "dof"),
                from_default("anchor", "ID", "", S, Value::Null, "post"),
                from_default("axis", "vec3", "", S, json!([0, 1, 0]), json!([1, 0, 0])),
                from_default("seed", "item | u64", "", S, "item", 7)
                    .takes("item | u64"),
                from_default("resolution", "full | half | quarter", "", S, "half", "full"),
                without_default("wave_field", "{amplitude, wavelength: m, speed: m/s, radius: m, role}", "", S, json!({"amplitude": 1}), json!({"amplitude": 2}))
                    .takes("{amplitude?: 0 to 64, wavelength?: 0.001 to 1000 m, speed?: -1000 to 1000 m/s, radius?: 0.001 to 10000 m, role?: role}"),
                without_default("plume", "{radius: m, reach: m, heat, shock_cells, turbulence: m, seed, haze: {strength: px, scale: m}}", "", S, json!({"reach": 2}), json!({"reach": 3}))
                    .takes("{radius?: 0.001 to 100 m, reach?: 0 to 1000 m, heat?: 0 to 64, shock_cells?: 0 to 4, turbulence?: 0 to 100 m, seed?: 0 to 4294967295, haze?: {strength?: 0 to 32 px, scale?: 0.001 to 100 m}}"),
                without_default("arc", "{to: ID, intensity, width: px, jitter: px, rate: Hz, waves, role}", "", S, json!({"intensity": 4}), json!({"intensity": 2}))
                    .takes("{to: ID, intensity?: 0 to 64, width?: 0.25 to 64 px, jitter?: 0 to 256 px, rate?: 0 to 120 Hz, waves?: 1 to 64, role?: role}"),
                without_default("airflow", "{paths: [ID], around: {axis, copies, span: [deg, deg]}, count, speed: m/s, length: m, fade: {in: s, out: s}}", "", S, json!({"count": 64}), json!({"count": 128}))
                    .takes("{paths: [curve ID] ≤ 8 (at least 1), around?: {axis?: vec3, copies?: 1 to 16, span?: [-360 to 360 deg, -360 to 360 deg]}, count?: 1 to 65536, speed?: 0.001 to 1000 m/s, length?: 0.001 to 1000 m, fade?: {in?: 0 to 60 s, out?: 0 to 60 s}}"),
                without_default("dof", "{focus: ID | m, coc: physical, max_coc: px, taps: 64 | 96 | 128, rotate: pixel_hash, far_over_near: refuse, projection: perspective | orthographic, ortho_coc: px per m, band: {center: ID | screen y, width, feather, angle: deg, amount: px}}", "", S, json!({"focus": 2}), json!({"focus": 4}))
                .takes("{focus: ID | m, coc?: physical, max_coc?: px, taps?: 64 | 96 | 128, rotate?: pixel_hash, far_over_near?: refuse, projection?: perspective | orthographic, ortho_coc?: f32, band?: {center: ID | px, width: px, feather?: px, angle?: deg, amount: px}}"),
                without_default("flare", "{from: lights | {emissive: EV100}, ghosts: u8 <= 8, streak: {count: 0 | 2 | 4 | 6, length: ratio, anamorphic}, halo: ratio, starburst: {blades: u8}, intensity, tint: role}", "", S, json!({"from": "lights", "ghosts": 4}), json!({"from": "lights", "ghosts": 6, "halo": 0.05}))
                .takes("{from: lights | {emissive: EV100}, ghosts: u8 ≤ 8, streak: {count: 0 | 2 | 4 | 6, length: ratio, anamorphic: bool}, halo: ratio, starburst: {blades: u8}, intensity: f32, tint: role}"),
            ],
            reads: None,
            fixture: json!({"it": item("effect@1", json!({"kind": "flare", "flare": {"from": "lights", "ghosts": 4}})), "post": post()}),
        },
        // #424: the cutaway and the instancer.
        "cutaway@1" => Spec {
            kind: "cutaway@1",
            module: "scene3d",
            params: vec![
                p(
                    "planes",
                    "[{normal, offset}] ≤ 4",
                    "m",
                    json!([]),
                    S,
                    json!([{"normal": [1, 0, 0], "offset": 0}]),
                    json!([{"normal": [1, 0, 0], "offset": 0.5}]),
                )
                .takes("[{normal: [x, y, z], offset: m}] ≤ 4"),
                from_default("mode", "union | intersect", "", S, "union", "intersect"),
                from_default("applies_to", "collection | all", "", S, "all", "solids")
                .takes("collection | [collection] | all"),
                from_default("cap", "none | role", "", S, "none", "muted")
                .takes("none | role | {role: role}"),
                from_default("class", "view | document", "", S, "view", "document"),
                from_default("shadows", "cut | whole", "", S, "cut", "whole"),
                from_default("cap_light", "auto | lit | flat", "", S, "auto", "flat"),
            ],
            reads: None,
            fixture: json!({"it": item("cutaway@1", json!({"planes": [{"normal": [1, 0, 0], "offset": 0}]})), "post": post()}),
        },
        "instance@1" => Spec {
            kind: "instance@1",
            module: "scene3d",
            params: crate::slots::params(vec![
                without_default("of", "[ID] ≤ 64", "", G, json!(["seed", "seed2"]), json!(["seed2", "seed"])),
                // A column is written, one row per element (`cut::elements`), or reads a logic
                // array (`slots::readers`).
                without_default("proto", "u16 column", "", G, json!([0, 0]), json!([0, 1]))
                .takes("[u16] | {array: <logic>.<name>, as, part, range}"),
                without_default("ids", "u32 column", "", G, json!([0, 1]), json!([3, 4]))
                .takes("[u32]"),
                without_default("pos", "vec3 column", "m", G, json!([[0, 0, 0], [1, 0, 0]]), json!([[0, 0, 0], [2, 0, 0]]))
                .takes("[[x, y, z]] | {array: <logic>.<name>, as, part, range}"),
                without_default("rot", "quat column", "", G, json!([[0, 0, 0, 1], [0, 0, 0, 1]]), json!([[0, 0, 0, 1], [0, 1, 0, 0]]))
                .takes("[[x, y, z, w]] | {array: <logic>.<name>, as, part, range}"),
                without_default("yaw", "f32 column", "deg", G, json!([0, 0]), json!([0, 90]))
                .takes("[deg] | {array: <logic>.<name>, as, part, range}"),
                from_default("scale", "vec3 | f32 column", "", G, 1, 2)
                .takes("f32 | [f32 | [x, y, z]] | {array: <logic>.<name>, as, part, range}"),
                without_default("attrs", "{name → column}", "", G, json!({"heat": [0, 1]}), json!({"heat": [1, 0]}))
                .takes("{name → [f32 | [f32]] | {array: <logic>.<name>, as, part, range}}"),
                without_default("hidden", "u32 column", "", G, json!([0, 0]), json!([0, 1]))
                .takes("[u32] | {array: <logic>.<name>, as, part, range}"),
                // #2013: its rows from a scatter, in place of written columns.
                from_default("from", "{distribute}", "", G, Value::Null, Value::Null)
                .takes("{distribute: {on, mode, spacing, min_distance, margin, density, prune, avoid, project, scale, yaw, tilt, max, seed}}"),
            ]),
            reads: None,
            fixture: json!({
                "seed": item("mark.box@1", json!({"size": [0.2, 0.2, 0.2]})),
                "seed2": item("mark.sphere@1", json!({"size": [0.2, 0.2, 0.2]})),
                "it": item("instance@1", json!({"of": ["seed", "seed2"], "ids": [0, 1], "pos": [[0, 0, 0], [1, 0, 0]]})),
            }),
        },
        "puff@1" => Spec {
            kind: "puff@1",
            module: "scene3d",
            params: vec![
                from_default("radius", "m", "m", G, 1, 2),
                from_default("aspect", "f32", "", G, 1.6, 2),
                ranged(
                    from_default("density", "f32", "", S, 0.5, 0.8),
                    0.0,
                    1.0,
                ),
                from_default("bright", "f32", "", S, 1, 1.5),
                from_default("seed", "integer", "", S, 0, 1),
                from_default("light", "{sun, ambient, phase, shade}", "", S, Value::Null, json!({"phase": 0.7}))
                .takes("{sun: key | none, ambient: sky | none, phase: 0..1, shade: 0..1}"),
                from_default("near_fade", "m | auto", "m", S, "auto", 2),
            ],
            reads: None,
            fixture: json!({"it": item("puff@1", json!({"radius": 2, "density": 0.6}))}),
        },
        "slab@1" => Spec {
            kind: "slab@1",
            module: "scene3d",
            params: vec![
                without_default("size", "vec3", "m", G, json!([1, 1, 1]), json!([2, 1, 1])),
                without_default("outline", "polygon", "m", G, rect.clone(), json!([[0, 0], [3, 0], [3, 1], [0, 1]])),
                ranged(
                    from_default("thickness", "m", "m", G, 0.2, 0.3),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("radius", "m", "m", G, 0, 0.1),
                    0.0,
                    100.0,
                ),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("slab@1", json!({"size": [2, 0.2, 1], "paint": {"fill": {"role": "accent"}}}))}),
        },
        "lathe@1" => Spec {
            kind: "lathe@1",
            module: "scene3d",
            params: vec![
                without_default("outline", "[[r, y, smooth]]", "m", G, json!([[0.4, 0, false], [0.5, 0.5, true], [0.3, 1, false]]), json!([[0.4, 0, false], [0.6, 0.5, true], [0.3, 1, false]]))
                .takes("[[r, y, smooth: bool] | [r, y]]"),
                from_default("axis", "x | y | z", "", G, "y", "x"),
                ranged(
                    p("segments", "u16", "", json!(32), G, json!(16), json!(12)),
                    3.0,
                    1024.0,
                ),
                ranged(
                    from_default("sweep", "deg", "deg", G, 360, 180),
                    0.0,
                    360.0,
                ),
                from_default("from", "deg", "deg", G, 0, 90),
                from_default("caps", "none | flat | cut", "", G, "flat", "none"),
                from_default("closed", "bool", "", G, false, true),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("lathe@1", json!({"outline": [[0.4, 0, false], [0.5, 0.5, true], [0.3, 1, false]], "segments": 16, "paint": {"fill": {"role": "accent"}}}))}),
        },
        "extrude@1" => Spec {
            kind: "extrude@1",
            module: "scene3d",
            params: vec![
                without_default("outline", "polygon", "m", G, rect.clone(), json!([[0, 0], [3, 0], [3, 1], [0, 1]]))
                .takes("polygon | {text: text | {copy: key}, size: m, font?: role, weight?: u16, align?: start | center | end, lang?} | {path: ID, size: m} | {vector: ID, size: m}"),
                from_default("holes", "[polygon]", "m", G, json!([]), json!([[[0.5, 0.25], [1.5, 0.25], [1.5, 0.75], [0.5, 0.75]]])),
                ranged(
                    p("depth", "m", "m", json!(0.1), G, json!(0.5), json!(0.6)),
                    0.0,
                    1000.0,
                )
                .takes("m | {from: m, to: m, up: vec3}"),
                from_default("twist", "deg", "deg", G, 0, 30),
                without_default("levels", "[[z, polygon]]", "m", G, json!([
                    [0, [[0, 0], [1, 0], [0, 1]]],
                    [0.5, [[0, 0], [1, 0], [0, 1]]]
                ]), json!([
                    [0, [[0, 0], [1, 0], [0, 1]]],
                    [0.3, [[-0.1, -0.1], [1.2, -0.1], [-0.1, 1.2]]],
                    [0.6, [[0, 0], [1, 0], [0, 1]]]
                ])),
                without_default("along", "{curve: ID, range, scale, rings}", "", G, json!({"curve": "rail", "rings": 4}), json!({"curve": "rail", "rings": 6}))
                .takes("{curve: ID, range: [0..1, 0..1], scale: f32 | expr (over u), rings: u16}"),
                from_default("caps", "none | flat", "", G, "flat", "none"),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({
                "rail": item("curve@1", json!({"points": [[0, 0, 0], [1, 0, 0], [1, 0, 1]], "mode": "linear"})),
                "it": item("extrude@1", json!({"outline": rect, "depth": 0.5, "paint": {"fill": {"role": "accent"}}}))
            }),
        },
        "tube@1" => Spec {
            kind: "tube@1",
            module: "scene3d",
            params: vec![
                without_default("path", "points | curve ID", "m", G, json!([[0, 0, 0], [0, 1, 0]]), "rail")
                .takes("[vec3] | curve ID"),
                ranged(
                    from_default("radius", "m", "m", G, 0.05, 0.08),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("segments", "u16", "", G, 16, 8),
                    3.0,
                    512.0,
                ),
                from_default("twist", "minimum | z_up", "", G, "minimum", "z_up"),
                from_default("caps", "none | flat | round", "", G, "flat", "round"),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({
                "rail": item("curve@1", json!({"points": [[0, 0, 0], [0.5, 1, 0], [1, 1, 0.5]], "mode": "catmull_rom"})),
                "it": item("tube@1", json!({"path": [[0, 0, 0], [0, 1, 0]], "radius": 0.05, "paint": {"fill": {"role": "accent"}}})),
            }),
        },
        "ball@1" => Spec {
            kind: "ball@1",
            module: "scene3d",
            params: vec![
                ranged(
                    from_default("radius", "m", "m", G, 0.5, 0.6),
                    0.0,
                    1000.0,
                ),
                ranged(
                    p("segments", "u16", "", json!(32), G, json!(16), json!(12)),
                    4.0,
                    1024.0,
                ),
                from_default("tessellation", "uv | geodesic", "", G, "uv", "geodesic"),
                from_default("base", "tetra | octa | icosa | dodeca", "", G, "icosa", "octa"),
                ranged(
                    p("detail", "u8", "", json!(0), G, json!(1), json!(2)),
                    0.0,
                    5.0,
                ),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("ball@1", json!({"radius": 0.5, "segments": 16, "paint": {"fill": {"role": "accent"}}}))}),
        },
        "coil@1" => Spec {
            kind: "coil@1",
            module: "scene3d",
            params: vec![
                ranged(
                    from_default("radius", "m", "m", G, 0.2, 0.3),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("pitch", "m", "m", G, 0.05, 0.08),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("wire", "m", "m", G, 0.01, 0.02),
                    0.0,
                    10.0,
                ),
                ranged(
                    p("turns", "f32", "", json!(5), G, json!(3), json!(4)),
                    0.0,
                    1000.0,
                ),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("coil@1", json!({"radius": 0.2, "pitch": 0.05, "wire": 0.01, "turns": 3, "paint": {"fill": {"role": "accent"}}}))}),
        },
        "tree@1" => Spec {
            kind: "tree@1",
            module: "scene3d",
            params: vec![
                from_default("seed", "u32", "", G, 0, 1),
                ranged(p("levels", "u8", "", json!(4), G, json!(3), json!(4)), 1.0, 5.0),
                ranged(from_default("length", "m", "m", G, 4, 3), 0.001, 1000.0),
                ranged(
                    from_default("radius", "m", "m", G, 0.15, 0.2),
                    0.0001,
                    100.0,
                ),
                ranged(
                    from_default("exponent", "f32", "", G, 2.0, 2.5),
                    1.0,
                    4.0,
                ),
                ranged(from_default("split", "u8", "", G, 3, 2), 1.0, 8.0),
                ranged(
                    from_default("angle", "deg", "deg", G, 40, 30),
                    0.0,
                    90.0,
                ),
                ranged(
                    from_default("roll", "deg", "deg", G, 137.5, 90),
                    -360.0,
                    360.0,
                ),
                ranged(
                    from_default("gravity", "f32", "", G, 0, 0.4),
                    -4.0,
                    4.0,
                ),
                without_default("leaves", "{per_twig: u8 ≤ 64, size: m}", "", G, json!({"per_twig": 4, "size": 0.1}), json!({"per_twig": 6, "size": 0.15}))
                .takes("{per_twig: u8, size: m}"),
                ranged(from_default("segments", "u16", "", G, 8, 6), 3.0, 64.0),
                ranged(from_default("rings", "u16", "", G, 8, 6), 2.0, 64.0),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("tree@1", json!({"seed": 1, "levels": 3, "length": 2, "radius": 0.1, "leaves": {"per_twig": 4, "size": 0.1}, "paint": {"fill": {"role": "accent"}}}))}),
        },
        "plate@1" => Spec {
            kind: "plate@1",
            module: "scene3d",
            params: vec![
                without_default("outline", "polygon", "m", G, rect.clone(), json!([[0, 0], [3, 0], [3, 1], [0, 1]])),
                without_default("grid", "[u16, u16]", "", G, json!([4, 3]), json!([2, 2])),
                without_default("size", "[m, m]", "m", G, json!([2, 1.5]), json!([3, 1.5])),
                from_default("two_sided", "bool", "", G, false, true),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("plate@1", json!({"grid": [4, 3], "size": [2, 1.5], "paint": {"fill": {"role": "accent"}}}))}),
        },
        crate::attrs::FIXTURE => Spec {
            kind: crate::attrs::FIXTURE,
            module: "scene3d",
            params: vec![
                from_default("attributes", "[{name, domain, type, values}]", "", G, json!([]), json!([{"name": "tag", "domain": "face", "type": "u32", "values": [1, 2, 3, 4, 5, 6]}])),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item(crate::attrs::FIXTURE, json!({"paint": {"fill": {"role": "accent"}}}))}),
        },
        "hull@1" => Spec {
            kind: "hull@1",
            module: "scene3d",
            params: vec![
                without_default("points", "vec3 column", "m", G, json!([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]), json!([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]))
                .takes("[vec3] (at most 4,096 points, refused by the builder)"),
                from_default("of", "ID[#part]", "", G, Value::Null, Value::Null)
                .takes("ID | <ID>#<part>"),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("hull@1", json!({"points": [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], "paint": {"fill": {"role": "accent"}}}))}),
        },
        "surface@1" => Spec {
            kind: "surface@1",
            module: "scene3d",
            params: vec![
                without_default("fn", "{x, y, z: expressions over u, v}", "", G, json!({"x": "u", "y": "0.1 * sin(3 * u) * v", "z": "v"}), json!({"x": "u", "y": "0.2 * cos(2 * v)", "z": "v"}))
                .takes("{x: text, y: text, z: text}"),
                without_default("u", "[f64, f64]", "", G, json!([0, 1]), json!([-1, 1]))
                    .takes("[f64, f64]"),
                without_default("v", "[f64, f64]", "", G, json!([0, 1]), json!([0, 2]))
                    .takes("[f64, f64]"),
                // The implicit form's fields; the sweep leaves `zero` unset, since its fixture is
                // a formula over (u, v).
                from_default("zero", "expression over x, y, z", "", G, Value::Null, Value::Null)
                    .takes("text"),
                without_default("box", "[[m, m], [m, m], [m, m]]", "m", G, json!([[-1, 1], [-1, 1], [-1, 1]]), json!([[-2, 2], [-2, 2], [-2, 2]]))
                    .takes("[[m, m], [m, m], [m, m]]"),
                from_default("max_cells", "u32", "", G, 65536, 4096),
                without_default("vars", "{name → path | control | channel}", "", G, json!({"a": 1}), json!({"a": 2}))
                .takes("{name → f64 | text}"),
                ranged(
                    from_default("tolerance", "m", "m", G, 0.002, 0.01),
                    1e-9,
                    1e6,
                ),
                p("max", "[u16, u16]", "", json!([256, 256]), G, json!([16, 16]), json!([24, 12]))
                    .takes("[u16, u16]"),
                from_default("closed", "{u, v: auto | bool}", "", G, "auto", json!({"u": false, "v": false}))
                    .takes("auto | bool | {u: auto | bool, v: auto | bool}"),
                from_default("two_sided", "bool", "", S, true, false),
                without_default("color", "{by: u | v | x | y | z | expression, ramp: [role] ≤ 8, domain}", "", G, json!({"by": "y", "ramp": ["muted", "accent"], "domain": [-0.2, 0.2]}), json!({"by": "u", "ramp": ["ink", "accent", "muted"], "domain": [0, 1]}))
                .takes("{by: text, ramp: [role] ≤ 8, domain: [f64, f64]}"),
                without_default("checker", "{roles: [role] ≤ 4, cells: [u16, u16]}", "", G, json!({"roles": ["muted", "accent"], "cells": [4, 4]}), json!({"roles": ["muted", "accent"], "cells": [8, 8]}))
                .takes("{roles: [role] ≤ 4, cells: [u16, u16]}"),
                without_default("grid_lines", "{u, v: f64 | none, stroke}", "", G, json!({"u": 0.25}), json!({"u": 0.5, "v": 0.25}))
                .takes("{u: f64 | none, v: f64 | none, stroke: {role: role, width: px, dash: [px, px], line: text}}"),
                shade(),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("surface@1", json!({"fn": {"x": "u", "y": "0.1 * sin(3 * u) * v", "z": "v"}, "u": [0, 1], "v": [0, 1], "max": [16, 16], "paint": {"fill": {"role": "accent"}}}))}),
        },
        "display@1" => Spec {
            kind: "display@1",
            module: "scene3d",
            params: vec![
                without_default("size", "[m, m]", "m", G, json!([0.6, 0.4]), json!([0.8, 0.5])),
                ranged(
                    p("bezel", "m", "m", json!(0.01), G, json!(0.02), json!(0.03)),
                    0.0,
                    10.0,
                ),
                without_default("screen", "inset ID", "", S, "feed", "feed2"),
                paint(),
            ],
            reads: None,
            fixture: json!({"it": item("display@1", json!({"size": [0.6, 0.4], "bezel": 0.02, "screen": "feed", "paint": {"fill": {"role": "ink"}}}))}),
        },
        "curve@1" => Spec {
            kind: "curve@1",
            module: "scene3d",
            params: vec![
                without_default("points", "points", "m", G, json!([[0, 0, 0], [1, 1, 0], [2, 0, 0]]), json!([[0, 0, 0], [1, 2, 0], [2, 0, 0]]))
                .takes("[vec3]"),
                without_default("ids", "u32 column", "", G, json!([0, 1, 2]), json!([5, 6, 7]))
                .takes("[u32]"),
                // #224: x, y and z over s, in place of points.
                without_default("fn", "{x, y, z: expressions over s, over: [a, b], vars, tolerance: m}", "", G, json!({"x": "s", "y": "0", "z": "0", "over": [0, 1]}), json!({"x": "s", "y": "s*s", "z": "0", "over": [0, 1]}))
                .takes("{x: text, y: text, z: text, over: [f64, f64], vars: {name → f64 | text}, tolerance: m}"),
                p(
                    "mode",
                    "linear | bezier | catmull_rom | auto | bspline",
                    "",
                    json!("auto"),
                    G,
                    json!("linear"),
                    json!("bspline"),
                ),
                without_default("handles", "{in, out: vec3 column}", "m", G, json!({"in": [[0, 0, 0], [-0.2, 0, 0], [0, 0, 0]], "out": [[0.2, 0, 0], [0.2, 0, 0], [0, 0, 0]]}), json!({"in": [[0, 0, 0], [-0.4, 0, 0], [0, 0, 0]], "out": [[0.4, 0, 0], [0.4, 0, 0], [0, 0, 0]]}))
                .takes("{in: [vec3], out: [vec3]}"),
                ranged(
                    from_default("alpha", "f32", "", G, 0.5, 0.25),
                    0.0,
                    1.0,
                ),
                from_default("closed", "bool", "", G, false, true),
                from_default("roll", "f32 column", "deg", G, 0, json!([0, 10, 0]))
                .takes("deg | [deg]"),
                from_default("frames", "rmf | up", "", G, "rmf", "up"),
                from_default("up", "vec3", "", G, json!([0, 1, 0]), json!([0, 0, 1])),
                ranged(
                    from_default("samples", "u16", "", G, 16, 8),
                    1.0,
                    1024.0,
                ),
            ],
            reads: None,
            fixture: json!({"it": item("curve@1", json!({"points": [[0, 0, 0], [1, 1, 0], [2, 0, 0]]}))}),
        },
        _ => return None,
    })
}

/// scene3d's kinds, in the order the `kinds` call lists them.
pub const SCENE3D: [&str; 30] = [
    "mark.box@1",
    "mark.cylinder@1",
    "mark.sphere@1",
    "mark.line@1",
    "mark.point@1",
    "mark.text@1",
    "mark.image@1",
    "light.sun@1",
    "light.point@1",
    "light.spot@1",
    "light.area@1",
    "light.probe@1",
    "material@1",
    crate::light::slabs::KIND,
    "sky@1",
    "puff@1",
    "slab@1",
    "lathe@1",
    "extrude@1",
    "tube@1",
    "ball@1",
    "coil@1",
    "plate@1",
    "display@1",
    "hull@1",
    "surface@1",
    "tree@1",
    "curve@1",
    "mesh.asset@1",
    "mesh.sequence@1",
];

/// scene3d's kinds' schemas.
pub fn scene3d() -> Vec<Spec> {
    SCENE3D.iter().filter_map(|k| of_scene3d(k)).collect()
}

mod building;
pub use building::*;

/// A kind's dirty map: each param's path to its class. The planted `slab_size_as_shading` maps
/// slab@1's rebuild-class size to shading (AC8's wrong program).
pub fn dirty(spec: &Spec, planted: Option<&str>) -> Vec<(String, &'static str)> {
    spec.params
        .iter()
        .map(|q| {
            let class = if spec.kind == "slab@1"
                && q.name == "size"
                && planted == Some("slab_size_as_shading")
            {
                S
            } else {
                q.class
            };
            (format!("params/{}", q.name), class)
        })
        .collect()
}

/// The params of `item` whose dirty class is (`geometry: true`) or isn't geometry.
pub fn params_of(item: &Value, kind: &str, geometry: bool, planted: Option<&str>) -> Value {
    let Some(spec) = crate::build::spec_of(kind) else {
        return item.get("params").cloned().unwrap_or(Value::Null);
    };
    let params = item.get("params").and_then(Value::as_object);
    let mut out = Map::new();
    for (path, class) in dirty(&spec, planted) {
        let name = &path["params/".len()..];
        if (class == G) == geometry {
            if let Some(v) = params.and_then(|p| p.get(name)) {
                out.insert(name.to_string(), v.clone());
            }
        }
    }
    Value::Object(out)
}

mod row;
pub use row::*;
