use deep_gpu::device::Device;

use crate::cull::{self, view_name};
use crate::{read_list, Renderer};

impl Renderer {
    pub fn read_kept_items(&self, device: &Device) -> Vec<(String, Vec<String>)> {
        let hidden = self.hidden_from_camera(device);
        let mut views: Vec<usize> = vec![cull::CAMERA];
        if self.shadow.clip.is_some() {
            views.push(cull::KEY_MAP);
        }
        views.extend((0..self.cascaded.list.len()).map(|i| cull::CASCADES + i));
        let mut out: Vec<(String, Vec<String>)> =
            views.iter().map(|k| (view_name(*k), Vec::new())).collect();
        let mut seen = Vec::new();
        for id in &self.order {
            let Some(batch) = self.batches.get(id) else {
                continue;
            };
            let sets = batch
                .solids
                .iter()
                .map(|s| (s, false))
                .chain(batch.casters.iter().map(|s| (s, true)));
            for ((key, set), caster) in sets {
                if set.cull.is_some() && key.3 != 0 {
                    continue;
                }
                let owners = &set.owners[..set.count.min(set.owners.len())];
                seen.extend(owners.iter().cloned());
                for (slot, k) in views.iter().enumerate() {
                    let drawn: Vec<String> =
                        match set.cull.as_ref().and_then(|c| c.views[*k].as_ref()) {
                            _ if caster && *k == cull::CAMERA => Vec::new(),
                            Some(view) => read_list(device, view)
                                .iter()
                                .filter_map(|r| owners.get(*r as usize).cloned())
                                .collect(),
                            None => owners.to_vec(),
                        };
                    out[slot].1.extend(drawn);
                }
            }
            let clear = &batch.clear.owners[..batch.clear.count.min(batch.clear.owners.len())];
            seen.extend(clear.iter().cloned());
            let drawn = clear.iter().zip(&batch.clear_draws);
            out[0].1.extend(
                drawn
                    .filter(|(_, (_, kind))| *kind != crate::left_out::KIND)
                    .map(|(owner, _)| owner.clone()),
            );
        }
        for probe in &self.probe_ids {
            let kept = seen
                .iter()
                .filter(|o| !hidden.contains(*o))
                .cloned()
                .collect();
            out.push((format!("probe:{probe}"), kept));
        }
        out
    }
}
