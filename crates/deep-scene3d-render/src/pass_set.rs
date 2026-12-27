use deep_canvas_scene3d::module::{
    DOF_PASS, FLARE_PASS, HELD_PASS, INSET_UNLIT_PASS, INSET_VIEW_PASS, LOCAL_TONE_PASS,
    MIRROR_PASS, WATER_PASS,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PassSet(u16);

impl PassSet {
    pub const MIRROR: PassSet = PassSet(1);
    pub const FLARE: PassSet = PassSet(1 << 1);
    pub const WATER: PassSet = PassSet(1 << 2);
    pub const GLASS: PassSet = PassSet(1 << 3);
    pub const PER_PIXEL: PassSet = PassSet(1 << 4);
    pub const SUBSURFACE: PassSet = PassSet(1 << 5);
    pub const MOTION: PassSet = PassSet(1 << 6);
    pub const DOF: PassSet = PassSet(1 << 7);
    pub const LOCAL_TONE: PassSet = PassSet(1 << 8);
    pub const VIEWS: PassSet = PassSet(1 << 9);
    pub const HELD: PassSet = PassSet(1 << 10);
    pub const READ_BACK: PassSet = PassSet(1 << 11);
    pub const DRAWN: PassSet = PassSet((1 << 11) - 1);
    pub const ALL: PassSet = PassSet(PassSet::DRAWN.0 | PassSet::READ_BACK.0);

    pub const fn has(self, pass: PassSet) -> bool {
        self.0 & pass.0 == pass.0
    }

    pub fn unrecorded(self) -> Vec<&'static str> {
        let charged = [
            (PassSet::MIRROR, MIRROR_PASS),
            (PassSet::FLARE, FLARE_PASS),
            (PassSet::WATER, WATER_PASS),
            (PassSet::DOF, DOF_PASS),
            (PassSet::LOCAL_TONE, LOCAL_TONE_PASS),
            (PassSet::VIEWS, INSET_VIEW_PASS),
            (PassSet::VIEWS, INSET_UNLIT_PASS),
            (PassSet::HELD, HELD_PASS),
        ];
        charged
            .into_iter()
            .filter(|(pass, _)| !self.has(*pass))
            .map(|(_, name)| name)
            .collect()
    }
}
