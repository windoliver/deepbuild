use super::{Operator, Per, Registrar};

impl Registrar {
    pub fn operator(
        &mut self,
        name: &str,
        phase: &str,
        reads: &[&str],
        writes: &[&str],
    ) -> &mut Operator {
        self.operators.push(Operator {
            name: name.into(),
            phase: phase.into(),
            reads: reads.iter().map(|s| s.to_string()).collect(),
            writes: writes.iter().map(|s| s.to_string()).collect(),
            per: Per::Item,
            applies: None,
            applies_ids: None,
            run: None,
            step: None,
            rate: None,
            serial: false,
            blocks: None,
            determinism: "exact",
            keyed: None,
            cost: None,
        });
        self.operators.last_mut().expect("just pushed")
    }
}

impl Operator {
    pub fn fixed_blocks(&mut self, blocks: usize) -> &mut Self {
        self.blocks = Some(blocks.max(1));
        self
    }

    pub fn block_ranges(&self, elements: usize) -> Option<Vec<(usize, usize)>> {
        let blocks = self.blocks?;
        Some(
            (0..blocks)
                .map(|b| (b * elements / blocks, (b + 1) * elements / blocks))
                .map(|(first, end)| (first, end - first))
                .collect(),
        )
    }
}
