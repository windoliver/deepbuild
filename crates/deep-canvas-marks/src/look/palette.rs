use super::*;

impl Look {
    pub fn palette(&self, theme: &str) -> std::borrow::Cow<'_, Palette> {
        let (colors, alpha) = match theme {
            "dark" => (&self.dark, &self.dark_alpha),
            _ => (&self.light, &self.light_alpha),
        };
        if alpha.is_empty() {
            std::borrow::Cow::Borrowed(colors)
        } else {
            std::borrow::Cow::Owned(over_ground(colors, alpha))
        }
    }

    pub fn type_of(&self, theme: &str) -> &Type {
        match theme {
            "dark" => &self.dark_type,
            _ => &self.light_type,
        }
    }
}

pub fn over_ground(palette: &Palette, alpha: &BTreeMap<String, Rgba>) -> Palette {
    let mut out = palette.clone();
    if let Some(&ground) = palette.get("ground") {
        for (role, &color) in alpha {
            out.insert(role.clone(), over(color, ground));
        }
    }
    out
}
