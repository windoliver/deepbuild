pub fn shipped(mut m: deep_canvas::registry::Module) -> deep_canvas::registry::Module {
    let bump = match m.manifest.name.as_str() {
        "logic" => cfg!(feature = "test-logic-version-bump"),
        "sandbox" => cfg!(feature = "test-sandbox-version-bump"),
        _ => false,
    };
    if bump {
        m.manifest.version.minor += 1;
    }
    m
}
