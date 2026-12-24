//! #535 (canvas primitives: Mark set: logic columns): the data module's operator that maps each
//! mark-set column, and `alive`, reading an array the core's column view baked, at a frame's t,
//! from the session's frame before by the ranges the steps since handed over, as edits on the
//! set's fields; and #535's planted programs.

use std::collections::BTreeMap;

use deep_canvas::columns::{array_of, data_of, hidden_rows, map, match_me, unseen_rows, Mapped};
use deep_canvas::registry::Registrar;
use deep_canvas::schedule::core_ops::{Datum, Edit, Edits};
use deep_canvas::schedule::{OpError, Val, View};
use serde_json::{json, Value};

/// The data module's `columns` operator, its contribution to the core's fields and its mapping.
pub(crate) fn register(r: &mut Registrar) {
    r.contribution(
        "data.columns",
        "fields",
        "item",
        "geometry",
        "items",
        "core.fields",
    );
    r.private_array("data.mapped", "mapped", "item", "geometry", "items");
    r.operator(
        "columns",
        "items",
        &["self", "t", "refs"],
        &["data.columns", "data.mapped"],
    )
    .applies(reads_array)
    .run(columns);
    // #269: each grid image's grid, mapped as the columns are.
    crate::grid_image::register(r);
}

/// #2363: `points` with a column read from a baked array at frame zero, and a follower on a
/// vector field's stream, so `columns`, `vector_field` and `follow_stream` have nodes.
pub(crate) fn fixture(r: &mut Registrar, mut columns: Value) {
    let values = &mut columns["items"]["dots"]["params"]["columns"]["v"];
    values["type"] = json!("f64");
    values["count"] = json!(2);
    values["every"] = json!(705_600_000);
    values["steps"] = json!([
        {"step": 0, "changed": [[0, 2]], "values": [[0, [2.0, 5.0]]]},
        {"step": 1, "changed": [[0, 1]], "values": [[0, [3.0]]]},
    ]);
    columns["transport"] = json!({"span": "1s"});
    columns["items"]["swirl"] = json!({"id": "swirl", "kind": "vector_field@1", "name": "Swirl", "order": "a3",
        "params": {"fn": {"x": "-y", "y": "x"},
                   "streams": {"starts": [[1, 0]], "step": 0.1, "time": 1}}});
    columns["items"]["follower"] = json!({"id": "follower", "kind": "circle@1", "name": "Follower", "order": "a4",
        "params": {"center": [0, 0], "r": 4}});
    columns["constraints"] = json!({"follow": {"owner": "follower", "kind": "follow_stream",
        "vector_field": "swirl", "from": [1, 0]}});
    r.fixture("columns", columns, None).sidecar(json!({
        "checks": [{"kind": "document.validate"}], "oracles": ["analytic"], "codes": ["unknown_kind"],
    }));
}

/// The data module's planted narrowing that wraps a value into its column's range.
pub const NARROWING_WRAPS: &str = "narrowing_wraps";
/// The data module's planted mapping that keeps its rows across a seek back.
pub const KEEPS_ROWS_ACROSS_SEEK: &str = "keeps_rows_across_seek";
/// #503's planted mapping: a spectrum's bands, on a frame right after the frame one frame before
/// it, read that earlier frame's row, so playing lags seeking by a row.
pub const SPECTRUM_ROW_LATE: &str = "spectrum_plays_a_row_late";
/// #535's planted programs, each reachable only through a proof surface: the data module's two
/// here, and deep-show's hand-over, index of dead rows and renderer turning rows about a corner;
/// and #503's spectrum read a row late.
pub const PLANTED: [&str; 6] = [
    "hand_over_drops_last_range",
    NARROWING_WRAPS,
    "dead_rows_hidden_from_drawing_only",
    KEEPS_ROWS_ACROSS_SEEK,
    "turns_about_corner",
    SPECTRUM_ROW_LATE,
];

/// A mark set whose columns, `alive` or `seen` read an array, which the column view baked.
fn reads_array(doc: &Value, _: &str, item: &Value) -> bool {
    !readers(doc, &item["params"]).is_empty()
}

fn readers<'a>(doc: &'a Value, params: &'a Value) -> Vec<(Vec<String>, &'a Value, &'a Value)> {
    let columns = params["columns"].as_object().into_iter().flatten();
    columns
        .map(|(name, c)| (vec!["columns", name.as_str()], c))
        .chain(["alive", "seen"].map(|k| (vec![k], &params[k])))
        .filter_map(|(path, column)| {
            let array = array_of(doc.get("arrays"), column)?;
            let path = ["params"].into_iter().chain(path).map(str::to_string);
            Some((path.collect(), column, array))
        })
        .collect()
}

/// The set's array columns at t (`data.columns`), each as its values and hidden rows, and their
/// mappings (`data.mapped`), from the session's last frame unless t is before it.
fn columns(v: &mut View<'_>) -> Result<(), OpError> {
    let t = v.t()?;
    let item = v.item()?;
    let last = v.last_of_same_arrays("data.mapped");
    let last = last
        .as_ref()
        .and_then(|l| l.as_typed::<BTreeMap<String, Mapped>>());
    let planted = v.planted();
    let wraps = planted == Some(NARROWING_WRAPS);
    let p = &item["params"];
    // #552: this copy's player, which the core's column view stamps on the set's `seen` column
    // from the form's `match.me`: the set's content key holds it, so each player's frames cache
    // apart.
    let me = match_me(&p["seen"]["me"]);
    let mut edits = Vec::new();
    let mut mapped = BTreeMap::new();
    for (path, column, array) in readers(v.document()?, p) {
        let key = path.join("/");
        let before = last.as_ref().and_then(|l| l.get(&key)).map(|m| {
            let mut m = m.clone();
            if planted == Some(KEEPS_ROWS_ACROSS_SEEK) {
                // The planted mapping: a seek back keeps the rows the later frame mapped.
                m.step = m
                    .step
                    .min(t.div_euclid(column["every"].as_i64().unwrap_or(1).max(1)));
            }
            m
        });
        let every = column["every"].as_i64().unwrap_or(1).max(1);
        let late = planted == Some(SPECTRUM_ROW_LATE)
            && column["array"]
                .as_str()
                .is_some_and(|a| a.starts_with("spectrum."))
            && before
                .as_ref()
                .is_some_and(|b| b.step == t.div_euclid(every) - 1);
        // The planted mapping: a frame right after the frame before it reads that frame's row.
        let read = if late {
            map(column, array, t - every, None, wraps).map(|mut m| {
                m.step += 1;
                m
            })
        } else {
            map(column, array, t, before.as_ref(), wraps)
        };
        let Some(m) = read else {
            continue;
        };
        let at = |leaf: &str| [path.clone(), vec![leaf.to_string()]].concat();
        let leaf = path.last().map(String::as_str);
        let hide = match leaf {
            Some("seen") => unseen_rows(&m, me),
            _ => hidden_rows(&m, leaf == Some("alive")),
        };
        edits.push(Edit {
            add: false,
            path: at("data"),
            value: Datum::Text(data_of(&m)),
        });
        edits.push(Edit {
            add: false,
            path: at("hide"),
            value: Datum::Nums(hide.into_iter().map(|r| r as f64).collect()),
        });
        mapped.insert(key, m);
    }
    v.write("data.columns", Val::typed(Edits(edits)))?;
    v.write("data.mapped", Val::typed(mapped))
}

#[cfg(test)]
mod tests {
    use deep_canvas::registry::{BuildSet, Registry};
    use deep_canvas::schedule::{default_view, Options, Scheduler, Session};

    use super::*;
    use crate::modules::{data, look, marks2d, text, tokens};

    const SECOND: i64 = 705_600_000;

    fn piece(array: &str, a: [f64; 2]) -> Value {
        let baked = |v: [f64; 2]| {
            json!({"type": "f64", "count": 2, "every": SECOND, "linear": false,
                "steps": [{"step": 0, "changed": [[0, 2]], "values": [[0, v]]}]})
        };
        json!({"format": 1, "profile": "film", "title": "P", "description": "d", "size": [40, 20],
            "layers": {"main": {"writer": "agent:t", "title": "Main", "order": "a0"}},
            "items": {"dots": {"id": "dots", "kind": "marks@1", "layer": "main", "name": "Dots", "order": "a0",
                "params": {"mark": "dot", "columns": {"v": {"array": array, "type": "f64", "count": 2,
                    "every": SECOND, "linear": false}}}}},
            "arrays": {"p.a": baked(a), "p.b": baked([8.0, 9.0])}})
    }

    #[test]
    fn a_replaced_array_shows_its_own_rows_at_the_same_time_and_later() {
        let mut registry = Registry::new(BuildSet::R1);
        for module in [text(), look(), data(), marks2d()] {
            registry = registry.with(module);
        }
        let sealed = registry.seal().expect("seals");
        let mut s = Scheduler::new(&sealed, Options::default());
        let mut session = Session::new(0, tokens(&Default::default()));
        let mut rows = |doc: &Value, second: i64| {
            session.load(&mut s, doc);
            session.frame(&mut s, second * SECOND, &default_view(doc));
            let mapped = session.value(&s, "data.mapped", Some("dots"));
            let mapped = mapped.expect("the set's mappings");
            let columns = mapped.as_typed::<BTreeMap<String, Mapped>>();
            columns.expect("typed")["params/columns/v"].values.clone()
        };
        assert_eq!(rows(&piece("p.a", [2.0, 5.0]), 5), [2.0, 5.0]);
        assert_eq!(rows(&piece("p.a", [3.0, 6.0]), 5), [3.0, 6.0]);
        assert_eq!(rows(&piece("p.a", [4.0, 7.0]), 6), [4.0, 7.0]);
        assert_eq!(rows(&piece("p.b", [4.0, 7.0]), 6), [8.0, 9.0]);
    }
}
