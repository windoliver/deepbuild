use super::Layer3;

impl Layer3 {
    pub(crate) fn draws_nothing(&self) -> bool {
        self.solids.is_empty()
            && self.lines.is_empty()
            && self.points.is_empty()
            && self.labels.is_empty()
            && self.images.is_empty()
            && self.puffs.is_empty()
    }

    pub fn items(&self) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        out.extend(self.solids.iter().map(|s| s.id.clone()));
        out.extend(self.lines.iter().map(|s| s.id.clone()));
        out.extend(self.points.iter().map(|s| s.id.clone()));
        out.extend(self.labels.iter().map(|s| s.id.clone()));
        out.extend(self.images.iter().map(|s| s.id.clone()));
        out.extend(self.puffs.iter().map(|s| s.id.clone()));
        out
    }
}
