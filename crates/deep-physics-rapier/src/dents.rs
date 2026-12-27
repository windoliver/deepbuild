use std::collections::BTreeMap;

use deep_canvas_physics::backend::{rotate, Canonical, PanelState};
use deep_canvas_physics::doc::{deepest, Dent, Dents, Refusal, World};
use deep_canvas_physics::occurrence::{Payload, Raw};
use serde_json::json;

use crate::{Rapier, Twin};

const TAG: &[u8] = b"deep.dents@1";

pub(crate) const FIELDS: [&str; 7] = [
    "dent_at_x",
    "dent_at_y",
    "dent_at_z",
    "dent_inward_x",
    "dent_inward_y",
    "dent_inward_z",
    "dent_speed",
];

struct Dented {
    dents: Dents,
    since: Vec<Dent>,
    unrepaired: Vec<Dent>,
    panels: Vec<PanelState>,
}

impl Dented {
    fn draw(&mut self, body: &str) {
        let panel = |item: &String| {
            let offsets = self.dents.offsets(item, &self.since);
            let into = self.dents.panels.get(item);
            PanelState {
                id: format!("{body}#{item}"),
                deepest: deepest(&offsets),
                offsets: offsets
                    .iter()
                    .map(|o| into.map_or(*o, |p| p.into_item(*o)).map(|x| x as f32))
                    .collect(),
            }
        };
        self.panels = self.dents.items.iter().map(panel).collect();
    }
}

pub(crate) fn unresolved(w: &World) -> Vec<Refusal> {
    let dented = w
        .bodies
        .iter()
        .filter_map(|(id, b)| Some((id, b.dents.as_ref()?)));
    dented
        .flat_map(|(id, d)| {
            let items = d.items.iter().enumerate();
            let bare = items.filter(move |(_, item)| !d.panels.contains_key(*item));
            bare.map(move |(i, item)| Refusal {
                code: "ref_unresolved",
                path: format!("bodies/{id}/dents/items/{i}"),
                actual: json!(item),
                what: format!("body {id} dents {item}, whose vertices come from the world's scene and its stored files, and this world is read without them"),
            })
        })
        .collect()
}

#[derive(Default)]
pub(crate) struct Bodywork {
    held: BTreeMap<String, Dented>,
    twin: Twin,
    sought: bool,
}

impl Bodywork {
    pub(crate) fn build(&mut self, w: &World, twin: Twin) {
        self.held.clear();
        (self.twin, self.sought) = (twin, false);
        for (id, b) in &w.bodies {
            let Some(dents) = &b.dents else { continue };
            let mut dents = dents.clone();
            if twin == Twin::DentUncapped {
                dents.cap = f64::MAX;
            }
            let mut dented = Dented {
                dents,
                since: Vec::new(),
                unrepaired: Vec::new(),
                panels: Vec::new(),
            };
            dented.draw(id);
            self.held.insert(id.clone(), dented);
        }
    }

    pub(crate) fn repair(&mut self, id: &str) -> bool {
        let Some(d) = self.held.get_mut(id) else {
            return false;
        };
        let drawn_only = self.twin == Twin::RepairOffTrack;
        if drawn_only && self.sought {
            return true;
        }
        let taken = std::mem::take(&mut d.since);
        if drawn_only {
            d.unrepaired.extend(taken);
        }
        d.draw(id);
        true
    }

    pub(crate) fn panels(&self) -> Vec<PanelState> {
        self.held.values().flat_map(|d| d.panels.clone()).collect()
    }

    pub(crate) fn canonical(&self) -> impl Iterator<Item = Canonical> + '_ {
        self.held.iter().flat_map(|(id, d)| {
            d.since.iter().map(move |dent| Canonical {
                id: id.clone(),
                values: dent.numbers().map(|x| x as f32).to_vec(),
                names: &FIELDS,
            })
        })
    }

    pub(crate) fn bytes(&self) -> Vec<u8> {
        let whole = |d: &Dented| -> Vec<[f64; 7]> {
            d.unrepaired
                .iter()
                .chain(&d.since)
                .map(Dent::numbers)
                .collect()
        };
        let held: BTreeMap<&String, Vec<[f64; 7]>> = self
            .held
            .iter()
            .map(|(id, d)| (id, whole(d)))
            .filter(|(_, d)| !d.is_empty())
            .collect();
        if held.is_empty() {
            return Vec::new();
        }
        let body = crate::frame::encode(&held);
        [TAG, &(body.len() as u64).to_le_bytes(), &body].concat()
    }

    pub(crate) fn restore<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
        let (mut held, mut after): (BTreeMap<String, Vec<[f64; 7]>>, _) = (BTreeMap::new(), rest);
        if let Some(tagged) = rest.strip_prefix(TAG) {
            let (len, tagged) = tagged.split_at(8.min(tagged.len()));
            let n = u64::from_le_bytes(len.try_into().unwrap_or([0; 8])) as usize;
            let (body, rest) = tagged.split_at(n.min(tagged.len()));
            held = crate::frame::decode(body).unwrap_or_default();
            after = rest;
        }
        self.sought = true;
        for (id, d) in &mut self.held {
            let dents = held.remove(id).unwrap_or_default();
            d.since = dents.into_iter().map(Dent::of).collect();
            d.unrepaired.clear();
            d.draw(id);
        }
        after
    }
}

impl Rapier {
    pub(crate) fn dent(&mut self) {
        let ids: Vec<String> = self.bodywork.held.keys().cloned().collect();
        for id in ids {
            let Some(h) = self.handle_of(&id) else {
                continue;
            };
            let rb = &self.world.bodies[h];
            let (at, q) = (crate::back(rb.translation()), rb.rotation());
            let turn = [q.x, q.y, q.z, q.w].map(f64::from);
            let back = [-turn[0], -turn[1], -turn[2], turn[3]];
            let struck = |raw: &Raw| {
                let Payload::Hit {
                    point,
                    normal,
                    speed,
                    ..
                } = &raw.payload
                else {
                    return None;
                };
                let toward = match (raw.a == id, raw.b.as_ref() == Some(&id)) {
                    (true, _) => -1.0,
                    (_, true) => 1.0,
                    _ => return None,
                };
                let inward = match self.twin {
                    Twin::DentWorldDown => [0.0, -1.0, 0.0],
                    _ => normal.map(|x| toward * f64::from(x)),
                };
                let off = [0, 1, 2].map(|i| f64::from(point[i]) - at[i]);
                Some(Dent {
                    point: rotate(back, off),
                    inward: rotate(back, inward),
                    speed: f64::from(*speed),
                })
            };
            let mut new: Vec<Dent> = self.last.iter().filter_map(struck).collect();
            let Some(d) = self.bodywork.held.get_mut(&id) else {
                continue;
            };
            new.retain(|dent| d.dents.reaches(dent));
            if new.is_empty() {
                continue;
            }
            new.sort_by(|x, y| {
                let pairs = x.numbers().into_iter().zip(y.numbers());
                pairs.fold(std::cmp::Ordering::Equal, |o, (x, y)| {
                    o.then(x.total_cmp(&y))
                })
            });
            d.since.extend(new);
            d.draw(&id);
        }
    }
}
