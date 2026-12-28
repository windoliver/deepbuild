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

    pub fn palette_of(&self, doc: &Value) -> std::borrow::Cow<'_, Palette> {
        self.palette(doc.as_object().map_or("light", document_theme))
    }

    pub fn ground_of(&self, doc: &Value) -> Rgb {
        let palette = self.palette_of(doc);
        palette.get("ground").copied().unwrap_or([255; 3])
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
