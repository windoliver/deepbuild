//! Issue #495: effects that read other times without history (canvas primitives: Frame and group:
//! flip, echo). A group's flip holds one child at a time, and its echo draws copies of its
//! children evaluated at t − k × lag through the same pure evaluation as the frame, so a seek
//! draws exactly what a play does and nothing is kept between frames.

use deep_canvas::document::entries_in;
use serde_json::{json, Map, Value};

use crate::doc::{time_of, Ctx, Refused};
use crate::other_times::FURTHEST;

/// Most copies an echo draws.
const COPIES: u64 = 16;

const DEEPEST: usize = 3;

/// #538: refuses a flip whose array isn't `<logic>.<name>[index]` or whose map isn't value →
/// child ID. Whether the build fills the array and the document writes it is the host's column
/// view's to say (`module_missing`, `ref_unresolved`), never this module's: it reads the array
/// through the core's view and doesn't depend on the logic module.
pub(crate) fn check(doc: &Map<String, Value>) -> Result<(), Refused> {
    for (id, item) in entries_in(doc.get("items")) {
        let Some(flip) = item
            .pointer("/params/flip")
            .filter(|f| f.get("array").is_some())
        else {
            continue;
        };
        let at = format!("items/{id}/params/flip");
        let path = flip["array"]
            .as_str()
            .and_then(deep_canvas::columns::element_path);
        if path.is_none() {
            return Err(Refused::new("ref_unresolved", format!("{at}/array")));
        }
        let map = flip.get("map").and_then(Value::as_object);
        if map.is_none_or(|m| m.values().any(|c| !c.is_string())) {
            return Err(Refused::new("out_of_range", format!("{at}/map")));
        }
    }
    Ok(())
}

/// #538: the child a value of a flip's array names in its `map`; `None` where the map lacks it.
fn mapped_child(flip: &Value, value: f64) -> Option<&str> {
    let key = (value.fract() == 0.0 && value.is_finite()).then(|| format!("{}", value as i64))?;
    flip.get("map")?.get(&key)?.as_str()
}

/// #538: each flip of `doc` whose array a step leaves on a value its map lacks, as
/// `flip.unmapped {value, array, step}`, at the step each such value begins: every one at check
/// (`at` none), or those beginning at the step of a frame at `at` (flicks). Read from the baked
/// `arrays`, so a seek raises what a play does.
pub fn unmapped(doc: &Value, at: Option<i64>) -> Vec<deep_canvas::document::Issue> {
    let mut out = Vec::new();
    for (id, item) in entries_in(doc.get("items")) {
        let Some(flip) = item
            .pointer("/params/flip")
            .filter(|f| f.get("array").is_some())
        else {
            continue;
        };
        let Some(path) = flip["array"].as_str() else {
            continue;
        };
        let Some((form, index)) = deep_canvas::columns::element_path(path) else {
            continue;
        };
        let Some(array) = doc.pointer("/arrays").and_then(|a| a.get(form)) else {
            continue;
        };
        let frame_step = at.map(|t| t.div_euclid(array["every"].as_i64().unwrap_or(1).max(1)));
        let mut was_mapped = true;
        for (step, value) in deep_canvas::columns::element_steps(array, index) {
            let mapped = mapped_child(flip, value).is_some();
            if !mapped && was_mapped && frame_step.is_none_or(|k| k == step) {
                out.push(deep_canvas::document::Issue {
                    severity: "warning",
                    ..deep_canvas::document::Issue::error(
                        "flip.unmapped",
                        id,
                        format!("items/{id}/params/flip/array"),
                        json!({"value": value, "array": path, "step": step}),
                        "the flip's array holds a value its map lacks; the group shows no child while it lasts",
                    )
                });
            }
            was_mapped = mapped;
        }
    }
    out
}

/// Whether an item draws once, at t, and never in an echo's copies: a status color, a bound value
/// or a number (Frame and group: echo).
pub(crate) fn draws_once(doc: &Map<String, Value>, id: &str, item: &Value) -> bool {
    let own = format!("items/{id}/");
    let targets = |key: &str| {
        entries_in(doc.get(key)).any(|(_, b)| {
            b.get("target")
                .and_then(Value::as_str)
                .is_some_and(|t| t.starts_with(&own))
        })
    };
    targets("status_bindings")
        || targets("bound_values")
        || item.pointer("/params/text/counter").is_some()
        || item.pointer("/params/template").is_some()
}

fn of_group<'a>(item: &'a Value, name: &str) -> Option<&'a Value> {
    let held = item.get("params")?.get(name);
    held.filter(|held| !held.is_null() && item["kind"] == "group@1")
}

pub(crate) type Turns = Vec<(i64, Option<String>)>;

pub(crate) fn turns(doc: &Map<String, Value>, group: &Value, ctx: &Ctx) -> Option<Turns> {
    let flip = of_group(group, "flip")?;
    let named = |v: Option<&Value>| {
        let child = v.and_then(Value::as_str).filter(|child| *child != "none");
        child.map(str::to_string)
    };
    let mut turns: Turns = if let Some(keys) = flip.get("keys").and_then(Value::as_array) {
        let turn = |k: &Value| Some((time_of(k.get("t"), ctx, "").ok()?, named(k.get("show"))));
        keys.iter().filter_map(turn).collect()
    } else {
        let list = flip.get("from")?.get("list")?.as_str()?;
        let list = list.strip_prefix("markers.")?;
        let map = flip.get("map")?.as_object()?;
        let turn = |(id, m): (&String, &Value)| {
            let value = m.get("payload")?.get("value")?.as_str()?;
            Some((ctx.markers.get(id)?.0, named(map.get(value))))
        };
        let listed = entries_in(doc.get("markers")).filter(|(_, m)| m["kind"] == *list);
        listed.filter_map(turn).collect()
    };
    turns.sort_by_key(|(at, _)| *at);
    Some(turns)
}

pub(crate) fn shown(turns: &Turns, t: i64) -> Option<&str> {
    let turned = turns.partition_point(|(at, _)| *at <= t);
    turns[..turned].last()?.1.as_deref()
}

pub(crate) fn turns_by_time(group: &Value) -> bool {
    let flip = of_group(group, "flip");
    flip.is_some_and(|f| f.get("keys").is_some() || f.get("from").is_some())
}

fn group_of<'a>(doc: &'a Map<String, Value>, item: &Value) -> Option<&'a Value> {
    doc.get("items")?.get(item.get("parent")?.as_str()?)
}

pub(crate) fn turned(doc: &Map<String, Value>, item: &Value) -> bool {
    group_of(doc, item).is_some_and(turns_by_time)
}

pub(crate) fn turned_by_array(
    doc: &Map<String, Value>,
    (id, item): (&str, &Value),
    t: i64,
) -> bool {
    let flip = array_flip_of(doc, item);
    flip.is_some_and(|flip| child_by_array(doc, flip, t) != Some(id))
}

pub(crate) fn echoes(group: &Value) -> bool {
    of_group(group, "echo").is_some()
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Echo {
    pub(crate) copies: i64,
    pub(crate) lag: i64,
    decay: f64,
    blend: Option<&'static str>,
    top: bool,
    around: i64,
}

impl Echo {
    pub(crate) fn of(group: &Value, around: usize, ctx: &Ctx) -> Option<Echo> {
        let echo = of_group(group, "echo")?;
        let copies = echo.get("copies").and_then(Value::as_u64).unwrap_or(0);
        let copies = if around < DEEPEST { copies } else { 0 };
        let lag = echo.get("lag").cloned().unwrap_or(json!("1f"));
        let ahead = lag.as_str().and_then(|lag| lag.strip_prefix('-'));
        let span = ahead.map_or_else(|| lag.clone(), Value::from);
        let span = time_of(Some(&span), ctx, "").unwrap_or(0);
        let span = span.min(FURTHEST / COPIES as i64);
        let decay = echo.get("decay").and_then(Value::as_f64).unwrap_or(0.5);
        Some(Echo {
            copies: copies.min(COPIES) as i64,
            lag: if ahead.is_some() { -span } else { span },
            decay: decay.clamp(0.0, 1.0),
            blend: match echo.get("mode").and_then(Value::as_str) {
                Some("add") => Some("add"),
                Some("max") => Some("lighten"),
                Some("screen") => Some("screen"),
                Some("difference") => Some("difference"),
                _ => None,
            },
            top: echo.get("newest").and_then(Value::as_str) != Some("bottom"),
            around: around as i64,
        })
    }

    pub(crate) fn reach(&self) -> i64 {
        self.copies * self.lag
    }

    pub(crate) fn named(&self, id: &str, k: i64) -> String {
        // Older copies draw first when the newest is on top, last when it is below.
        let nth = k + self.around * COPIES as i64;
        let nth = if self.top { 99 - nth } else { nth };
        format!("{id}#echo{nth:02}")
    }

    pub(crate) fn fade(&self, group: &mut Value, k: i64) {
        let own = group.pointer("/params/opacity").and_then(Value::as_f64);
        let faded = own.unwrap_or(1.0) * deep_canvas::ops::powi(self.decay, k as i32);
        let params = group["params"].as_object_mut();
        let params = params.expect("a group with an echo has params");
        params.remove("flip");
        params.insert("opacity".into(), json!(faded));
        params.insert("isolate".into(), json!(true));
        match self.blend {
            Some(b) => params.insert("blend".into(), json!(b)),
            None => params.remove("blend"),
        };
    }
}

/// #538's planted flip that, on a value its map lacks, keeps showing the child it showed last.
pub const FLIP_HOLDS_LAST: &str = "flip_holds_last_child";

/// #538: a flip by array in the hub's own frame. Each child of a group whose flip an array
/// drives is hidden, through the core's fields, unless the array's value at t maps to it: a value
/// the map lacks hides them all. Pure in t, so a seek draws what a play does; only those children
/// read t, so a document with no such flip gains no work per frame.
pub(crate) fn register(r: &mut deep_canvas::registry::Registrar) {
    r.contribution(
        "motion.flip",
        "fields",
        "item",
        "geometry",
        "items",
        "core.fields",
    );
    r.operator("flip", "items", &["self", "refs", "t"], &["motion.flip"])
        .applies(|doc, _, item| {
            let doc = doc.as_object();
            doc.is_some_and(|doc| array_flip_of(doc, item).is_some())
        })
        .run(flip_op);
}

/// The array flip of `item`'s parent group, if it has one.
fn array_flip_of<'a>(doc: &'a Map<String, Value>, item: &Value) -> Option<&'a Value> {
    let group = group_of(doc, item).filter(|group| !turns_by_time(group))?;
    let flip = group.pointer("/params/flip")?;
    flip.get("array").and_then(Value::as_str).map(|_| flip)
}

fn child_by_array<'f>(doc: &Map<String, Value>, flip: &'f Value, t: i64) -> Option<&'f str> {
    let (form, index) = deep_canvas::columns::element_path(flip["array"].as_str()?)?;
    let array = doc.get("arrays")?.get(form)?;
    let (value, _) = deep_canvas::columns::element_at(array, index, t)?;
    mapped_child(flip, value)
}

fn flip_op(v: &mut deep_canvas::schedule::View<'_>) -> Result<(), deep_canvas::schedule::OpError> {
    use deep_canvas::schedule::core_ops::{Datum, Edit, Edits};
    use deep_canvas::schedule::Val;
    let item = v.item()?;
    let doc = v.document()?.as_object();
    let t = v.t()?;
    let id = v.id().unwrap_or_default();
    let turned = doc.and_then(|doc| Some((doc, array_flip_of(doc, item)?)));
    let Some((doc, flip)) = turned else {
        return v.write("motion.flip", Val::typed(Edits(Vec::new())));
    };
    let child = child_by_array(doc, flip, t);
    if child.is_none() && v.planted() == Some(FLIP_HOLDS_LAST) {
        if let Some(last) = v.last("motion.flip") {
            return v.write("motion.flip", last);
        }
    }
    let hidden = child != Some(id);
    let edits = hidden.then(|| Edit::set(vec!["visible".into()], Datum::Bool(false)));
    v.write(
        "motion.flip",
        Val::typed(Edits(edits.into_iter().collect())),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::program::Program;

    #[test]
    fn an_echo_copies_drawings_but_not_numbers_bound_values_or_status() {
        let rect = |id: &str| json!({"kind": "rect@1", "layer": "main", "order": "a1", "parent": "g", "params": {"box": [0, 0, 4, 4]}, "id": id});
        let mut items = Map::new();
        items.insert("g".into(), json!({"kind": "group@1", "layer": "main", "order": "a0", "params": {"echo": {"copies": 2, "lag": "2f"}}}));
        items.insert("bar".into(), rect("bar"));
        items.insert("badge".into(), rect("badge"));
        items.insert("label".into(), rect("label"));
        items.insert("count".into(), json!({"kind": "text@1", "layer": "main", "order": "a2", "parent": "g", "params": {"text": {"counter": {"source": "x"}}}}));
        let doc = json!({
            "format": 1, "id": "d", "profile": "film", "size": [100, 100], "layers": {"main": {"writer": "a", "order": "a0"}},
            "transport": {"span": "1s", "frame_rate": [60, 1]}, "items": items,
            "status_bindings": {"s": {"target": "items/badge/params/paint/fill", "source": "checks/x"}},
            "bound_values": {"b": {"target": "items/label/params/text", "source": "readings/y"}},
        });
        let doc = doc.as_object().unwrap();
        let program = Program::compile(doc).ok().unwrap();
        let shown = crate::eval::items(doc, &program, &program.at(0));
        let mut copied: Vec<&str> = shown
            .keys()
            .filter(|k| k.contains("#echo"))
            .map(String::as_str)
            .collect();
        copied.sort();
        assert_eq!(copied, ["bar#echo97", "bar#echo98", "g#echo97", "g#echo98"]);
    }

    /// #538: a flip by array shows the one child its value maps to, the same at a seek; a value
    /// the map lacks shows none and raises `flip.unmapped` at the step it begins.
    #[test]
    fn a_flip_shows_the_child_its_array_names_and_none_for_an_unmapped_value() {
        let child = |id: &str, o: &str| json!({"kind": "rect@1", "layer": "main", "order": o, "parent": "g", "params": {"box": [0, 0, 4, 4]}, "id": id});
        let every = 705_600_000 / 10;
        let doc = json!({
            "format": 1, "id": "d", "profile": "film", "size": [100, 100], "layers": {"main": {"writer": "a", "order": "a0"}},
            "transport": {"span": "1s", "frame_rate": [60, 1]},
            "items": {
                "g": {"kind": "group@1", "layer": "main", "order": "a0", "params": {"flip": {"array": "story.line[0]", "map": {"0": "a", "1": "b"}}}},
                "a": child("a", "a1"), "b": child("b", "a2"),
            },
            "arrays": {"story.line": {"type": "i32", "count": 1, "every": every, "linear": false, "steps": [
                {"step": 0, "changed": [[0, 1]], "values": [[0, [1]]]},
                {"step": 3, "changed": [[0, 1]], "values": [[0, [7]]]},
            ]}},
        });
        let map = doc.as_object().unwrap();
        let program = Program::compile(map).ok().unwrap();
        let visible = |t: i64| {
            let shown = crate::eval::items(map, &program, &program.at(t));
            let mut v: Vec<String> = ["a", "b"]
                .into_iter()
                .filter(|id| shown[*id].get("visible") != Some(&json!(false)))
                .map(String::from)
                .collect();
            v.sort();
            v
        };
        assert_eq!(visible(every), ["b"]);
        assert_eq!(visible(4 * every), Vec::<String>::new());
        let raised = unmapped(&doc, None);
        assert_eq!(raised.len(), 1);
        assert_eq!(
            raised[0].actual,
            json!({"value": 7.0, "array": "story.line[0]", "step": 3})
        );
        assert_eq!(unmapped(&doc, Some(3 * every)).len(), 1);
        assert!(unmapped(&doc, Some(4 * every)).is_empty());
    }
}
