use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::doc::Refused;
use crate::program::Program;
use crate::shots::{placed, Edge, Kind, Region, Transition};

pub struct ShotLooks {
    pub id: String,
    pub start: i64,
    pub end: i64,
    pub look: Option<String>,
    pub regions: Vec<Region>,
}

pub struct Timeline {
    shots: Vec<ShotLooks>,
    windows: Vec<Transition>,
    edges: BTreeMap<String, Edge>,
    program: Program,
}

pub struct Side<'a> {
    pub weight: f64,
    pub shot: &'a str,
    pub look: Option<&'a str>,
    pub regions: &'a [Region],
}

pub struct Worn<T> {
    pub timeline: Timeline,
    looks: BTreeMap<String, T>,
}

pub fn named(doc: &Value) -> BTreeMap<&str, String> {
    let mut out = BTreeMap::new();
    for (id, shot) in doc["shots"].as_object().into_iter().flatten() {
        let regions = shot["regions"].as_array().into_iter().flatten();
        let regions = (regions.enumerate())
            .map(|(k, region)| (&region["look"], format!("shots/{id}/regions/{k}/look")));
        let own = (&shot["look"], format!("shots/{id}/look"));
        for (look, path) in [own].into_iter().chain(regions) {
            if let Some(name) = look.as_str() {
                out.entry(name).or_insert(path);
            }
        }
    }
    out
}

fn own_edge(def: &Value) -> Edge {
    if let Some(e) = (def.get("edge").and_then(Value::as_str)).and_then(Edge::named) {
        return e;
    }
    match def.get("basis").and_then(Value::as_str) {
        Some("indexed") => Edge::Pixel,
        _ if def.get("strokes").is_some_and(|s| !s.is_null()) => Edge::Brush,
        Some("physical") => Edge::Straight,
        _ => Edge::Torn,
    }
}

fn signature_transitions<'a>(
    doc: &Map<String, Value>,
    def: &impl Fn(&str) -> Option<&'a Value>,
) -> Option<Map<String, Value>> {
    let shots = doc.get("shots")?.as_object()?;
    let joined = |a: &str, b: &str| {
        let own = doc.get("transitions").and_then(Value::as_object);
        own.is_some_and(|t| t.values().any(|t| t["from"] == a && t["to"] == b))
    };
    let mut added = Map::new();
    for (a, sa) in shots {
        for (b, sb) in shots {
            let (Some(la), Some(lb)) = (sa["look"].as_str(), sb["look"].as_str()) else {
                continue;
            };
            if a == b || la == lb || sa["end"] != sb["start"] || joined(a, b) {
                continue;
            }
            let Some(tr) = def(lb).map(|d| &d["transition"]).filter(|t| t.is_object()) else {
                continue;
            };
            if tr["kind"] == "cut" {
                continue;
            }
            added.insert(
                format!("look_{a}_{b}"),
                json!({"from": a, "to": b, "kind": tr["kind"], "span": tr["span"]}),
            );
        }
    }
    if added.is_empty() {
        return None;
    }
    let mut out = doc.clone();
    let all = out
        .entry("transitions")
        .or_insert_with(|| Value::Object(Map::new()));
    all.as_object_mut()?.extend(added);
    Some(out)
}

impl<T> Worn<T> {
    pub fn of(
        doc: &Value,
        mut read: impl FnMut(&str) -> Result<(Value, T), &'static str>,
    ) -> Result<Option<Worn<T>>, Refused> {
        let (mut defs, mut looks) = (BTreeMap::new(), BTreeMap::new());
        for (name, path) in named(doc) {
            let (def, look) = read(name).map_err(|code| Refused {
                code,
                path,
                detail: None,
            })?;
            defs.insert(name, def);
            looks.insert(name.to_string(), look);
        }
        if looks.is_empty() {
            return Ok(None);
        }
        let timeline = Timeline::of(doc, |name| defs.get(name))?;
        Ok(timeline.map(|timeline| Worn { timeline, looks }))
    }

    pub fn at(&self, t: i64) -> Option<&T> {
        self.looks.get(self.timeline.shown(t)?)
    }
}

impl Timeline {
    pub fn of<'a>(
        doc: &Value,
        def: impl Fn(&str) -> Option<&'a Value>,
    ) -> Result<Option<Timeline>, Refused> {
        let dressed = |s: &Value| s.get("look").is_some() || s.get("regions").is_some();
        let shots = doc["shots"].as_object();
        let Some(map) = shots
            .filter(|shots| shots.values().any(dressed))
            .and(doc.as_object())
        else {
            return Ok(None);
        };
        let signed = signature_transitions(map, &def);
        let program = match signed.as_ref().map(Program::compile) {
            Some(Ok(p)) => p,
            _ => Program::compile(map)?,
        };
        let Some(plan) = program.shots.as_ref() else {
            return Ok(None);
        };
        let mut edges = BTreeMap::new();
        let mut shots = Vec::new();
        for s in &plan.shots {
            let known = |name: &str, path: String| -> Result<&Value, Refused> {
                def(name).ok_or_else(|| Refused {
                    code: "look_unknown",
                    path,
                    detail: Some(Box::new(json!(name))),
                })
            };
            if let Some(l) = &s.look {
                known(l, format!("shots/{}/look", s.id))?;
            }
            for (k, r) in s.regions.iter().enumerate() {
                let d = known(&r.look, format!("shots/{}/regions/{k}/look", s.id))?;
                edges.insert(r.look.clone(), own_edge(d));
            }
            shots.push(ShotLooks {
                id: s.id.clone(),
                start: s.start,
                end: s.end,
                look: s.look.clone(),
                regions: s.regions.clone(),
            });
        }
        let windows = plan.transitions.iter().filter(|w| w.end > w.start);
        Ok(Some(Timeline {
            shots,
            windows: windows.cloned().collect(),
            edges,
            program,
        }))
    }

    pub fn shots(&self) -> &[ShotLooks] {
        &self.shots
    }

    pub fn windows(&self) -> &[Transition] {
        &self.windows
    }

    pub fn rate(&self) -> (u32, u32) {
        self.program.motion.frame_rate
    }

    pub fn position(&self, t: i64) -> i64 {
        let transport = self.program.motion.transport;
        let last = transport.span.map(|span| transport.start + span - 1);
        self.program.shot_position(t).min(last.unwrap_or(i64::MAX))
    }

    pub fn place(&mut self, i: usize, reveal: i64) {
        placed(&mut self.windows[i], reveal);
    }

    pub fn window_at(&self, t: i64) -> Option<(&Transition, f64)> {
        let w = self.windows.iter().find(|w| w.start <= t && t < w.end)?;
        Some((w, w.progress(t).clamp(0.0, 1.0)))
    }

    pub fn operator_at(&self, t: i64) -> Option<(&Transition, f64)> {
        self.window_at(t)
            .filter(|(w, _)| matches!(w.kind, Kind::Operator(_)))
    }

    fn side(&self, i: usize, weight: f64) -> Side<'_> {
        let s = &self.shots[i];
        Side {
            weight,
            shot: &s.id,
            look: s.look.as_deref(),
            regions: &s.regions,
        }
    }

    pub fn sides(&self, t: i64) -> Vec<Side<'_>> {
        if let Some((w, p)) = self.window_at(t) {
            return vec![self.side(w.from, 1.0 - p), self.side(w.to, p)];
        }
        match self.shots.iter().rposition(|s| s.start <= t && t < s.end) {
            Some(i) => vec![self.side(i, 1.0)],
            None => vec![Side {
                weight: 1.0,
                shot: "",
                look: None,
                regions: &[],
            }],
        }
    }

    pub fn shown(&self, t: i64) -> Option<&str> {
        let t = self.position(t);
        let past = self.window_at(t).is_some_and(|(w, _)| t >= w.cut);
        self.sides(t)[usize::from(past)].look
    }

    pub fn names(&self, name: &str) -> bool {
        self.shots
            .iter()
            .any(|s| s.look.as_deref() == Some(name) || s.regions.iter().any(|r| r.look == name))
    }

    pub fn edge(&self, r: &Region) -> Edge {
        r.edge
            .or_else(|| self.edges.get(&r.look).copied())
            .unwrap_or(Edge::Straight)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_look_names_its_own_edge_before_one_is_derived() {
        assert_eq!(
            own_edge(&json!({"basis": "drawing", "edge": "pixel"})),
            Edge::Pixel
        );
        assert_eq!(own_edge(&json!({"basis": "drawing"})), Edge::Torn);
    }

    #[test]
    fn a_look_change_between_meeting_shots_takes_the_incoming_looks_transition() {
        let looks = json!({
            "a": {"transition": {"kind": "wipe", "span": "0.5s"}},
            "b": {"transition": {"kind": "cross_fade", "span": "0.8s"}},
        });
        let def = |n: &str| looks.get(n);
        let doc = json!({"shots": {
            "one": {"start": "0s", "end": "2s", "look": "a"},
            "two": {"start": "2s", "end": "4s", "look": "b"},
            "three": {"start": "5s", "end": "6s", "look": "a"},
        }});
        let signed = signature_transitions(doc.as_object().unwrap(), &def).expect("one pair meets");
        let added = signed["transitions"].as_object().unwrap();
        assert_eq!(added.len(), 1, "only the shots that meet and change look");
        assert_eq!(
            added["look_one_two"],
            json!({"from": "one", "to": "two", "kind": "cross_fade", "span": "0.8s"})
        );
        let mut own = doc.clone();
        own["transitions"] = json!({"t": {"from": "one", "to": "two", "kind": "cut"}});
        assert!(signature_transitions(own.as_object().unwrap(), &def).is_none());
    }

    fn filmed(transport: Value) -> Value {
        json!({
            "transport": transport,
            "camera": "cam",
            "items": {"cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5], "view_width": 4}}},
            "shots": {
                "one": {"start": "0s", "end": "2s"},
                "two": {"start": "2s", "end": "4s", "look": "night"},
            },
        })
    }

    #[test]
    fn a_view_wears_the_look_its_shot_names_and_changes_at_the_cut() {
        let mut doc = filmed(json!({"span": "4s"}));
        doc["transitions"] =
            json!({"t": {"from": "one", "to": "two", "kind": "cross_fade", "span": "1s"}});
        let read = |name: &str| Ok((json!({}), name.to_uppercase()));
        let worn = Worn::of(&doc, read).expect("the looks read");
        let worn = worn.expect("a shot names a look");
        let second = 705_600_000;
        assert!(worn.timeline.window_at(2 * second - 1).is_some());
        let at = |t: i64| worn.at(t).map(String::as_str);
        assert_eq!([at(0), at(2 * second - 1)], [None, None]);
        assert_eq!([at(2 * second), at(3 * second)], [Some("NIGHT"); 2]);
        let missing = |_: &str| Err::<(Value, ()), _>("asset_missing");
        let refused = Worn::of(&doc, missing).err().expect("no such look");
        assert_eq!(
            (refused.code, refused.path.as_str()),
            ("asset_missing", "shots/two/look")
        );
    }

    #[test]
    fn a_look_is_worn_by_the_timelines_position_and_not_by_the_clock() {
        let second = 705_600_000;
        let worn = |transport: Value, seconds: [i64; 2]| {
            let read = |name: &str| Ok((json!({}), name.to_uppercase()));
            let worn = Worn::of(&filmed(transport), read).expect("the looks read");
            let worn = worn.expect("a shot names a look");
            seconds.map(|s| worn.at(s * second).cloned())
        };
        let night = Some("NIGHT".to_string());
        assert_eq!(
            worn(json!({"span": "4s"}), [3, 4]),
            [night.clone(), night.clone()],
            "a film's last picture keeps its last shot's look"
        );
        assert_eq!(
            worn(json!({"span": "4s", "loop": "wrap"}), [5, 7]),
            [None, night],
            "a loop's second pass wears its shots' looks again"
        );
    }
}
