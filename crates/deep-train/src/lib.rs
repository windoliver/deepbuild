use deep_logic::driver::Worlds;
use serde_json::Value;

fn beside(doc: &Value, piece: &mut Value) -> Result<Option<Box<dyn Worlds>>, Value> {
    let worlds = deep_play::beside::Beside::of(doc, piece)?;
    Ok(worlds.map(|w| Box::new(w) as Box<dyn Worlds>))
}

pub fn answer(text: &str) -> String {
    deep_logic::train::answer(text, beside)
}

#[cfg(target_arch = "wasm32")]
mod wasm;
