pub(super) struct Window3 {
    pub(super) size: [u32; 2],
    pub(super) view: [u32; 2],
    pub(super) page: [u8; 3],
    pub(super) card: Option<crate::window::Card>,
}
