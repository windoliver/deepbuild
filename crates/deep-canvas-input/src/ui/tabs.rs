use deep_canvas::columns::{element_at, element_path};
use serde_json::{Map, Value};

use super::{frame, inside, number, split, Nav, Span};

#[derive(Clone, Debug, PartialEq)]
pub enum Active {
    Index(i64),
    Array(String),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Tabs {
    pub frame: [f64; 4],
    pub tabs: Vec<String>,
    pub active: Active,
    pub bar: f64,
}

impl Tabs {
    pub fn of(params: &Value, items: &Map<String, Value>) -> Option<Tabs> {
        let tabs = params
            .get("tabs")?
            .as_array()?
            .iter()
            .filter_map(Value::as_str)
            .filter(|t| items.contains_key(*t))
            .map(str::to_string)
            .collect();
        let active = match params.get("active") {
            Some(Value::String(path)) => Active::Array(path.clone()),
            Some(v) => Active::Index(v.as_f64().map_or(0, |a| a.floor() as i64)),
            None => Active::Index(0),
        };
        Some(Tabs {
            frame: frame(params)?,
            tabs,
            active,
            bar: number(params, "bar", 32.0),
        })
    }

    pub fn active_at(&self, arrays: Option<&Value>, t: i64) -> i64 {
        match &self.active {
            Active::Index(a) => *a,
            Active::Array(path) => element_path(path)
                .and_then(|(form, i)| element_at(arrays?.get(form)?, i, t))
                .map_or(0, |(v, _)| v.floor() as i64),
        }
    }

    pub fn clamp(&self, active: i64) -> Option<usize> {
        let last = self.tabs.len().checked_sub(1)?;
        Some(active.clamp(0, last as i64) as usize)
    }

    fn parts(&self) -> [[f64; 4]; 2] {
        let p = split(self.frame, false, &[Span::Fixed(self.bar), Span::Fill]);
        [p[0], p[1]]
    }

    pub fn pane_area(&self) -> [f64; 4] {
        self.parts()[1]
    }

    pub fn headers(&self) -> Vec<[f64; 4]> {
        split(self.parts()[0], true, &vec![Span::Fill; self.tabs.len()])
    }

    pub fn header_at(&self, p: [f64; 2]) -> Option<usize> {
        self.headers().iter().position(|h| inside(*h, p))
    }
}

pub fn pane_box(item: &Value) -> Option<[f64; 4]> {
    if item.get("kind").and_then(Value::as_str) != Some("rect@1") {
        return None;
    }
    let b = frame(item.get("params")?)?;
    let at = |i: usize| {
        item.pointer(&format!("/at/pos/{i}"))
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
    };
    Some([b[0] + at(0), b[1] + at(1), b[2], b[3]])
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Held {
    pub shown: Option<String>,
    pub index: Option<usize>,
    pub seen: Option<i64>,
    pub hit: Option<String>,
}

impl Held {
    pub fn sync(&mut self, tabs: &Tabs, active: i64) {
        let n = tabs.tabs.len();
        let changed = self.seen != Some(active);
        self.seen = Some(active);
        let kept = self
            .shown
            .as_ref()
            .and_then(|s| tabs.tabs.iter().position(|t| t == s));
        let index = match (changed, kept, self.index) {
            _ if n == 0 => None,
            (true, _, _) | (false, None, None) => tabs.clamp(active),
            (false, Some(k), _) => Some(k),
            (false, None, Some(i)) => Some(i.min(n - 1)),
        };
        self.index = index;
        self.shown = index.map(|i| tabs.tabs[i].clone());
    }

    pub fn pick(&mut self, tabs: &Tabs, k: usize) {
        if let Some(t) = tabs.tabs.get(k) {
            self.index = Some(k);
            self.shown = Some(t.clone());
        }
    }

    pub fn nav(&mut self, tabs: &Tabs, nav: Nav) {
        let Some(i) = self.index else { return };
        match nav {
            Nav::Left => self.pick(tabs, i.saturating_sub(1)),
            Nav::Right => self.pick(tabs, i + 1),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Map, Value};

    use super::{Held, Tabs};

    #[test]
    fn active_from_a_logic_array_shows_the_tab_its_element_holds_clamped() {
        let every = deep_canvas::grammar::FLICKS_PER_SECOND / 10;
        let items: Map<String, Value> = ["p0", "p1", "p2"]
            .iter()
            .map(|id| (id.to_string(), json!({"kind": "rect@1"})))
            .collect();
        let params =
            json!({"box": [0, 0, 300, 200], "tabs": ["p0", "p1", "p2"], "active": "story.page"});
        let tabs = Tabs::of(&params, &items).expect("the tabs read");
        let arrays = json!({"story.page": {"type": "i32", "count": 1, "every": every, "linear": false, "steps": [
            {"step": 0, "changed": [[0, 1]], "values": [[0, [1]]]},
            {"step": 3, "changed": [[0, 1]], "values": [[0, [7]]]},
        ]}});
        let mut held = Held::default();
        let mut shown_at = |t: i64| {
            held.sync(&tabs, tabs.active_at(Some(&arrays), t));
            held.shown.clone()
        };
        assert_eq!(shown_at(every).as_deref(), Some("p1"));
        assert_eq!(shown_at(4 * every).as_deref(), Some("p2"));
    }
}
