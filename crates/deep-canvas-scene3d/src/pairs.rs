use std::borrow::Cow;
use std::collections::BTreeMap;

use crate::cut::inverse;
use crate::scene::{matmul, Affine3, Motion, MotionSolid, Scene, Solid};

pub(crate) type Place = (String, Affine3);

impl Scene {
    pub fn keyed_solids(&self) -> impl Iterator<Item = (Cow<'_, str>, &Solid)> {
        let mut before: Option<(&str, usize)> = None;
        (self.layers.iter().flat_map(|l| &l.solids)).map(move |s| {
            let nth = match before {
                Some((id, n)) if id == s.id => n + 1,
                _ => 0,
            };
            before = Some((s.id.as_str(), nth));
            let key = match nth {
                0 => Cow::Borrowed(s.id.as_str()),
                n => Cow::Owned(format!("{}\0{n}", s.id)),
            };
            (key, s)
        })
    }

    pub fn solids_by_key(&self) -> BTreeMap<Cow<'_, str>, &Solid> {
        self.keyed_solids().collect()
    }

    pub fn traced_solids(&self) -> impl Iterator<Item = &Solid> {
        let mut finer: Option<&str> = None;
        (self.layers.iter().flat_map(|l| &l.solids)).filter(move |s| match s.mask {
            Some(m) if m.lower => !m.pair && finer != Some(s.id.as_str()),
            Some(_) => {
                finer = Some(s.id.as_str());
                true
            }
            None => true,
        })
    }

    pub(crate) fn places(&self) -> Vec<Place> {
        self.keyed_solids()
            .map(|(key, s)| (key.into_owned(), s.model))
            .collect()
    }
}

impl Motion {
    pub(crate) fn carried(&self, given: &[Place], from: &[usize], drawn: &Scene) -> Motion {
        let solids = (drawn.keyed_solids().zip(from)).filter_map(|((key, d), from)| {
            let (of, at) = &given[*from];
            let travel = self.solids.get(of)?;
            let mut sides = [travel.open, travel.close];
            if d.model != *at {
                let within = matmul(&inverse(at), &d.model);
                sides = sides.map(|side| matmul(&side, &within));
            }
            let vertices = d.mesh.as_ref().map_or(0, |m| m.positions.len());
            let meshes = (travel.meshes.as_ref()).filter(|(o, _)| o.positions.len() == vertices);
            let [open, close] = sides;
            let meshes = meshes.cloned();
            Some((
                key.into_owned(),
                MotionSolid {
                    open,
                    close,
                    meshes,
                },
            ))
        });
        Motion {
            open: self.open.clone(),
            close: self.close.clone(),
            solids: solids.collect(),
            ..*self
        }
    }
}
