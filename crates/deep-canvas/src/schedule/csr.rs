#[derive(Clone, Debug, Default)]
pub(super) struct Csr {
    at: Vec<u32>,
    items: Vec<u32>,
}

impl Csr {
    pub(super) fn of(lists: &[Vec<usize>]) -> Csr {
        let mut at = Vec::with_capacity(lists.len() + 1);
        let mut items = Vec::new();
        at.push(0);
        for l in lists {
            items.extend(l.iter().map(|&x| x as u32));
            at.push(items.len() as u32);
        }
        Csr { at, items }
    }

    pub(super) fn get(&self, k: usize) -> impl Iterator<Item = usize> + '_ {
        let (from, to) = match (self.at.get(k), self.at.get(k + 1)) {
            (Some(&a), Some(&b)) => (a as usize, b as usize),
            _ => (0, 0),
        };
        self.items[from..to].iter().map(|&x| x as usize)
    }
}
