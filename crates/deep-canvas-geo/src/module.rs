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
                        "plane | {sphere: {radius: f64}} | {plate: {plate: ID, scale: f64, exaggerate?: f64 | {factor: f64, disclose?: text}}}",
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

fn grid_file(crs: &str) -> Vec<u8> {
    let unit = "class";
    let mut out = b"GEOGRID1".to_vec();
    for v in [1u32, 2, 1, 0] {
        out.extend(v.to_le_bytes());
    }
    for v in [109.0f64, 35.0, 1.0, 1.0] {
        out.extend(v.to_le_bytes());
    }
    out.extend((crs.len() as u32).to_le_bytes());
    out.extend((unit.len() as u32).to_le_bytes());
    out.extend(crs.bytes().chain(unit.bytes()));
    out.resize(out.len().div_ceil(8) * 8, 0);
    out.extend([1u8, 2]);
    out.resize(out.len().div_ceil(8) * 8, 0);
    out.push(0);
    out
}

fn gridded(id: &str, bytes: &[u8], description: &str) -> Value {
    let params =
        json!({"kind": "albers", "center": [110, 34], "parallels": [25, 47], "scale": 0.5});
    let mut doc = fixture(id, params);
    let sha = deep_canvas::canon::sha256_hex(bytes);
    doc["assets"] = json!({"cover": {"sha256": sha, "license": "CC0-1.0"}});
    doc["description"] = json!(description);
    doc["items"]["cities"]["name"] = json!("Cover");
    doc["items"]["cities"]["params"] =
        json!({"mark": "grid", "asset": "cover", "scale": "classes"});
    doc["items"]["classes"] = json!({"id": "classes", "kind": "scale@1", "name": "Classes", "order": "a2",
        "params": {"type": "classes", "breaks": [1.5], "closed": "left", "roles": ["ink", "muted"],
            "missing": {"role": "ground", "label": "No data"}}});
    doc
}

fn log_spikes() -> Value {
    let column = |v: &[f64]| {
        let bytes: Vec<u8> = v.iter().flat_map(|x| x.to_le_bytes()).collect();
        json!({"dtype": "f64", "len": v.len(), "data": deep_canvas::base64::encode(&bytes)})
    };
    let placed = json!({"lon": "lon", "lat": "lat", "scale": "geo"});
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 140, 140],
                "target": [0, 0, 0], "view_width": 200, "near": 0.05, "far": 500}},
        "sun": {"kind": "light.sun@1", "at": {"rot": [-45, 30, 0]},
                "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false}},
        "map": {"kind": "projection@1", "at": {"pos": [0, 0, 0]}, "params": {
                "kind": "equirectangular", "center": [0, 0], "scale": 1,
                "placement": {"sphere": {"radius": 100}}}},
        "people": {"kind": "scale@1", "params": {"type": "log", "domain": [1, 1000], "range": [0, 50], "nice": false}},
        "spikes": {"kind": "marks@1", "params": {"mark": "box", "n": 2, "key": "place",
                "columns": {"place": {"dtype": "str", "len": 2, "data": ["hamlet", "town"]},
                            "lon": column(&[-0.6, 0.6]), "lat": column(&[0.2, -0.2]),
                            "people": column(&[100.0, 1000.0])},
                "encode": {"x": placed, "y": placed},
                "height": {"column": "people", "scale": "people"},
                "paint": {"fill": {"role": "ink"}}}},
    });
    for (i, (id, item)) in (items.as_object_mut().into_iter().flatten()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{i}"));
    }
    json!({"format": 1, "id": "geo-log-spikes", "profile": "figure", "title": "The geo module's fixture geo-log-spikes",
        "description": "Spikes of people per place on a height scale that isn't linear from zero.",
        "size": [640, 480], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "marks2d": "^1", "effects": "^1", "geo": "^1"}},
        "items": items})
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
    let bytes = b"cells torn from their header".to_vec();
    r.fixture(
        "geo-torn-grid",
        gridded("geo-torn-grid", &bytes, "A map whose grid file isn't one."),
        None,
    )
    .planted()
    .fixture_assets(vec![bytes])
    .sidecar(
        json!({"codes": [BAD_GRID, "unknown_kind"], "checks": [{"kind": "document.validate"}]}),
    );
    let bytes = grid_file(crate::grid::LON_LAT);
    let doc = gridded(
        "geo-askew-grid",
        &bytes,
        "A grid in longitude and latitude on a cone's map.",
    );
    r.fixture("geo-askew-grid", doc, None)
        .planted()
        .fixture_assets(vec![bytes])
        .sidecar(
            json!({"codes": [GRID_CRS, "unknown_kind"], "checks": [{"kind": "document.validate"}]}),
        );
    r.fixture("geo-log-spikes", log_spikes(), None)
        .planted()
        .sidecar(json!({"codes": [HEIGHT_SCALE, "unknown_kind"], "checks": [{"kind": "document.validate"}]}));
}
