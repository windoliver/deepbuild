use serde_json::{Map, Value};

use crate::hub::{self, flicks};
use crate::{frame_cost, optional, query, strings, via};

pub(crate) fn query_call(c: &Map<String, Value>) -> Option<query::Query> {
    let plugin = match c.get("plugin") {
        None => None,
        Some(p) => Some(query::Plugin {
            id: p.get("id")?.as_str()?.to_string(),
            docs: strings(p.get("docs"))?,
        }),
    };
    let via = match (&plugin, c.get("session")) {
        (Some(_), None) => hub::Via::Mcp(None),
        _ => via("deep_show", c)?,
    };
    let what = match c.get("what").map(Value::as_str) {
        None | Some(Some("rows")) => query::What::Rows,
        Some(Some("summary")) => query::What::Summary,
        Some(Some("why")) => query::What::Why,
        Some(Some("logic")) => query::What::Logic,
        Some(Some("refs_to")) => query::What::RefsTo,
        Some(Some(w)) if query::What::named(w).is_some() => query::What::named(w)?,
        _ => return None,
    };
    let named = match c.get("target") {
        None => None,
        Some(t) => Some(deep_canvas::refs::Name::of_target(t.as_str()?)),
    };
    let items = match c.get("items") {
        None => None,
        v => Some(strings(v)?),
    };
    let at = match c.get("at") {
        None | Some(Value::Number(_)) => Vec::new(),
        Some(_) if what == query::What::FrameCost => Vec::new(),
        Some(v) => v
            .as_array()?
            .iter()
            .map(|t| flicks(t.as_str()?))
            .collect::<Option<_>>()?,
    };
    let none_of_kind = match c.get("expect") {
        None => None,
        Some(e) => Some(e.get("none")?.get("kind")?.as_str()?.to_string()),
    };
    Some(query::Query {
        via,
        plugin,
        doc: c.get("doc")?.as_str()?.to_string(),
        rev: match c.get("rev") {
            None => None,
            Some(r) => Some(r.as_u64()?),
        },
        what,
        items,
        paths: strings(c.get("paths"))?,
        at,
        cap: match c.get("cap") {
            None => query::DEFAULT_CAP,
            Some(n) => usize::try_from(n.as_u64()?).ok()?,
        },
        cursor: optional(c.get("cursor"), |n| n.as_str()?.parse().ok())?.unwrap_or(0),
        none_of_kind,
        path: match c.get("path") {
            None => None,
            Some(p) => Some(p.as_str()?.to_string()),
        },
        track: optional(c.get("track"), |t| t.as_array().cloned())?.unwrap_or_default(),
        steps: optional(c.get("steps"), |s| {
            s.as_array()?.iter().map(Value::as_i64).collect()
        })?
        .unwrap_or_default(),
        t: match c.get("t") {
            None => 0,
            Some(t) => flicks(t.as_str()?)?,
        },
        named,
        by: optional(c.get("by"), |b| Some(b.as_str()?.to_string()))?,
        frame: match what {
            query::What::FrameCost => Some(frame_cost::request(c)?),
            _ => None,
        },
        input: match what {
            query::What::Input => Some(query::input_read::asked(c)?),
            _ => None,
        },
    })
}
