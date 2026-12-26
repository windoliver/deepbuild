//! #544, #535, #533: a document's logic items as the app and the web player both bake them (#172):
//! baked on an input track over the transport's span, each one's occurrence list written into the
//! form its readers read and its arrays into `arrays`, which the core's column view reads, and each
//! program inlined for the logic module's steps. The core's column view over the form is here
//! too, which a set without logic (#1490) runs as well.

#[cfg(feature = "logic")]
use std::borrow::Cow;
#[cfg(feature = "logic")]
use std::collections::BTreeMap;
#[cfg(feature = "logic")]
use std::rc::Rc;

use deep_canvas::document::Issue;
use deep_canvas::registry::Sealed;
#[cfg(feature = "logic")]
use deep_canvas::schedule::sha256_hex;
#[cfg(feature = "logic")]
use deep_logic::piece::{check_in, History, Piece};
#[cfg(feature = "logic")]
use deep_logic::world::{track_of, Entry, Record, World};
#[cfg(any(feature = "logic", feature = "cells"))]
use serde_json::json;
use serde_json::{Map, Value};

/// A refusal of the logic module as the revision's issue, on the item it names.
#[cfg(feature = "logic")]
pub fn refused(r: Value) -> Issue {
    let item = r
        .get("item")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let what = "the logic module refuses this logic item";
    if item.is_empty() {
        Issue::envelope("logic_refused", String::new(), r, what)
    } else {
        Issue::error(
            "logic_refused",
            &item,
            format!("items/{item}/params"),
            r,
            what,
        )
    }
}

/// Each `logic@1` item's program, read by `read` by its hash and inlined as `params.wasm`
/// (base64), which the logic module's steps run (#533). A program `read` doesn't hold stays out,
/// and the logic module's step names it `asset_missing`.
#[cfg(feature = "logic")]
pub fn inline_programs(form: &mut Value, read: &dyn Fn(&str) -> Option<Vec<u8>>) {
    #[cfg(feature = "scene3d")]
    let shaded = if crate::shade::asked(form) {
        crate::shade::drawn_assets(form)
    } else {
        Vec::new()
    };
    #[cfg(not(feature = "scene3d"))]
    let shaded = Vec::new();
    if let Cow::Owned(held) = crate::cast::with_meshes(form, read) {
        *form = held;
    }
    let Some(items) = form.get_mut("items").and_then(Value::as_object_mut) else {
        return;
    };
    for item in items
        .values_mut()
        .filter(|i| i["kind"] == deep_logic::module::INTERFACE)
    {
        let sha = item
            .pointer("/params/program")
            .and_then(Value::as_str)
            .unwrap_or("");
        let Some(bytes) = (sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_hexdigit()))
            .then(|| read(sha))
            .flatten()
        else {
            continue;
        };
        if let Some(params) = item.get_mut("params").and_then(Value::as_object_mut) {
            params.insert(
                "wasm".into(),
                Value::String(deep_canvas::base64::encode(&bytes)),
            );
        }
    }
    // #192: each logic item's data assets and linked libraries by their hash, with the pinned
    // packs' libraries the hub listed, which the logic module's steps read as a piece's assets;
    // #211: and its world's init pages, an asset or a provider's output by hash.
    let shas: Vec<String> = items
        .values()
        .filter(|i| i["kind"] == deep_logic::module::INTERFACE)
        .flat_map(|i| {
            let assets = i
                .pointer("/params/assets")
                .and_then(Value::as_array)
                .cloned();
            let links = i
                .pointer("/params/links")
                .and_then(Value::as_array)
                .cloned();
            let links = links.into_iter().flatten().map(|l| l["asset"].clone());
            let init = i
                .pointer("/params/pages/init")
                .map(|v| match v.get("asset") {
                    Some(a) => a.clone(),
                    None => v.clone(),
                });
            assets
                .into_iter()
                .flatten()
                .chain(links)
                .chain(init)
                .chain(
                    i["params"]["live"]
                        .as_object()
                        .into_iter()
                        .flatten()
                        .map(|(_, t)| t["fallback"].clone()),
                )
                .chain(
                    ["/params/roads/roads", "/params/roads/transit/tracks"]
                        .iter()
                        .filter_map(|lines| i.pointer(lines).cloned()),
                )
                .collect::<Vec<_>>()
        })
        .filter_map(|v| v.as_str().map(str::to_string))
        .chain(shaded)
        .collect();
    let inlined: serde_json::Map<String, Value> = shas
        .into_iter()
        .filter_map(|sha| {
            Some((
                sha.clone(),
                Value::String(deep_canvas::base64::encode(&read(&sha)?)),
            ))
        })
        .collect();
    if !inlined.is_empty() {
        form["inlined"] = Value::Object(inlined);
    }
}

/// Mark set columns that read a column source, resolved and narrowed by the core's column
/// view at `t` (#397), and those that read a logic array, baked for every frame (#535); and
/// scene3d's readers of logic arrays, checked (#537).
pub fn column_view(sealed: &Sealed, form: &mut Value, t: i64) -> Vec<Issue> {
    let entries = sealed.registry(deep_canvas::columns::REGISTRY);
    let entries = entries.map_or(&[][..], |r| r.entries.as_slice());
    let mut issues = Vec::new();
    #[cfg(feature = "scene3d")]
    {
        issues.extend(deep_canvas_scene3d::arrays::check(form, entries));
        issues.extend(deep_canvas_scene3d::tints::check(form));
        // #3036: a plate's tracks, checked as a frame refuses them.
        issues.extend(deep_canvas_scene3d::tracks::check(form));
    }
    issues.extend(deep_canvas::columns::view(form, entries, t));
    // #538: the logic grid, keyed copy and flip by array, each through the same view.
    #[cfg(feature = "cells")]
    {
        issues.extend(deep_canvas_cells::logic_grid::check(form, entries));
        issues.extend(grid_glyphs(form));
    }
    issues.extend(readers(form, entries));
    // #269: each grid image's grid, and every cell of it past its roles.
    issues.extend(deep_canvas_marks::grid_image::check(form, entries));
    // #297: entry texts' controls and players, and their fit.
    if let Some(map) = form.as_object() {
        issues.extend(deep_canvas_marks::entries::check_issues(map));
    }
    if issues.iter().all(|i| i.code != "module_missing") {
        let locale = form
            .get("locale")
            .and_then(Value::as_str)
            .unwrap_or("en")
            .to_string();
        issues.extend(raised_at(form, None, &locale));
    }
    issues
}

// A play that waits runs on the clock past the transport's span, the answers it takes
// arriving there: the bake reaches as far as the last entry's clock past the span (#1040).
#[cfg(feature = "logic")]
pub fn reach(form: &Value, track: &[Value]) -> i64 {
    let span = deep_canvas_media::doc::time(form, form.pointer("/transport/span"))
        .unwrap_or(0)
        .max(0);
    let given = |e: &&Value| e.get("present").is_none() && e.get("read").is_none();
    let last = track.iter().filter(given).filter_map(|e| e["t"].as_i64());
    let last = last.max().unwrap_or(0);
    if last > span {
        span + last
    } else {
        span
    }
}

/// Each logic item of `piece` (`form`'s, checked) stepped on `track` over the transport's span,
/// and its rows written to `occurrences.<logic ID>.occurrences`:
/// `{t, step, kind, a, b}` and its declared fields by name, as Spawn and motion read a row.
#[cfg(feature = "logic")]
pub fn inline_logic(
    form: &mut Value,
    piece: Option<Piece>,
    track: &[Value],
    drops_last_range: bool,
    planted: deep_logic::Planted,
) -> Result<BTreeMap<String, Vec<Value>>, Box<Issue>> {
    let Some(piece) = piece else {
        return Ok(BTreeMap::new());
    };
    let spelled = piece_json(form)
        .map(|p| deep_canvas::schedule::canonical(&p))
        .unwrap_or_default();
    let parsed = |entries: Vec<&Value>| {
        let each = entries.into_iter().map(deep_logic::track::entries);
        each.collect::<Option<Vec<_>>>()
            .map(|all| all.concat())
            .ok_or_else(|| {
                Box::new(refused(
                    json!({"code": "bad_input", "what": "track: each entry is {t, control, value}"}),
                ))
            })
    };
    let given = track.iter().filter(|e| e.get("present").is_none());
    let (reads, given): (Vec<_>, Vec<_>) = given.partition(|e| e.get("read").is_some());
    let mut entries: Vec<Entry> = parsed(given)?;
    let track_json = entries.iter().map(Entry::to_json);
    let track_json = Value::Array(track_json.chain(reads.iter().copied().cloned()).collect());
    let track_json = track_json.to_string();
    let reach = reach(form, track);
    entries.extend(parsed(reads)?);
    let steps = piece
        .items
        .iter()
        .map(|i| (reach + i.step - 1) / i.step.max(1))
        .max()
        .unwrap_or(0);
    let piece = Rc::new(piece);
    let mut rec = Record::default();
    let mut world = World::new(
        piece.clone(),
        track_of(&entries),
        false,
        planted,
        &mut rec,
        None,
    )
    .map_err(refused)?;
    world.run(steps, &mut rec, &mut |_, _| {});
    // #860: what draws reads the current branch: no rewind, and none of the entries one closed.
    if let Some(list) = form.get_mut("track").and_then(Value::as_array_mut) {
        let off: Vec<(i64, &str, u32)> = world
            .branches
            .off
            .iter()
            .map(|e| (e.t, e.control.as_str(), e.seq))
            .collect();
        list.retain(|e| {
            let at = (
                e["t"].as_i64().unwrap_or(0),
                e["control"].as_str().unwrap_or(""),
            );
            let seq = e["seq"].as_u64().unwrap_or(0) as u32;
            e.get("rewind").is_none() && !off.contains(&(at.0, at.1, seq))
        });
    }
    let Some(doc) = form.as_object_mut() else {
        return Ok(BTreeMap::new());
    };
    // And for a host whose own track the form takes later, the entries closed; for the canvas's
    // logic module, which steps the current branch afresh, the seen values it carries in.
    let b = &world.branches;
    if b.off.is_empty() && b.carry.is_empty() {
        doc.remove("branch");
    } else {
        let off: Vec<Value> = b
            .off
            .iter()
            .map(|e| json!([e.t, e.control, e.seq]))
            .collect();
        doc.insert(
            "branch".into(),
            json!({"off": off, "carry": b.carry_json()}),
        );
    }
    let lists = doc.entry("occurrences").or_insert_with(|| json!({}));
    for (id, rows) in rec.occurrences(&piece) {
        let flat: Vec<Value> = rows
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_object)
            .map(|r| {
                let mut out: Map<String, Value> = r
                    .iter()
                    .filter(|(k, _)| *k != "fields")
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect();
                out.extend(
                    r.get("fields")
                        .and_then(Value::as_object)
                        .cloned()
                        .unwrap_or_default(),
                );
                Value::Object(out)
            })
            .collect();
        lists[format!("{id}.occurrences")] = Value::Array(flat);
    }
    // #535: the same bake's arrays, each step's changes with the ranges the logic module hands
    // the core's column view, as the drawn form's `arrays`.
    let mut arrays = rec.arrays(&piece);
    if drops_last_range {
        // The planted hand-over: each step's last changed range never reaches the view.
        for steps in arrays
            .values_mut()
            .filter_map(|a| a["steps"].as_array_mut())
        {
            for s in steps {
                if let Some(c) = s["changed"].as_array_mut() {
                    c.pop();
                }
            }
        }
    }
    // #538: each item's comparisons after its steps, on its first array, for `frames`' timings.
    let mut compares = BTreeMap::new();
    for (id, list) in &rec.compares {
        let Some(i) = piece.items.iter().position(|i| &i.id == id) else {
            continue;
        };
        let first = piece.items[i]
            .writes
            .first()
            .map(|w| format!("{id}.{}", w.name));
        if let Some(a) = first.and_then(|f| arrays.get_mut(&f)) {
            let ran = sha256_hex(
                &[
                    spelled.as_slice(),
                    piece.items[i].hash.as_bytes(),
                    track_json.as_bytes(),
                ]
                .concat(),
            );
            let of = sha256_hex(format!("{id} {ran} {steps}").as_bytes());
            a["compares"] = json!(of);
            let list = list.iter().map(|(k, bytes, ms)| json!([k, bytes, ms]));
            compares.insert(of, list.collect());
        }
    }
    // #1918: beside the readings of the worlds the document lists.
    if let Some(all) = doc
        .entry("arrays")
        .or_insert_with(|| json!({}))
        .as_object_mut()
    {
        all.extend(arrays);
    }
    gate_fog(doc);
    Ok(compares)
}

/// #552: the occurrences this copy's player doesn't see (its `match.me`, 1 for a piece played
/// alone), taken out of every gated list; the planted burst that ignores the gate still reads
/// them, from `fogged`.
#[cfg(feature = "logic")]
fn gate_fog(doc: &mut serde_json::Map<String, Value>) {
    let Some(Value::Object(lists)) = doc.get_mut("occurrences") else {
        return;
    };
    let mut lists = std::mem::take(lists);
    let arrays = doc.get("arrays").and_then(Value::as_object);
    let fogged = match (doc.get("items"), arrays) {
        (Some(items), Some(arrays)) => {
            let me = doc.get("match.me").unwrap_or(&Value::Null);
            deep_logic::fog::gate(items, arrays, &mut lists, me)
        }
        _ => serde_json::Map::new(),
    };
    doc["occurrences"] = Value::Object(lists);
    if !fogged.is_empty() {
        doc.insert("fogged".into(), Value::Object(fogged));
    }
}

/// `form`'s logic items as one piece with its seed and controls, checked by the logic module,
/// each program read by `read`, with the between-step services this build binds
/// answering on `form`'s worlds and the core input track `track` (#213); none when it has no
/// logic item.
#[cfg(feature = "logic")]
pub fn logic_piece(
    sealed: &Sealed,
    form: &Value,
    track: &[Value],
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    cast_late: bool,
) -> Result<Option<Piece>, Box<Issue>> {
    logic_piece_with(
        sealed,
        form,
        track,
        read,
        cast_late,
        &Default::default(),
        None,
    )
}

/// As `logic_piece`, checked with `planted`'s twins (#551: a page tracker a match's ring plants).
#[cfg(feature = "logic")]
pub fn logic_piece_with(
    sealed: &Sealed,
    form: &Value,
    track: &[Value],
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    cast_late: bool,
    planted: &deep_logic::Planted,
    shade: Option<&str>,
) -> Result<Option<Piece>, Box<Issue>> {
    let Some(mut piece) = piece_json(form) else {
        return Ok(None);
    };
    // #194: each fired input's number fields, from the world that declares it.
    crate::fires::expand(form, &mut piece)?;
    let piece = check_in(
        &piece,
        planted,
        &mut History::new(),
        read,
        &crate::cast::services(
            sealed,
            form,
            track,
            cast_late,
            planted.query_sync_reads_live,
            read,
            shade,
        ),
    )
    .map_err(|r| refused(r.0))?;
    Ok(Some(piece))
}

/// `form`'s logic items as one piece, as the logic module checks one: its seed, controls and
/// items; none when it has no logic item.
#[cfg(feature = "logic")]
pub fn piece_json(form: &Value) -> Option<Value> {
    // Without the program the hub inlined as `wasm` for the module's steps (#533): the check
    // reads it from the store by `program`.
    deep_logic::play::piece_of(form)
}

/// #538: each array a text's lookup or a group's flip names, resolved through the core's view:
/// `module_missing` naming logic in a build without it, `ref_unresolved` where nothing writes
/// it. A path with a `/` is a template's slot, not an array.
fn readers(form: &Value, entries: &[deep_canvas::registry::lists::SealedEntry]) -> Vec<Issue> {
    let worlds = form.get("worlds").unwrap_or(&Value::Null);
    let mut out = Vec::new();
    for (id, item) in form
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let mut paths: Vec<(String, String)> = Vec::new();
        if let Some(a) = item.pointer("/params/flip/array").and_then(Value::as_str) {
            paths.push(("flip/array".into(), a.into()));
        }
        // #297: an entry text's player read from a logic array.
        if let Some(Ok(e)) = item
            .pointer("/params/text")
            .filter(|t| deep_canvas_marks::entries::is_entry(t))
            .map(deep_canvas_marks::entries::spec)
        {
            if let deep_canvas_marks::entries::Player::Path(p) = e.player {
                paths.push(("text/player".into(), p.into()));
            }
        }
        for (field, v) in deep_canvas_marks::copy::lookups_of(item) {
            let Ok(l) = deep_canvas_marks::copy::lookup(&v) else {
                continue;
            };
            paths.push((field.clone(), l.key.into()));
            for a in &l.args {
                let p = match a {
                    deep_canvas_marks::copy::Arg::Number { path, .. } => path,
                    deep_canvas_marks::copy::Arg::Lookup { key, .. } => key,
                };
                paths.push((field.clone(), p.to_string()));
            }
        }
        for (field, path) in paths.into_iter().filter(|(_, p)| !p.contains('/')) {
            let Some((name, _)) = deep_canvas::columns::element_path(&path) else {
                continue;
            };
            let at = format!("items/{id}/params/{field}");
            if let Err(issue) =
                deep_canvas::columns::source((&form["arrays"], worlds), entries, id, &at, name)
            {
                out.push(*issue);
            }
        }
    }
    out
}

/// #538: each grapheme a logic grid lists that the face it draws in can't draw: a grid draws
/// every row in the mono role's face, so a glyph that face lacks is refused at check, naming it.
#[cfg(feature = "cells")]
fn grid_glyphs(form: &Value) -> Vec<Issue> {
    let mut shaper: Option<deep_text::Shaper> = None;
    let mut out = Vec::new();
    for (id, item) in form
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if item["kind"] != "cells@1" {
            continue;
        }
        let Ok(Some(spec)) = deep_canvas_cells::logic_grid::spec(&item["params"]) else {
            continue;
        };
        let shaper = shaper.get_or_insert_with(deep_text::Shaper::new);
        for (i, g) in spec.glyphs.iter().enumerate() {
            let run = deep_text::Spec {
                family: deep_text::Role::Mono.family(),
                ..deep_text::Spec::label(g)
            };
            if shaper.missing(&run, g).is_empty() {
                continue;
            }
            out.push(Issue::error(
                "text.glyph_missing",
                id,
                format!("items/{id}/params/grid/glyphs/{i}"),
                json!({"item": id, "grapheme": g}),
                &format!("the grid's face draws no `{g}`; a logic grid never draws a glyph its fonts lack"),
            ));
        }
    }
    out
}

/// #538: the issues the cell grid, keyed copy and flip by array raise over `form`'s baked arrays:
/// every one at check (`t` none), or those beginning at the step of a frame at `t` in `locale`.
pub fn raised_at(form: &Value, t: Option<i64>, locale: &str) -> Vec<Issue> {
    let empty = Map::new();
    let map = form.as_object().unwrap_or(&empty);
    #[cfg(feature = "cells")]
    let mut out = t.map_or_else(Vec::new, |t| {
        deep_canvas_cells::logic_grid::raised_at(form, t)
    });
    #[cfg(not(feature = "cells"))]
    let mut out = Vec::new();
    if let Some(t) = t {
        out.extend(deep_canvas_marks::grid_image::raised_at(form, t));
    }
    out.extend(deep_canvas_motion::held::unmapped(form, t));
    out.extend(deep_canvas_motion::remap::raised(form, t));
    out.extend(deep_canvas_marks::copy::raised_at(map, t, locale));
    out.extend(deep_canvas_marks::copy::column_missing(map, t, locale));
    out.extend(deep_canvas_marks::entries::raised_at(map, t));
    out
}

#[cfg(all(test, feature = "logic"))]
mod tests {
    use super::reach;
    use serde_json::json;

    #[test]
    fn the_bake_reaches_past_the_span_for_an_answer_and_not_for_a_reading() {
        let form = json!({"transport": {"span": 1_000, "frame_rate": [60, 1]}});
        let answer = json!({"t": 1_500, "control": "go", "value": 1});
        let reading = json!({"t": 9_000, "read": "ball", "step": 10, "width": 1, "values": ""});
        let shown = json!({"t": 9_000, "present": 1});
        assert_eq!(reach(&form, &[]), 1_000);
        assert_eq!(reach(&form, std::slice::from_ref(&answer)), 2_500);
        assert_eq!(reach(&form, &[answer, reading, shown]), 2_500);
    }
}
