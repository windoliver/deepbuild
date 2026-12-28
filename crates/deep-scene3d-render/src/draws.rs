use deep_canvas_scene3d::scene::{Layer3, Scene, Shape};

use crate::{held_items, Batch, Call, Renderer};

type Row = (String, String, String, u32);

fn named(
    layer: &Layer3,
    batch: &Batch,
    (call, instances): (Call, u32),
    key: &mut (String, Shape),
    row: &mut Row,
) -> bool {
    let (owner, shape) = match call {
        Call::Set(key) => (batch.solids.get(&key).and_then(|s| s.owners.first()), key.0),
        Call::Clear(k) => match batch.clear_draws.get(k) {
            Some(((shape, _), _)) => (batch.clear.owners.get(k), *shape),
            None => (None, Shape::Box),
        },
    };
    let Some(item) = owner.and_then(|o| o.split('#').next()) else {
        return false;
    };
    let names = &layer.draw_names;
    key.0.clear();
    key.0.push_str(item);
    key.1 = shape;
    let mut named = names.get(&*key);
    if named.is_none() {
        key.1 = Shape::Box;
        let first = names
            .range((std::ops::Bound::Included(&*key), std::ops::Bound::Unbounded))
            .next();
        named = first.filter(|((i, _), _)| i == item).map(|(_, n)| n);
    }
    let (mesh, material) = named.map_or((item, ""), |(m, t)| (m.as_str(), t.as_str()));
    for (to, from) in [
        (&mut row.0, item),
        (&mut row.1, mesh),
        (&mut row.2, material),
    ] {
        to.clear();
        to.push_str(from);
    }
    row.3 = instances;
    true
}

impl Renderer {
    pub(crate) fn count_draws(&mut self, scene: &Scene) {
        self.counts.fallbacks = crate::lobe_table::fallbacks_of(scene, self.volumes_off);
        let mut draws = std::mem::take(&mut self.spare_draws);
        let mut drawn = 0;
        for layer in &scene.layers {
            let Some(batch) = self.batches.get(&layer.id).filter(|b| b.bundle.is_some()) else {
                continue;
            };
            for &call in &batch.calls {
                if drawn == draws.len() {
                    draws.push(Default::default());
                }
                let row = &mut draws[drawn];
                drawn += usize::from(named(layer, batch, call, &mut self.draw_key, row));
            }
        }
        draws.truncate(drawn);
        self.counts.draws = draws;
        self.count_held();
    }

    fn count_held(&mut self) {
        (self.counts.held_clears, self.counts.held) = Default::default();
        for layer in self.in_hand.layers() {
            let Some(batch) = self.batches.get(&layer.id).filter(|b| b.bundle.is_some()) else {
                continue;
            };
            let first = self.counts.held.len();
            for &call in &batch.calls {
                let mut row = Row::default();
                if !named(layer, batch, call, &mut self.draw_key, &mut row) {
                    continue;
                }
                let shape = match call.0 {
                    Call::Set(key) => Some(key.0),
                    Call::Clear(k) => batch.clear_draws.get(k).map(|((shape, _), _)| *shape),
                };
                let mesh = shape.and_then(|s| self.meshes.peek(&s));
                let (of, mesh_of, material, instances) = row;
                self.counts.held.push(held_items::Draw {
                    of,
                    mesh: mesh_of,
                    material,
                    instances,
                    triangles: mesh.map_or(0, |m| m.count / 3 * instances),
                });
            }
            let item = match self.counts.held.get(first) {
                Some(d) => d.of.clone(),
                None => layer.ids().next().cloned().unwrap_or_default(),
            };
            self.counts.held_clears.push(item);
        }
    }
}
