use crate::program::{Program, State, TRANSFORM};

impl Program {
    pub fn scalar_keys(&self, owner: &str, path: &[&str]) -> Option<impl Fn(i64) -> f64 + '_> {
        let item = self.items.iter().position(|id| id == owner)?;
        let field = self
            .fields
            .iter()
            .find(|f| f.item == Some(item) && f.path == path)?;
        let slot = field.slot;
        if field.width != 1 || !field.written || !self.time_only(slot) || self.quantize.is_some() {
            return None;
        }
        let mut writers = self
            .channels
            .iter()
            .enumerate()
            .filter(|(_, &(at, width))| (at..at + width).contains(&slot));
        let (index, &(_, 1)) = writers.next()? else {
            return None;
        };
        let ch = &self.motion.channels[index];
        if writers.next().is_some()
            || ch.ty != crate::doc::ValueType::F32
            || !ch.modifiers.is_empty()
            || self.channel_follows[index].is_some()
        {
            return None;
        }
        Some(move |t| {
            let t = self.motion.item_time(&ch.target.owner, self.position(t).0);
            let mut value = [0.0];
            ch.read(t, &mut value);
            value[0]
        })
    }

    pub fn channels_within(&self, free: &[bool]) -> Vec<bool> {
        self.channels
            .iter()
            .map(|&(slot, width)| width > 0 && (slot..slot + width).all(|s| loose(free, s)))
            .collect()
    }

    pub fn agrees_but(&self, a: &State, b: &State, free: &[bool], channels: &[bool]) -> bool {
        let same = |x: &f64, y: &f64| x.to_bits() == y.to_bits();
        let slots = a.slots.len() == b.slots.len()
            && (0..a.slots.len()).all(|s| loose(free, s) || same(&a.slots[s], &b.slots[s]));
        let run =
            |k: usize| self.values[k]..self.values.get(k + 1).copied().unwrap_or(self.values_len);
        let values = a.values.len() == b.values.len()
            && (0..a.values.len()).all(|i| {
                let owner = (i < self.values_len)
                    .then(|| {
                        self.values
                            .partition_point(|&start| start <= i)
                            .checked_sub(1)
                    })
                    .flatten()
                    .filter(|&k| run(k).contains(&i));
                owner.is_some_and(|k| channels.get(k) == Some(&true))
                    || same(&a.values[i], &b.values[i])
            });
        let per_channel = |k: usize| {
            channels.get(k) == Some(&true)
                || (a.iterations.get(k) == b.iterations.get(k)
                    && a.follow.get(k) == b.follow.get(k)
                    && a.last.get(k) == b.last.get(k))
        };
        let channel_parts = a.iterations.len() == b.iterations.len()
            && a.follow.len() == b.follow.len()
            && a.last.len() == b.last.len()
            && (0..a.iterations.len().max(a.follow.len()).max(a.last.len())).all(per_channel);
        slots
            && values
            && channel_parts
            && a.locals == b.locals
            && a.cameras == b.cameras
            && a.degenerate == b.degenerate
            && a.previous == b.previous
            && a.reports.len() == b.reports.len()
            && a.reports
                .iter()
                .zip(&b.reports)
                .all(|(x, y)| x.0 == y.0 && same(&x.1, &y.1))
    }
}

fn loose(free: &[bool], slot: usize) -> bool {
    free.get(slot / TRANSFORM) == Some(&true)
}
