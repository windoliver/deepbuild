type Coded = (Vec<Vec<u8>>, Vec<u8>, u32);

#[cfg(target_os = "macos")]
pub(super) fn encode(f32le: &[u8], rate: u32, channels: u16) -> Result<Coded, String> {
    crate::apple::encode_aac(f32le, rate, u32::from(channels))
}

#[cfg(target_os = "linux")]
pub(super) fn encode(f32le: &[u8], rate: u32, channels: u16) -> Result<Coded, String> {
    crate::linux::aac(f32le, rate, channels)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
pub(super) fn encode(_: &[u8], _: u32, _: u16) -> Result<Coded, String> {
    Err("no AAC encoder on this platform".into())
}
