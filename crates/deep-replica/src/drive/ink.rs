pub(super) fn ink() -> [u8; 4] {
    let ink = deep_app::brand::INK;
    [(ink >> 16) as u8, (ink >> 8) as u8, ink as u8, 0xFF]
}
