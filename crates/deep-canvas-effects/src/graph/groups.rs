use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_scene3d::gpu::GROUPS;
use serde_json::{json, Map, Value};

use super::{Functions, Issue, Sc, Step, Ty, LITERAL_FIELDS};

pub const SOCKET: &str = "socket";
pub const SOCKET_TYPE: &str = "op.group_socket_type";
pub const CYCLE: &str = "op.group_cycle";
pub const DEPTH: &str = "op.group_depth";

pub fn is_group(f: &Value) -> bool {
    f.get("ports").is_none()
}

pub(super) fn apart(v: &Value) -> (Value, Functions) {
    let mut own = v.clone();
    let groups = own.as_object_mut().and_then(|o| o.remove(GROUPS));
    let groups = groups.as_ref().and_then(Value::as_object);
    let groups = groups.into_iter().flatten();
    (own, groups.map(|(k, g)| (k.clone(), g.clone())).collect())
}

pub(super) struct Inlined {
    pub steps: Map<String, Value>,
    pub renames: Vec<(String, String)>,
}

type Scope = BTreeMap<String, bool>;

fn scope(steps: &Map<String, Value>) -> Scope {
    let loops = |s: &Value| s["op"].as_str().is_some_and(|op| op.starts_with("repeat@"));
    steps.iter().map(|(k, s)| (k.clone(), loops(s))).collect()
}

struct Names<'a> {
    call: &'a str,
    sockets: BTreeMap<String, Value>,
    given: &'a Value,
    own: Scope,
}

impl Names<'_> {
    fn within(&self, name: &str) -> String {
        format!("{}__{name}", self.call)
    }

    fn read(&self, v: &mut Value, local: &Scope, unknown: &mut BTreeSet<String>) {
        let Some(r) = v.as_str() else { return };
        let (head, field) = r.split_once('.').unwrap_or((r, ""));
        let within = |loops: &bool| {
            if *loops && !field.is_empty() {
                json!(format!("{}.{}", self.within(head), self.within(field)))
            } else {
                json!(self.within(r))
            }
        };
        *v = if let Some(loops) = local.get(head) {
            within(loops)
        } else if let Some(arg) = self.sockets.get(r) {
            arg.clone()
        } else if let Some(loops) = self.own.get(head) {
            within(loops)
        } else {
            unknown.insert(r.to_string());
            return;
        };
    }

    fn step(&self, s: &mut Value, local: &Scope, unknown: &mut BTreeSet<String>) {
        if let Some(when) = s.get_mut("when") {
            self.read(when, local, unknown);
        }
        let op = s["op"].as_str().unwrap_or_default().to_string();
        let Some(args) = s.get_mut("args").and_then(Value::as_object_mut) else {
            return;
        };
        if op.starts_with("repeat@") {
            self.repeat(args, local, unknown);
            return;
        }
        for (port, v) in args.iter_mut() {
            let literal = if op == "use@1" {
                port == "name"
            } else {
                port != "quad" && LITERAL_FIELDS.contains(&port.as_str())
            };
            if !literal {
                self.read(v, local, unknown);
            }
        }
    }

    fn renamed(&self, o: &Map<String, Value>) -> Map<String, Value> {
        o.iter().map(|(k, v)| (self.within(k), v.clone())).collect()
    }

    fn repeat(&self, args: &mut Map<String, Value>, local: &Scope, unknown: &mut BTreeSet<String>) {
        let index = args.get("index").and_then(Value::as_str).unwrap_or("i");
        let index = index.to_string();
        let mut inner = local.clone();
        inner.insert(index.clone(), false);
        for held in ["accumulate", "body"] {
            inner.extend(
                args.get(held)
                    .and_then(Value::as_object)
                    .map(scope)
                    .unwrap_or_default(),
            );
        }
        args.insert("index".into(), json!(self.within(&index)));
        if let Some(count) = args.get_mut("count") {
            if let Some(given) = count.as_str().and_then(|c| self.given.get(c)) {
                *count = given.clone();
            }
        }
        if let Some(Value::Object(starts)) = args.get_mut("accumulate") {
            for start in starts.values_mut() {
                match start.get_mut("init") {
                    Some(init) => self.read(init, local, unknown),
                    None => self.read(start, local, unknown),
                }
            }
            *starts = self.renamed(starts);
        }
        if let Some(Value::Object(body)) = args.get_mut("body") {
            for s in body.values_mut() {
                self.step(s, &inner, unknown);
            }
            *body = self.renamed(body);
        }
        if let Some(stop) = args.get_mut("stop_if") {
            self.read(stop, &inner, unknown);
        }
    }
}

fn socket_type(v: &Value) -> Option<Ty> {
    v.as_str()
        .and_then(Ty::parse)
        .filter(|t| matches!(t, Ty::V(..) | Ty::Mat(_)))
}

fn fitted(v: &Value, t: &Ty) -> Option<Value> {
    let lane = |x: &Value, sc: Sc| match sc {
        Sc::Bool => x.is_boolean(),
        Sc::F32 => x.is_number(),
        Sc::I32 => x.as_i64().is_some_and(|i| i32::try_from(i).is_ok()),
        Sc::U32 => x.as_u64().is_some_and(|i| u32::try_from(i).is_ok()),
    };
    match (t, v) {
        (Ty::V(sc, n), Value::Array(a)) => {
            (a.len() == usize::from(*n) && a.iter().all(|x| lane(x, *sc))).then(|| v.clone())
        }
        (Ty::V(sc, 1), x) => lane(x, *sc).then(|| x.clone()),
        (Ty::V(sc, n), x) => lane(x, *sc).then(|| json!(vec![x; usize::from(*n)])),
        (Ty::Mat(n), Value::Array(a)) => (a.len() == usize::from(*n) * usize::from(*n)
            && a.iter().all(Value::is_number))
        .then(|| v.clone()),
        _ => None,
    }
}

fn crossing(call: &str, group: &str, socket: &str, t: &Ty, arg: &Value) -> Option<Value> {
    let named = json!({"call": call, "of": format!("{group}'s {socket}")});
    if arg.is_string() {
        return Some(json!({"op": "convert@1", "args": {"x": arg, "to": t.wgsl(), SOCKET: named}}));
    }
    let value = fitted(arg, t)?;
    Some(json!({"op": "const@1", "args": {"value": value, "type": t.wgsl(), SOCKET: named}}))
}

pub(super) fn function(id: &str, f: &Value, given: &Value) -> Inlined {
    let ports = |side: &str| {
        let ports = f["ports"][side].as_object().into_iter().flatten();
        ports.map(|(k, _)| k.clone()).collect::<Vec<_>>()
    };
    let body = f["steps"].as_object().cloned().unwrap_or_default();
    let names = Names {
        call: id,
        sockets: ports("in")
            .into_iter()
            .map(|p| (p.clone(), given.get(&p).cloned().unwrap_or(Value::Null)))
            .collect(),
        given,
        own: scope(&body),
    };
    let mut steps = body;
    for s in steps.values_mut() {
        names.step(s, &Scope::new(), &mut BTreeSet::new());
    }
    Inlined {
        steps: names.renamed(&steps),
        renames: ports("out")
            .into_iter()
            .map(|p| (format!("{id}.{p}"), names.within(&p)))
            .collect(),
    }
}

pub(super) fn group(id: &str, name: &str, f: &Value, given: &Value) -> Result<Inlined, Vec<Issue>> {
    let mut issues = Vec::new();
    let mut refuse = |what: String| {
        issues.push(Issue {
            function: Some(name.to_string()),
            ..Issue::at_step(SOCKET_TYPE, id, what)
        });
    };
    let empty = Map::new();
    let of = |field: &str| f[field].as_object().unwrap_or(&empty);
    let (inputs, outputs, body) = (of("inputs"), of("outputs"), of("steps"));
    let given_names = given.as_object().into_iter().flatten().map(|(k, _)| k);
    for extra in given_names.filter(|k| *k != "name" && !inputs.contains_key(*k)) {
        refuse(format!("{name} has no input {extra}"));
    }
    let within = |n: &str| format!("{id}__{n}");
    let mut crossings = Map::new();
    let mut sockets = BTreeMap::new();
    for (input, t) in inputs {
        let Some(ty) = socket_type(t) else {
            refuse(format!("{name}'s input {input} is typed {t}: a socket holds a bool, i32, u32, f32, a vector of one or a matrix"));
            continue;
        };
        if body.contains_key(input) {
            refuse(format!("{name} has an input and a step named {input}"));
        }
        let Some(arg) = given.get(input) else {
            refuse(format!(
                "{name}'s input {input} takes {} and is given nothing",
                ty.wgsl()
            ));
            continue;
        };
        let step = within(&format!("{input}__in"));
        match crossing(id, name, &format!("input {input}"), &ty, arg) {
            Some(s) => crossings.insert(step.clone(), s),
            None => {
                refuse(format!(
                    "{name}'s input {input} takes {}, not {arg}",
                    ty.wgsl()
                ));
                continue;
            }
        };
        sockets.insert(input.clone(), json!(step));
    }
    let names = Names {
        call: id,
        sockets: inputs
            .keys()
            .map(|k| (k.clone(), sockets.get(k).cloned().unwrap_or(Value::Null)))
            .collect(),
        given,
        own: scope(body),
    };
    let mut steps = body.clone();
    let mut unknown = BTreeSet::new();
    for s in steps.values_mut() {
        names.step(s, &Scope::new(), &mut unknown);
    }
    for u in unknown {
        refuse(format!(
            "{name} reads {u}, which is neither one of its inputs nor one of its steps"
        ));
    }
    let mut renames = Vec::new();
    for (output, t) in outputs {
        let Some(ty) = socket_type(t) else {
            refuse(format!("{name}'s output {output} is typed {t}: a socket holds a bool, i32, u32, f32, a vector of one or a matrix"));
            continue;
        };
        if !body.contains_key(output) {
            refuse(format!(
                "{name}'s output {output} is the value of its step of that name, and it has none"
            ));
            continue;
        }
        let step = within(&format!("{output}__out"));
        let value = json!(within(output));
        if let Some(s) = crossing(id, name, &format!("output {output}"), &ty, &value) {
            crossings.insert(step.clone(), s);
        }
        renames.push((format!("{id}.{output}"), step));
    }
    if !issues.is_empty() {
        return Err(issues);
    }
    let mut steps = names.renamed(&steps);
    steps.extend(crossings);
    Ok(Inlined { steps, renames })
}

impl Step {
    pub fn is_socket(&self) -> bool {
        self.fields.contains_key(SOCKET)
    }

    pub fn refused_socket(&self, given: &Ty, takes: &Ty) -> Issue {
        let named = &self.fields[SOCKET];
        Issue::at_step(
            SOCKET_TYPE,
            named["call"].as_str().unwrap_or_default(),
            format!(
                "{} is typed {} and gets {}",
                named["of"].as_str().unwrap_or_default(),
                takes.wgsl(),
                given.wgsl()
            ),
        )
    }
}
