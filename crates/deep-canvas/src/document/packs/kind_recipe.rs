use super::{Pack, Recipe, Resolved};

impl<'a> Resolved<'a> {
    pub fn recipe(&self, kind: &str) -> Option<(&'a Pack, &'a Recipe)> {
        if !kind.contains(['@', '.']) {
            return self.word(kind);
        }
        let (full, major) = kind.rsplit_once('@')?;
        let major: u64 = major.parse().ok()?;
        let (family, _) = full.split_once('.')?;
        let pack = *self.by_name.get(family)?;
        if let Some(k) = pack.kinds.get(kind) {
            return pack.recipes.get(&k.recipe).map(|r| (pack, r));
        }
        let recipe = pack.recipes.get(full)?;
        (recipe.major == major).then_some((pack, recipe))
    }

    fn word(&self, word: &str) -> Option<(&'a Pack, &'a Recipe)> {
        let mut found = self.by_name.values().filter_map(|pack| {
            let target = pack.aliases.get(word)?.get("target")?.as_str()?;
            self.recipe(target).filter(|(p, _)| std::ptr::eq(*p, *pack))
        });
        let first = found.next()?;
        found.next().is_none().then_some(first)
    }
}
