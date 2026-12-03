pub(super) fn sync_diff(ask: &str) -> Option<Vec<(String, String)>> {
    let model = crate::record::call("agents.read", serde_json::json!({}))?;
    let sync = model["syncs"]
        .as_array()?
        .iter()
        .find(|s| s["ask"] == ask)?;
    let text = |value: &serde_json::Value| value.as_str().unwrap_or_default().to_owned();
    Some(
        sync["files"]
            .as_array()?
            .iter()
            .map(|f| {
                (
                    crate::agents::home_path(&text(&f["path"])),
                    text(&f["diff"]),
                )
            })
            .collect(),
    )
}
