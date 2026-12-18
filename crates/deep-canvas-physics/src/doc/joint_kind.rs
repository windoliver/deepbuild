#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JointKind {
    Fixed,
    Ball,
    Hinge,
    Slider,
    Distance,
    Rope,
    Gear,
    Rack,
    Pulley,
}

impl JointKind {
    pub fn couples(self, kinematic: bool) -> bool {
        match self {
            JointKind::Gear | JointKind::Rack => true,
            JointKind::Pulley => !kinematic,
            _ => false,
        }
    }

    pub fn name(self) -> String {
        format!("{self:?}").to_lowercase()
    }
}
