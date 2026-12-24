#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Catch {
    pub strength: f64,
    pub around: bool,
}

impl Catch {
    pub(super) fn of(strength: f64, around: bool) -> Self {
        Catch {
            strength: strength.clamp(0.0, 1.0),
            around,
        }
    }
}
