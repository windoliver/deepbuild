use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::registry::{Implementation, Manifest, Module, Raised, Range, Registrar, Semver};
use serde_json::{json, Value};

use crate::map::Atlas;
use crate::registry::{described, entries, registry, PROJECTION, SINCE};

pub const NAME: &str = "geo";
pub const NO_PROJECTION: &str = "geo.no_projection";
pub const BAD_SHAPES: &str = "geo.bad_shapes";
pub const BAD_GRID: &str = "geo.bad_grid";
pub const GRID_CRS: &str = "geo.grid_crs";
pub const HEIGHT_SCALE: &str = "geo.height_scale";
const SHOWN: &str = "01JB138S000000000000000001";

fn manifest() -> Manifest {
    let first = Semver {
        major: 1,
        minor: 0,
        patch: 0,
    };
    Manifest {
        name: NAME.into(),
        version: first,
        core: Range::parse("*").expect("a range"),
        depends_on: Default::default(),
        feature: NAME.into(),
        license: "Apache-2.0".into(),
        implements: "geo@1".into(),
        implementation: Implementation::reference(NAME, first),
    }
}

pub fn module() -> Module {
    Module {
        manifest: manifest(),
        register,
    }
}

fn param(name: &'static str, ty: ParamType, unit: &'static str, default: Value) -> Param {
    Param {
        name,
        ty,
        unit,
        default,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    }
}

fn projection() -> Entry {
    let shaped = |name, form, unit| param(name, ParamType::Json(form), unit, Value::Null);
    Entry {
        family: "",
        name: "projection",
        versions: vec![Version {
            major: 1,
            minor: 0,
            params: vec![
                shaped("kind", "name (a geo.projection@1 entry)", ""),
                shaped("center", "[lon, lat]", "deg"),
                shaped("parallels", "[deg, deg]", "deg"),
                shaped("scale", "f64 (u a km)", ""),
                param(
                    "placement",
                    ParamType::Json(
                        "plane | {sphere: {radius}} | {plate: {plate, scale, exaggerate?: number | {factor, disclose: name}}}",
                    ),
                    "",
                    json!("plane"),
                ),
            ],
        }],
        migrations: Vec::new(),
    }
}

fn refusals(doc: &Value, id: &str, _: &Value) -> Vec<Raised> {
    let Err((field, why)) = Atlas::read(id, &doc["items"][id]) else {
        return Vec::new();
    };
    vec![Raised {
        actual: Some(doc["items"][id]["params"][field].clone()),
        code: NO_PROJECTION,
        severity: "error",
        path: format!("items/{id}/params/{field}"),
        what: format!("{id}: {why}"),
        fix_ops: None,
    }]
}

fn fixture(id: &str, params: Value) -> Value {
    let column = |v: &[f64]| {
        let bytes: Vec<u8> = v.iter().flat_map(|x| x.to_le_bytes()).collect();
        json!({"dtype": "f64", "len": v.len(), "data": deep_canvas::base64::encode(&bytes)})
    };
    let placed = json!({"lon": "lon", "lat": "lat", "scale": "geo"});
    json!({"format": 1, "id": id, "profile": "figure", "title": format!("The geo module's fixture {id}"),
    "description": "Two cities of a map, placed by their longitude and latitude.", "size": [640, 480],
    "requires": {"modules": {"geo": "^1", "data": "^1"}},
    "items": {
        "map": {"id": "map", "kind": "projection@1", "name": "Map", "order": "a0", "params": params,
            "at": {"pos": [320, 240, 0]}},
        "cities": {"id": "cities", "kind": "marks@1", "name": "Cities", "order": "a1", "params": {
            "mark": "point", "n": 2,
            "columns": {"lon": column(&[108.940, 112.454]), "lat": column(&[34.341, 34.620])},
            "encode": {"x": placed, "y": placed}}},
    }})
}

fn torn() -> (Value, Vec<u8>) {
    let bytes = b"regions torn from their arcs".to_vec();
    let sha = deep_canvas::canon::sha256_hex(&bytes);
    let params = json!({"kind": "equirectangular", "center": [110, 34], "scale": 0.5});
    let mut doc = fixture("geo-torn-shapes", params);
    doc["assets"] = json!({"land": {"sha256": sha, "license": "CC0-1.0"}});
    doc["description"] = json!("A map whose shapes file isn't one.");
    doc["items"]["cities"]["params"] = json!({"mark": "regions", "shapes": "land",
        "borders": [{"by": "key", "paint": {"stroke": {"role": "ink", "width": 1}}}]});
    (doc, bytes)
}

fn gridded(id: &str, params: Value, bytes: &[u8]) -> Value {
    let sha = deep_canvas::canon::sha256_hex(bytes);
    let mut doc = fixture(id, params);
    doc["assets"] = json!({"cover": {"sha256": sha, "license": "CC0-1.0"}});
    doc["description"] = json!("A map whose grid doesn't draw on it.");
    doc["items"]["classes"] = json!({"id": "classes", "kind": "scale@1", "name": "Classes", "order": "a2",
        "params": {"type": "classes", "breaks": [1.5], "closed": "left", "roles": ["ink", "muted"],
            "missing": {"role": "muted", "label": "No data"}}});
    doc["items"]["cities"]["params"] =
        json!({"mark": "grid", "asset": "cover", "scale": "classes"});
    doc
}

fn lon_lat_grid() -> Vec<u8> {
    let mut out = b"GEOGRID1".to_vec();
    for v in [1u32, 2, 1, 0] {
        out.extend(v.to_le_bytes());
    }
    for v in [108.0f64, 35.0, 2.0, 2.0] {
        out.extend(v.to_le_bytes());
    }
    let crs = crate::grid::LON_LAT;
    out.extend((crs.len() as u32).to_le_bytes());
    out.extend(5u32.to_le_bytes());
    out.extend(crs.bytes().chain("class".bytes()));
    out.resize(out.len().div_ceil(8) * 8, 0);
    out.extend([1u8, 2]);
    out.resize(out.len().div_ceil(8) * 8, 0);
    out.push(0);
    out
}

fn log_spikes() -> Value {
    let column = |v: &[f64]| {
        let bytes: Vec<u8> = v.iter().flat_map(|x| x.to_le_bytes()).collect();
        json!({"dtype": "f64", "len": v.len(), "data": deep_canvas::base64::encode(&bytes)})
    };
    let placed = json!({"lon": "lon", "lat": "lat", "scale": "geo"});
    let item = |order: &str, kind: &str, params: Value| json!({"kind": kind, "name": kind, "order": order, "params": params});
    let mut doc = json!({"format": 1, "id": SHOWN, "profile": "scene",
    "title": "The geo module's fixture geo-log-spikes",
    "description": "Two places' spikes on a log height scale.", "size": [800, 600], "camera": "cam",
    "seed": 1, "transport": {"span": "1s"},
    "requires": {"modules": {"scene3d": "^1", "marks2d": "^1", "effects": "^1", "geo": "^1"}},
    "items": {
        "cam": item("a0", "camera@1", json!({"projection": "perspective", "position": [0, 520, 620],
            "target": [0, 60, 0], "fov": 40, "near": 0.5, "far": 5000})),
        "sky": item("a1", "sky@1", json!({"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1],
            "ambient_top": [0.25, 0.25, 0.25], "ambient_low": [0.1, 0.1, 0.1]})),
        "sun": item("a2", "light.sun@1", json!({"illuminance": 3, "color": [1, 1, 1], "shadow": false})),
        "map": item("a3", "projection@1", json!({"kind": "equirectangular", "center": [0, 0], "scale": 100})),
        "spike": item("a4", "scale@1", json!({"type": "log", "domain": [1, 1000], "range": [0, 50]})),
        "spikes": item("a5", "marks@1", json!({"mark": "box", "n": 2,
            "columns": {"lon": column(&[0.01, -0.02]), "lat": column(&[0.01, 0.02]), "people": column(&[100.0, 900.0])},
            "encode": {"x": placed, "y": placed}, "height": {"column": "people", "scale": "spike"},
            "paint": {"fill": {"role": "accent"}}})),
    }});
    for (id, item) in doc["items"].as_object_mut().into_iter().flatten() {
        item["id"] = json!(id);
    }
    doc["items"]["sun"]["at"] = json!({"rot": [-45, 30, 0]});
    doc["items"]["map"]["at"] = json!({"pos": [0, 0, 0]});
    json!({"profile": "scene", "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": SHOWN,
        "document": doc, "include": ["issues"]}]})
}

fn register(r: &mut Registrar) {
    r.kind(projection(), &[], "").drawn(Value::clone).described(
        "where longitude and latitude land: one projection a map's marks, lines and regions read",
    );
    r.rule("projection", refusals);
    r.registry(registry());
    for (name, value) in entries() {
        r.entry(PROJECTION, name, value, SINCE);
        r.entry_described(described(name));
    }
    r.code(
        NO_PROJECTION,
        "A projection item can't place a point: its entry, center, parallels, scale or placement doesn't hold.",
        "Name an entry of geo.projection@1, center it inside the entry's domain, and give a cone two parallels that aren't each other's mirror.",
        false,
    );
    r.code(
        BAD_SHAPES,
        "A regions set's shapes asset isn't a whole geo.shapes@1 file.",
        "Import the shapes again, or write the file's sections as geo.shapes@1 lays them out, every ring closing on itself.",
        false,
    );
    r.code(
        BAD_GRID,
        "A grid set's asset isn't a whole geo.grid@1 file.",
        "Import the GeoTIFF again with role data, which writes the file geo.grid@1 lays out.",
        false,
    );
    r.code(
        GRID_CRS,
        "A grid set's cells don't lie straight on its map: the grid is in another projection.",
        "Reproject it at import onto this map's projection item with params.grid, or draw it on an equirectangular map when it is in longitude and latitude.",
        false,
    );
    r.code(
        HEIGHT_SCALE,
        "A spike set's height scale isn't linear from zero, so heights don't read as amounts.",
        "Give its height a linear scale whose domain and range both start at 0.",
        false,
    );
    r.fixture(
        "geo-cities",
        fixture(
            "geo-cities",
            json!({"kind": "albers", "center": [110, 34], "parallels": [25, 47], "scale": 0.5}),
        ),
        None,
    )
    .sidecar(
        json!({"checks": [{"kind": "document.validate"}], "oracles": ["analytic"], "codes": ["unknown_kind"]}),
    );
    r.fixture(
        "geo-flat-cone",
        fixture(
            "geo-flat-cone",
            json!({"kind": "albers", "center": [110, 34], "parallels": [-30, 30], "scale": 0.5}),
        ),
        None,
    )
    .planted()
    .sidecar(json!({"codes": [NO_PROJECTION, "unknown_kind"], "checks": [{"kind": "document.validate"}]}));
    let (torn, bytes) = torn();
    r.fixture("geo-torn-shapes", torn, None)
        .planted()
        .fixture_assets(vec![bytes])
        .sidecar(json!({"codes": [BAD_SHAPES, "unknown_kind"], "checks": [{"kind": "document.validate"}]}));
    let torn = b"a grid torn from its header".to_vec();
    r.fixture(
        "geo-torn-grid",
        gridded(
            "geo-torn-grid",
            json!({"kind": "equirectangular", "center": [110, 34], "scale": 0.5}),
            &torn,
        ),
        None,
    )
    .planted()
    .fixture_assets(vec![torn])
    .sidecar(
        json!({"codes": [BAD_GRID, "unknown_kind"], "checks": [{"kind": "document.validate"}]}),
    );
    let grid = lon_lat_grid();
    r.fixture(
        "geo-far-grid",
        gridded(
            "geo-far-grid",
            json!({"kind": "albers", "center": [110, 34], "parallels": [25, 47], "scale": 0.5}),
            &grid,
        ),
        None,
    )
    .planted()
    .fixture_assets(vec![grid])
    .sidecar(
        json!({"codes": [GRID_CRS, "unknown_kind"], "checks": [{"kind": "document.validate"}]}),
    );
    r.fixture("geo-log-spikes", log_spikes(), None)
        .planted()
        .sidecar(json!({"codes": [HEIGHT_SCALE], "checks": [{"kind": "document.validate"}]}));
}
