use std::collections::BTreeMap;

use deep_canvas::camera::Vec3;
use deep_canvas_motion::program::{Program, State, TRANSFORM};
use serde_json::{Map, Value};

use super::{adjusted_local, size3, vec3, Affine3};

pub(crate) struct Items<'a> {
    doc: &'a Map<String, Value>,
    written: &'a Map<String, Value>,
    beside: Option<&'a Map<String, Value>>,
    entries: BTreeMap<&'a str, (&'a Value, Option<usize>)>,
    slots: &'a [f64],
    pub(super) rested: BTreeMap<String, (Vec3, Vec3)>,
    pub(super) assemblies: BTreeMap<String, Affine3>,
    pub(crate) held: BTreeMap<String, Affine3>,
    pub(crate) holds: crate::held::Holds,
}

impl<'a> Items<'a> {
    pub(super) fn new(
        doc: &'a Map<String, Value>,
        written: &'a Map<String, Value>,
        state: &'a State,
        program: &Program,
    ) -> Self {
        Items::laid(doc, written, None, state, program)
    }

    pub(super) fn beside(
        doc: &'a Map<String, Value>,
        written: &'a Map<String, Value>,
        beside: &'a Map<String, Value>,
        state: &'a State,
        program: &Program,
    ) -> Self {
        Items::laid(doc, written, Some(beside), state, program)
    }

    fn laid(
        doc: &'a Map<String, Value>,
        written: &'a Map<String, Value>,
        beside: Option<&'a Map<String, Value>>,
        state: &'a State,
        program: &Program,
    ) -> Self {
        let slot: BTreeMap<_, _> = program.items.iter().map(String::as_str).zip(0..).collect();
        let mut entries = BTreeMap::new();
        let mut copies = written.iter().peekable();
        for (id, item) in doc {
            let at = slot.get(id.as_str()).copied().filter(|_| item.is_object());
            let entry = copies.next_if(|(w, _)| *w == id).map(|(_, e)| (e, None));
            let laid = beside
                .and_then(|b| b.get(id))
                .map(|b| (b, at.filter(|_| b.get("at") == item.get("at"))));
            entries.insert(id.as_str(), entry.or(laid).unwrap_or((item, at)));
        }
        for (id, item) in beside.into_iter().flatten() {
            entries.entry(id.as_str()).or_insert((item, None));
        }
        let assemblies = program
            .assemblies
            .iter()
            .enumerate()
            .map(|(i, a)| (a.id.clone(), program.assembly_world(&state.slots, i)))
            .collect();
        Items {
            doc,
            written,
            beside,
            entries,
            slots: &state.slots,
            rested: BTreeMap::new(),
            assemblies,
            held: BTreeMap::new(),
            holds: crate::held::Holds::default(),
        }
    }

    pub(crate) fn get(&self, id: &str) -> Option<&'a Value> {
        self.entries.get(id).map(|e| e.0)
    }

    pub(super) fn contains_key(&self, id: &str) -> bool {
        self.entries.contains_key(id)
    }

    pub(crate) fn iter(&self) -> impl Iterator<Item = (&'a String, &'a Value)> {
        let mut written = self.written.iter().peekable();
        let (doc, beside) = (self.doc, self.beside);
        doc.iter()
            .map(move |(id, item)| match written.next_if(|(w, _)| *w == id) {
                Some((_, evaluated)) => (id, evaluated),
                None => (id, beside.and_then(|b| b.get(id)).unwrap_or(item)),
            })
            .chain(
                beside
                    .into_iter()
                    .flatten()
                    .filter(move |(id, _)| !doc.contains_key(*id)),
            )
    }

    pub(super) fn placed(&self, id: &str) -> Option<(&'a Value, Affine3)> {
        let &(item, _) = self.entries.get(id)?;
        let (pos, rot, sc) = self.at_of(id)?;
        Some((item, adjusted_local(item, pos, rot, sc)))
    }

    pub(crate) fn at_of(&self, id: &str) -> Option<(Vec3, Vec3, Vec3)> {
        let &(item, index) = self.entries.get(id)?;
        let (pos, rot, sc) = match index {
            Some(i) => {
                let slots = &self.slots[i * TRANSFORM..(i + 1) * TRANSFORM];
                let group = |k: usize, default: Vec3| {
                    let s = &slots[3 * k..3 * k + 3];
                    if s.iter().all(|x| x.is_finite()) {
                        [s[0], s[1], s[2]]
                    } else {
                        default
                    }
                };
                (group(0, [0.0; 3]), group(1, [0.0; 3]), group(2, [1.0; 3]))
            }
            None => {
                let at = item.get("at");
                (
                    vec3(at.and_then(|a| a.get("pos"))).unwrap_or([0.0; 3]),
                    vec3(at.and_then(|a| a.get("rot"))).unwrap_or([0.0; 3]),
                    size3(at.and_then(|a| a.get("scale")), [1.0; 3]).unwrap_or([1.0; 3]),
                )
            }
        };
        let (pos, rot) = self.rested.get(id).copied().unwrap_or((pos, rot));
        Some((pos, rot, sc))
    }
}
