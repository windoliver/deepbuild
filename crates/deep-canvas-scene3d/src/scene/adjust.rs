#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Adjust3 {
    pub opacity: f64,
    pub exposure: f64,
    pub contrast: f64,
    pub gamma: f64,
    pub hue: f64,
    pub saturation: f64,
    pub brightness: f64,
    pub tint: Option<[f64; 3]>,
    pub invert: bool,
}

impl Adjust3 {
    pub fn colors(&self) -> bool {
        self.exposure != 0.0
            || self.contrast != 1.0
            || self.gamma != 1.0
            || self.hue != 0.0
            || self.saturation != 1.0
            || self.brightness != 1.0
            || self.tint.is_some()
            || self.invert
    }
}
