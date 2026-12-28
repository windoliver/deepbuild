use serde_json::{Map, Value};

#[derive(Clone, Debug, PartialEq)]
pub enum Root {
    InPlace,
    Keep,
    Along {
        curve: String,
        speed: Option<f64>,
        from: Option<f64>,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Placed {
    pub only: Option<Vec<String>>,
    pub mask: Option<Vec<String>>,
    pub except: Vec<String>,
    pub with_descendants: bool,
    pub root: Root,
    pub mirror: bool,
}

fn names(v: Option<&Value>, at: &str) -> Result<Option<Vec<String>>, String> {
    let Some(v) = v else {
        return Ok(None);
    };
    let list = v.as_array().ok_or_else(|| at.to_string())?;
    (list.iter())
        .map(|n| n.as_str().map(str::to_string).ok_or_else(|| at.to_string()))
        .collect::<Result<Vec<_>, _>>()
        .map(Some)
}

fn kept(mask: Option<&Value>, item: &str, at: &str) -> Result<Option<Vec<String>>, String> {
    let whole = format!("items/{item}");
    let Some(paths) = names(mask, at)?.filter(|paths| !paths.contains(&whole)) else {
        return Ok(None);
    };
    let bones = (paths.iter()).filter_map(|p| p.strip_prefix(&whole)?.strip_prefix('#'));
    match bones.clone().any(|bone| bone.contains('/')) {
        true => Err(at.to_string()),
        false => Ok(Some(bones.map(str::to_string).collect())),
    }
}

fn along(body: &Map<String, Value>, at: &str) -> Result<Root, String> {
    let curve = body.get("curve").and_then(Value::as_str);
    let speed = match body.get("speed") {
        None => None,
        Some(Value::String(s)) if s == "from_clip" => None,
        Some(v) => Some(
            v.as_f64()
                .filter(|v| *v > 0.0)
                .ok_or(format!("{at}/speed"))?,
        ),
    };
    let from = match body.get("start") {
        None => None,
        Some(Value::String(s)) if s == "continue" => None,
        Some(v) => Some(v.as_f64().ok_or(format!("{at}/start"))?),
    };
    Ok(Root::Along {
        curve: curve.ok_or(format!("{at}/curve"))?.to_string(),
        speed,
        from,
    })
}

fn root_of(v: Option<&Value>, at: &str) -> Result<Root, String> {
    match v {
        None => Ok(Root::Keep),
        Some(Value::String(s)) if s == "keep" => Ok(Root::Keep),
        Some(Value::String(s)) if s == "in_place" => Ok(Root::InPlace),
        Some(Value::Object(o)) => match o.get("along") {
            Some(Value::Object(body)) if o.len() == 1 => along(body, &format!("{at}/along")),
            _ => Err(at.to_string()),
        },
        Some(_) => Err(at.to_string()),
    }
}

pub fn placed(doc: &Map<String, Value>, placement: &str, item: &str) -> Result<Placed, String> {
    fields(doc, placement, item).map_err(|at| format!("out_of_range: {at}"))
}

fn fields(doc: &Map<String, Value>, placement: &str, item: &str) -> Result<Placed, String> {
    let at = format!("placements/{placement}");
    let p = doc.get("placements").and_then(|p| p.get(placement));
    let field = |name: &str| p.and_then(|p| p.get(name));
    let flag = |name: &str, default: bool| match field(name) {
        None => Ok(default),
        Some(b) => b.as_bool().ok_or(format!("{at}/{name}")),
    };
    let mask = field("layer").and_then(|l| l.get("mask"));
    Ok(Placed {
        only: names(field("only"), &format!("{at}/only"))?,
        mask: kept(mask, item, &format!("{at}/layer/mask"))?,
        except: names(field("except"), &format!("{at}/except"))?.unwrap_or_default(),
        with_descendants: flag("with_descendants", true)?,
        root: root_of(field("root"), &format!("{at}/root"))?,
        mirror: flag("mirror", false)?,
    })
}
