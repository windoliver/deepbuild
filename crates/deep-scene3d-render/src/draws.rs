use deep_canvas_scene3d::scene::{Scene, Shape};

use crate::{Call, Renderer};

impl Renderer {
    pub(crate) fn count_draws(&mut self, scene: &Scene) {
        self.counts.fallbacks = crate::lobe_table::fallbacks_of(scene, self.volumes_off);
        let mut draws = std::mem::take(&mut self.spare_draws);
        let mut drawn = 0;
        let key = &mut self.draw_key;
        for layer in &scene.layers {
            let Some(batch) = self.batches.get(&layer.id).filter(|b| b.bundle.is_some()) else {
                continue;
            };
            for &(call, instances) in &batch.calls {
                let (owner, shape) = match call {
                    Call::Set(key) => {
                        (batch.solids.get(&key).and_then(|s| s.owners.first()), key.0)
                    }
                    Call::Clear(k) => match batch.clear_draws.get(k) {
                        Some(((shape, _), _)) => (batch.clear.owners.get(k), *shape),
                        None => (None, Shape::Box),
                    },
                };
                let Some(item) = owner.and_then(|o| o.split('#').next()) else {
                    continue;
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
                if drawn == draws.len() {
                    draws.push(Default::default());
                }
                let row = &mut draws[drawn];
                for (to, from) in [
                    (&mut row.0, item),
                    (&mut row.1, mesh),
                    (&mut row.2, material),
                ] {
                    to.clear();
                    to.push_str(from);
                }
                row.3 = instances;
                drawn += 1;
            }
        }
        draws.truncate(drawn);
        self.counts.draws = draws;
    }
}
