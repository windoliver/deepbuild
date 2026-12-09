use serde_json::Value;

use super::{Applies, Operator, Per, Registrar, StepRate};

pub type AppliesIds = fn(&Value) -> std::collections::HashSet<String>;
pub type AppliesIn<'a> = Box<dyn Fn(&str, &Value) -> bool + Send + Sync + 'a>;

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
    pub fn applies_ids(&mut self, ids: AppliesIds) -> &mut Self {
        self.applies_ids = Some(ids);
        self
    }

    pub fn applies_in<'a>(&self, doc: &'a Value) -> AppliesIn<'a> {
        match (self.applies_ids, self.applies) {
            (Some(ids), _) => {
                let ids = ids(doc);
                Box::new(move |id, _| ids.contains(id))
            }
            (None, Some(applies)) => Box::new(move |id, item| applies(doc, id, item)),
            (None, None) => Box::new(|_, _| true),
        }
    }

    pub fn steps(&mut self, flicks: i64) -> &mut Self {
        self.step = Some(flicks);
        self.per = Per::Document;
        self
    }

    pub fn steps_at(&mut self, flicks: i64, rate: StepRate) -> &mut Self {
        self.rate = Some(rate);
        self.steps(flicks)
    }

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
