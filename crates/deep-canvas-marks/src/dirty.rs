//! Dirty classes for 2D (canvas primitives: Dirty classes; Invalidation and damage): per item and
//! class a change epoch, so a consumer reruns only for what changed since its last run. A change
//! is stamped where it's written (#4426): `at` is transform, `visible` and creation or deletion are
//! presence, paint and color adjustments are shading, a text's words, font, size, weight and box
//! are text, any other param is geometry, a bound value's reading is reading, and a change that
//! came only from the clock is also time. A changed item marks its ancestors, so propagation skips
//! clean subtrees. Epochs decide only when to recompute and never enter a content key.

use std::collections::{BTreeMap, VecDeque};

use serde_json::{Map, Value};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Class {
    Transform,
    Geometry,
    Shading,
    Presence,
    Text,
    Reading,
    Time,
}

impl Class {
    pub fn name(self) -> &'static str {
        match self {
            Class::Transform => "transform",
            Class::Geometry => "geometry",
            Class::Shading => "shading",
            Class::Presence => "presence",
            Class::Text => "text",
            Class::Reading => "reading",
            Class::Time => "time",
        }
    }
}

/// The text kind's params the shaper reads.
const TEXT_PARAMS: [&str; 8] = [
    "text", "font", "size", "weight", "style", "box", "numerals", "align",
];

/// The class a changed field of an item of `kind` falls in (each kind's `dirty: {path → class}`).
pub fn class_of(kind: &str, field: &[&str]) -> Class {
    match field {
        ["at", ..] => Class::Transform,
        ["visible", ..] => Class::Presence,
        ["adjust", ..] | ["params", "paint", ..] => Class::Shading,
        ["params", name, ..] if kind == "text@1" && TEXT_PARAMS.contains(name) => Class::Text,
        _ => Class::Geometry,
    }
}

fn classes<'v>(
    kind: &str,
    a: Option<&'v Value>,
    b: Option<&'v Value>,
    at: [&'v str; 2],
    depth: usize,
    out: &mut impl FnMut(Class),
) {
    match (a, b) {
        (Some(Value::Object(x)), Some(Value::Object(y))) => {
            let mut deeper = |k: &'v str| {
                let mut next = at;
                if depth < 2 {
                    next[depth] = k;
                }
                classes(kind, x.get(k), y.get(k), next, depth + 1, out);
            };
            x.keys().for_each(|k| deeper(k));
            y.keys()
                .filter(|k| !x.contains_key(*k))
                .for_each(|k| deeper(k));
        }
        (x, y) if x != y => out(class_of(kind, &at[..depth.min(2)])),
        _ => {}
    }
}

/// The classes `old` changing to `new` falls in, either missing when created or deleted.
pub fn changed(
    old: Option<&Value>,
    new: Option<&Value>,
    by_clock: bool,
    out: &mut impl FnMut(Class),
) {
    if old.is_none() != new.is_none() {
        return out(Class::Presence);
    }
    let kind = new
        .or(old)
        .and_then(|i| i.get("kind"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let mut any = false;
    classes(kind, old, new, ["", ""], 0, &mut |c| {
        any = true;
        out(c);
    });
    if by_clock && any {
        out(Class::Time);
    }
}

fn ancestors<'a>(items: &'a Map<String, Value>, item: &str) -> impl Iterator<Item = &'a str> {
    let parent = |id: &str| items.get(id)?.get("parent")?.as_str();
    std::iter::successors(parent(item), move |p| parent(p)).take(items.len())
}

const LOG_MARKS: usize = 1 << 14;

type SlotClassEpochOwn = (u32, Class, u32, bool);

#[derive(Clone, Debug, Default)]
pub struct Dirty {
    epoch: u32,
    slots: BTreeMap<String, u32>,
    ids: Vec<String>,
    changed_at: Vec<[u32; 7]>,
    log: VecDeque<SlotClassEpochOwn>,
    dropped: u32,
    visited: u64,
}

impl Dirty {
    pub fn epoch(&self) -> u32 {
        self.epoch
    }

    fn slot(&mut self, id: &str) -> u32 {
        if let Some(&s) = self.slots.get(id) {
            return s;
        }
        let s = u32::try_from(self.ids.len()).unwrap_or(u32::MAX);
        self.slots.insert(id.to_string(), s);
        self.ids.push(id.to_string());
        self.changed_at.push([0; 7]);
        s
    }

    fn mark(&mut self, id: &str, class: Class, own: bool) {
        let s = self.slot(id);
        self.changed_at[s as usize][class as usize] = self.epoch;
        if self.log.capacity() == 0 {
            self.log.reserve_exact(LOG_MARKS);
        }
        if self.log.len() == LOG_MARKS {
            if let Some((_, _, e, _)) = self.log.pop_front() {
                self.dropped = e;
            }
        }
        self.log.push_back((s, class, self.epoch, own));
        self.visited += 1;
    }

    /// A removal is stamped before its item leaves `items`, an addition after it enters.
    pub fn stamp(&mut self, items: &Map<String, Value>, item: &str, class: Class) {
        self.epoch += 1;
        self.mark(item, class, true);
        for p in ancestors(items, item) {
            self.mark(p, class, false);
        }
    }

    /// None once the log no longer reaches back to `epoch`.
    pub fn since(&self, epoch: u32) -> Option<impl Iterator<Item = (&str, Class, bool)>> {
        if self.dropped > epoch {
            return None;
        }
        let from = self.log.partition_point(|m| m.2 <= epoch);
        Some(
            self.log
                .range(from..)
                .map(|&(s, c, _, own)| (self.ids[s as usize].as_str(), c, own)),
        )
    }

    pub fn visited(&self) -> u64 {
        self.visited
    }

    /// Whether `item`'s `class` changed after a consumer's `last_run` epoch.
    pub fn changed_since(&self, item: &str, class: Class, last_run: u32) -> bool {
        self.slots
            .get(item)
            .is_some_and(|&s| self.changed_at[s as usize][class as usize] > last_run)
    }

    /// Whether any class of `item` changed after `last_run`.
    pub fn any_since(&self, item: &str, last_run: u32) -> bool {
        self.slots
            .get(item)
            .is_some_and(|&s| self.changed_at[s as usize].iter().any(|&e| e > last_run))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[derive(Default)]
    struct Frames {
        dirty: Dirty,
        items: Map<String, Value>,
        shown: BTreeMap<String, String>,
    }

    impl Frames {
        fn next(
            &mut self,
            v: &Value,
            shown: &[(&str, &str)],
            by_clock: bool,
        ) -> Vec<(String, Class)> {
            let items = v.as_object().cloned().unwrap();
            let from = self.dirty.epoch();
            let ids: Vec<String> = items.keys().chain(self.items.keys()).cloned().collect();
            for id in &ids {
                let (old, new) = (self.items.get(id), items.get(id));
                let mut found = Vec::new();
                changed(old, new, by_clock, &mut |c| found.push(c));
                let within = if new.is_some() { &items } else { &self.items };
                for c in found {
                    self.dirty.stamp(within, id, c);
                }
            }
            let shown: BTreeMap<String, String> = shown
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect();
            for id in shown.keys().chain(self.shown.keys()) {
                if shown.get(id) != self.shown.get(id) {
                    self.dirty.stamp(&items, id, Class::Reading);
                }
            }
            (self.items, self.shown) = (items, shown);
            let mut out: Vec<(String, Class)> = self
                .dirty
                .since(from)
                .unwrap()
                .map(|(id, c, _)| (id.to_string(), c))
                .collect();
            out.sort();
            out.dedup();
            out
        }
    }

    #[test]
    fn each_kind_of_change_stamps_its_own_class() {
        let base = json!({
            "card": {"kind": "rect@1", "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0, 0]}},
            "title": {"kind": "text@1", "params": {"text": "Ready", "size": 13}, "parent": "card"},
        });
        let mut frames = Frames::default();
        let first = frames.next(&base, &[], false);
        assert!(
            first.iter().all(|(_, c)| *c == Class::Presence),
            "everything is new: {first:?}"
        );
        let mut next = base.clone();
        next["card"]["at"]["pos"][0] = json!(5);
        assert_eq!(
            frames.next(&next, &[], false),
            vec![("card".into(), Class::Transform)]
        );
        next["card"]["params"]["paint"]["fill"]["role"] = json!("accent");
        assert_eq!(
            frames.next(&next, &[], false),
            vec![("card".into(), Class::Shading)]
        );
        next["card"]["params"]["box"][2] = json!(20);
        assert_eq!(
            frames.next(&next, &[], false),
            vec![("card".into(), Class::Geometry)]
        );
        next["title"]["params"]["text"] = json!("Blocked");
        assert_eq!(
            frames.next(&next, &[], false),
            vec![("card".into(), Class::Text), ("title".into(), Class::Text)]
        );
        next["title"]["params"]["style"] = json!("italic");
        assert_eq!(
            frames.next(&next, &[], false),
            vec![("card".into(), Class::Text), ("title".into(), Class::Text)]
        );
        assert!(frames
            .next(&next, &[("title", "1,234")], false)
            .contains(&("title".into(), Class::Reading)));
        next["card"]["at"]["pos"][0] = json!(6);
        let by_clock = frames.next(&next, &[("title", "1,234")], true);
        assert!(
            by_clock.contains(&("card".into(), Class::Transform))
                && by_clock.contains(&("card".into(), Class::Time))
        );
        let mut gone = next.clone();
        gone.as_object_mut().unwrap().remove("title");
        assert!(frames
            .next(&gone, &[], false)
            .contains(&("title".into(), Class::Presence)));
    }

    #[test]
    fn an_unchanged_item_is_clean_for_a_consumer_that_ran_after_its_last_change() {
        let mut frames = Frames::default();
        let a =
            json!({"a": {"kind": "rect@1", "params": {}}, "b": {"kind": "rect@1", "params": {}}});
        frames.next(&a, &[], false);
        let ran = frames.dirty.epoch();
        let mut b = a.clone();
        b["b"]["params"] = json!({"box": [1, 1, 1, 1]});
        frames.next(&b, &[], false);
        assert!(!frames.dirty.any_since("a", ran));
        assert!(frames.dirty.changed_since("b", Class::Geometry, ran));
        assert!(!frames.dirty.changed_since("b", Class::Transform, ran));
    }
}
