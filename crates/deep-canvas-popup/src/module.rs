use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::registry::core_lists::RELATION_CYCLE;
use deep_canvas::registry::fields::{Closure, NOTHING};
use deep_canvas::registry::{Implementation, Manifest, Module, Raised, Range, Registrar, Semver};
use serde_json::{json, Value};

use crate::model::{book, GLUED};

pub const NAME: &str = "popup";
pub const TARGET: &str = "dieline";
pub const READER: &str = "dieline_reader";
pub const NO_CLOSED_FORM: &str = "popup.no_closed_form";

fn manifest() -> Manifest {
    Manifest {
        name: NAME.into(),
        version: Semver {
            major: 1,
            minor: 0,
            patch: 0,
        },
        core: Range::parse("*").expect("a range"),
        depends_on: Default::default(),
        feature: NAME.into(),
        license: "Apache-2.0".into(),
        implements: "popup@1".into(),
        implementation: Implementation::reference(NAME, Semver::parse("1.0.0").expect("a version")),
    }
}

pub fn module() -> Module {
    Module {
        manifest: manifest(),
        register,
    }
}

fn length(name: &'static str, unit: &'static str, default: f64, most: Option<f64>) -> Param {
    Param {
        name,
        ty: ParamType::F32,
        unit,
        default: json!(default),
        min: Some(0.0),
        max: most,
        minor: 0,
        module: "",
        operator: "",
    }
}

fn shaped(name: &'static str, form: &'static str) -> Param {
    Param {
        name,
        ty: ParamType::Json(form),
        unit: "",
        default: Value::Null,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    }
}

fn kind(name: &'static str, params: Vec<Param>) -> Entry {
    Entry {
        family: "",
        name,
        versions: vec![Version {
            major: 1,
            minor: 0,
            params,
        }],
        migrations: Vec::new(),
    }
}

fn spread() -> Entry {
    kind(
        "spread",
        vec![
            shaped("pages", "[left: ID, right: ID]"),
            shaped("size", "[width: mm, height: mm]"),
            length("angle", "deg", 0.0, Some(180.0)),
            length("spine_gap", "mm", crate::model::SPINE_GAP, None),
        ],
    )
}

fn card() -> Entry {
    kind(
        "card",
        vec![
            shaped("outline", "[[x, y]]"),
            shaped("folds", "[{line: [[x, y]], kind: valley | mountain}]"),
            shaped("tabs", "[{path: [[x, y]], to: ID}]"),
            shaped("art", "{front: sha256, back?: sha256 | blank}"),
            shaped("paper", "{caliper: mm}"),
        ],
    )
}

fn refusals(doc: &Value, id: &str, _: &Value) -> Vec<Raised> {
    book(doc)
        .refused
        .into_iter()
        .filter(|r| r.card == id)
        .map(|r| Raised {
            code: if r.loops {
                RELATION_CYCLE
            } else {
                NO_CLOSED_FORM
            },
            severity: "error",
            path: format!("items/{id}/params"),
            what: format!("{id}: {}", r.why),
            fix_ops: None,
        })
        .collect()
}

fn item(id: &str, kind: &str, order: &str, params: Value) -> Value {
    json!({"id": id, "kind": kind, "layer": "kit", "name": id, "order": order, "params": params})
}

fn tent(id: &str, order: &str, pages: [&str; 2]) -> (Value, Value) {
    let tab = |x: f64, to: &str| json!({"path": [[x, 70], [x + 10.0, 70], [x + 10.0, 130], [x, 130]], "to": to});
    let fold = |x: f64, kind: &str| json!({"line": [[x, 70], [x, 130]], "kind": kind});
    let card = item(
        id,
        "card@1",
        order,
        json!({
            "outline": [[90, 70], [230, 70], [230, 130], [90, 130]],
            "folds": [fold(100.0, "valley"), fold(170.0, "mountain"), fold(220.0, "valley")],
            "tabs": [tab(90.0, pages[0]), tab(220.0, pages[1])],
        }),
    );
    let glue = json!({"kind": GLUED, "card": id, "tabs": [
        {"to": pages[0], "line": [[100, 70], [100, 130]]},
        {"to": pages[1], "line": [[220, 70], [220, 130]]},
    ]});
    (card, glue)
}

fn fixture(id: &str, cards: &[(&str, [&str; 2])]) -> Value {
    let mut items = serde_json::Map::new();
    let mut constraints = serde_json::Map::new();
    items.insert(
        "book".into(),
        item(
            "book",
            "spread@1",
            "a0",
            json!({"pages": ["left", "right"], "size": [300, 200], "angle": 90}),
        ),
    );
    for (k, (name, pages)) in cards.iter().enumerate() {
        let (card, glue) = tent(name, &format!("a{}", k + 1), *pages);
        items.insert((*name).into(), card);
        constraints.insert(format!("{name}-glue"), glue);
    }
    json!({"format": 1, "id": id, "profile": "figure", "title": format!("The popup module's fixture {id}"),
        "description": "A spread whose cards the glued constraint poses.", "size": [640, 480],
        "requires": {"modules": {"popup": "^1"}},
        "layers": {"kit": {"writer": "agent-a", "title": "Kit", "order": "a0"}},
        "items": items, "constraints": constraints})
}

fn glued_entry() -> Value {
    let reads = ["spread.angle", "card.flat"];
    let standing = book(&fixture("popup-glued", &[("tent", ["left", "right"])]));
    let folded = standing.spreads.first().filter(|f| !f.cards.is_empty());
    let digest = |angles: &mut dyn Iterator<Item = u32>| {
        let mut poses = std::collections::BTreeMap::new();
        for k in angles {
            let corners = folded.map(|f| f.corners(0, 180.0 * f64::from(k) / 49.0));
            poses.insert(k, corners.unwrap_or_default());
        }
        let bytes: Vec<u8> = poses
            .values()
            .flatten()
            .flatten()
            .flat_map(|x| x.to_bits().to_le_bytes())
            .collect();
        deep_canvas::canon::sha256_hex(&bytes)
    };
    let ops: Vec<usize> = [0.0, 60.0, 180.0]
        .iter()
        .map(|a| folded.map_or(0, |f| f.corners(0, *a).len()))
        .collect();
    let looped = book(&fixture(
        "popup-loop",
        &[("a", ["b", "right"]), ("b", ["a", "right"])],
    ));
    let chain: Vec<&str> = looped
        .refused
        .iter()
        .filter(|r| r.loops)
        .map(|r| r.card.as_str())
        .collect();
    let cycle = match chain.as_slice() {
        [first, ..] if chain.len() >= 2 => {
            json!({"code": RELATION_CYCLE, "chain": chain.iter().chain([first]).collect::<Vec<_>>()})
        }
        _ => json!({"code": null, "chain": []}),
    };
    json!({"reads": reads, "writes": ["card.pose"], "fixture": {
        "read": reads, "order": ["spread.angle", "card.flat", "solve"], "ops": ops,
        "play": digest(&mut (0..50u32)), "seek": digest(&mut (0..50u32).map(|i| (i * 31 + 7) % 50)),
        "cycle": cycle,
    }})
}

fn register(r: &mut Registrar) {
    r.kind(spread(), &[], "")
        .described("two facing pages of a pop-up book, opened to an angle about the spine");
    r.kind(card(), &[], "")
        .described("a die-cut paper piece of a pop-up: its outline, folds, glue tabs and art")
        .closes(
            "folds.kind",
            Closure::closed(
                "determinism",
                "never: a fold bends toward the card's front or away from it",
                NOTHING,
            ),
        )
        .closes(
            "art.back",
            Closure::closed(
                "determinism",
                "a card's back needs something other than an image or nothing",
                "an image of one color, by its sha256",
            ),
        );
    r.rule("spread", refusals);
    r.rule("card", refusals);
    r.entry("constraint@1", GLUED, glued_entry(), "R6");
    r.entry(
        "export.target@1",
        TARGET,
        json!({"writer": NAME, "fidelity": ["export.fidelity"], "reader": READER, "hidden": "left_out"}),
        "R6",
    );
    r.code(
        NO_CLOSED_FORM,
        "A card is glued in a way that is neither a parallel fold nor a V-fold, so no closed form poses it.",
        "Glue the card along two lines parallel to the gutter with one fold between them, or along two lines that meet at one point of the gutter with the fold between them through that point.",
        false,
    );
    r.fixture(
        "popup-tent",
        fixture("popup-tent", &[("tent", ["left", "right"])]),
        None,
    )
    .sidecar(
        json!({"checks": [{"kind": "document.validate"}], "oracles": ["analytic"], "codes": []}),
    );
    r.fixture(
        "popup-one-page",
        fixture("popup-one-page", &[("flap", ["left", "left"])]),
        None,
    )
    .planted()
    .sidecar(json!({"codes": [NO_CLOSED_FORM], "checks": [{"kind": "document.validate"}]}));
}
