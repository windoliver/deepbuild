use super::*;

impl Hub<'_> {
    pub(super) fn import_question(&self, kind: &str, check: &Value) -> Option<String> {
        let profile = check["profile"]
            .as_str()
            .filter(|_| kind == "asset.import")?;
        let sealed = &self.startup.sealed;
        let row = &sealed
            .registry(deep_canvas_scene3d::profiles::ENGINE)?
            .entry(profile)?
            .value;
        if check["format"] == "fbx" {
            return Some(format!("The {profile} import reads an FBX, and no export writes one: convert the {profile} glb to FBX yourself, or check the glb?"));
        }
        (row["check"]["decision"] == true).then(|| {
            format!(
                "The {profile} import runs {}, which waits for a person ({}): run it yourself, or leave {profile} unchecked?",
                row["check"]["tool"].as_str().unwrap_or("its importer"),
                row["check"]["why"].as_str().unwrap_or("its check says so")
            )
        })
    }
}
