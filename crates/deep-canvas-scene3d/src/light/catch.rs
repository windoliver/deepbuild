#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Catch {
    pub strength: f64,
    pub around: bool,
}

impl Catch {
    pub(super) fn of(kept: &str, strength: f64) -> Self {
        Catch {
            strength: strength.clamp(0.0, 1.0),
            around: kept == "shadow_and_ao",
        }
    }
}
