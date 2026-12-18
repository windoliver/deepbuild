use crate::program::{Program, State};

pub(crate) fn field_path(item: Option<usize>, owner: &str, field: &[String]) -> Vec<String> {
    match (item, owner.contains('#')) {
        (None, true) => std::iter::once(owner.to_string())
            .chain(field.iter().cloned())
            .collect(),
        _ => field.to_vec(),
    }
}

impl Program {
    pub fn channel_value(&self, state: &State, id: &str) -> Option<f64> {
        let c = self.motion.channels.iter().position(|c| c.id == id)?;
        state.values.get(*self.values.get(c)?).copied()
    }

    pub fn channel_values<'a>(&self, state: &'a State, c: usize) -> Option<&'a [f64]> {
        let start = *self.values.get(c)?;
        let width = self.channels.get(c)?.1;
        state.values.get(start..start + width)
    }
}
