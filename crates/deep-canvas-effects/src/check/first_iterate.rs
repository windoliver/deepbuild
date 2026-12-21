use std::collections::BTreeMap;

use crate::graph::{self, Step};

pub(super) fn first_iterate(steps: &BTreeMap<String, Step>) -> Option<(&String, &graph::Iterate)> {
    steps
        .iter()
        .find_map(|(id, s)| s.iterate.as_deref().map(|it| (id, it)))
}
