use std::{env, fs, path::Path};

const DRAWS: &str = "pub(super) fn page(";

fn main() {
    let dir = env::var("CARGO_MANIFEST_DIR").expect("cargo names the crate's folder");
    let dir = Path::new(&dir);
    println!("cargo:rerun-if-changed=pages.json");
    println!("cargo:rerun-if-changed=src/pages");
    let table: serde_json::Value = serde_json::from_str(
        &fs::read_to_string(dir.join("pages.json")).expect("pages.json is the page table"),
    )
    .expect("pages.json is JSON");
    let mut modules = String::new();
    let mut drawn = String::new();
    for row in table["pages"].as_array().expect("pages.json lists pages") {
        let (Some(name), Some(address)) = (row["name"].as_str(), row["address"].as_str()) else {
            continue;
        };
        let file = dir.join(format!("src/pages/{}.rs", name.replace('-', "_")));
        if !fs::read_to_string(&file)
            .is_ok_and(|text| text.lines().any(|line| line.starts_with(DRAWS)))
        {
            continue;
        }
        let module = format!("{}_page", name.replace('-', "_"));
        modules += &format!(
            "#[path = {:?}]\nmod {module};\n",
            file.display().to_string()
        );
        drawn += &format!("    (\"deepbuild/{address}\", {module}::page),\n");
    }
    let out =
        Path::new(&env::var("OUT_DIR").expect("cargo names the build's folder")).join("pages.rs");
    fs::write(
        out,
        format!("{modules}\npub(crate) const DRAWN_PAGES: &[(&str, Drawn)] = &[\n{drawn}];\n"),
    )
    .expect("the page modules are written");
}
