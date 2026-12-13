use super::*;

pub(crate) fn shipped_panels() -> Vec<&'static str> {
    // fixed: the shipped panels' IDs, read on first use
    static IDS: std::sync::OnceLock<Vec<&'static str>> = std::sync::OnceLock::new();
    IDS.get_or_init(|| {
        let inventory: Value = serde_json::from_str(include_str!("../../deep-app/inventory.json"))
            .expect("the app's inventory is JSON");
        (inventory["panels"].as_array().into_iter().flatten())
            .filter_map(|p| p["panel"].as_str())
            // fixed: each shipped panel's ID, leaked once as IDS fills
            .map(|id| &*Box::leak(id.to_string().into_boxed_str()))
            .collect()
    })
    .clone()
}
