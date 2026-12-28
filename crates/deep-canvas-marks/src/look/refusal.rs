use super::Refusal;

impl Refusal {
    pub fn code(&self) -> &'static str {
        match self {
            Refusal::GlyphShared(_) => "status_glyph_shared",
            Refusal::MarkShared { .. } => "status_mark_shared",
            Refusal::Distance { .. } => "status_distance",
            Refusal::NotInk { .. } => "chrome_not_ink",
            Refusal::InkContrast { .. } => "ink_contrast",
            Refusal::FocusContrast { .. } => "focus_contrast",
            Refusal::AccentContrast { .. } => "accent_contrast",
            Refusal::IncreasedContrast { .. } => "increased_contrast",
            Refusal::StatusPair { .. } => "status_pair_distance",
            Refusal::TerminalContrast { .. } => "terminal_contrast",
            Refusal::Contrast { .. } => "status_contrast",
            Refusal::Font(_) => "font_unshippable",
            Refusal::Bad(_) => "bad_look",
            Refusal::Range(_) => "out_of_range",
            Refusal::LitFixedRole(_) => "lit_fixed_role",
        }
    }
}
