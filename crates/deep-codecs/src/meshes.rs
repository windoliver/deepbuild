use crate::{maps, served, Caps};
use serde_json::{Map, Value};

pub type MeshProbe = fn(&Map<String, Value>, &dyn Fn(&[u8]) -> Result<(), String>) -> Value;

pub fn serve_meshes(role: &str, args: &[String], probe: MeshProbe) -> i32 {
    served(role, args, Some(probe))
}

pub(crate) fn image_check(caps: Caps) -> impl Fn(&[u8]) -> Result<(), String> {
    move |data| {
        let side = |at: usize| {
            u64::from(u32::from_le_bytes(
                data[at..at + 4].try_into().unwrap_or_default(),
            ))
        };
        if maps::is_ktx2(data) && data.len() >= 28 && side(20) * side(24) > caps.max_pixels {
            return Err(format!(
                "a KTX2 of {} × {} pixels, past the worker's {} pixels",
                side(20),
                side(24),
                caps.max_pixels
            ));
        }
        let blocks = match cfg!(target_os = "macos") {
            true => maps::Blocks::Bc,
            false => maps::Blocks::None,
        };
        let ready = || maps::ready(data, maps::Role::Data, None, blocks, false).map(|_| ());
        std::panic::catch_unwind(ready)
            .unwrap_or_else(|_| Err("the transcoder failed on it".into()))
    }
}
