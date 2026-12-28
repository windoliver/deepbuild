use crate::MASK_DUMP;

pub(crate) fn mask_dump_source(scene: &str) -> Option<String> {
    let start = scene.find("// Issue #425: a band's mask")?;
    let end = scene.find("// End of #425's band masks.")?;
    Some(format!("{}\n{MASK_DUMP}", &scene[start..end]))
}
