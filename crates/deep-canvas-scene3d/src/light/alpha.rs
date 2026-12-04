#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AlphaMode {
    Opaque,
    Mask,
    Blend,
    Add,
}

impl AlphaMode {
    pub fn see_through(self) -> bool {
        matches!(self, AlphaMode::Blend | AlphaMode::Add)
    }

    pub(super) fn read(word: &str) -> Option<AlphaMode> {
        Some(match word {
            "opaque" => AlphaMode::Opaque,
            "mask" => AlphaMode::Mask,
            "blend" => AlphaMode::Blend,
            "add" => AlphaMode::Add,
            _ => return None,
        })
    }
}
