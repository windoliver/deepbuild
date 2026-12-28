use std::{env, fs, path::Path};

const DRAWS: &str = "pub(super) fn page(";

fn field<'a>(row: &'a str, key: &str) -> Option<&'a str> {
    let start = row.find(&format!("\"{key}\": \""))? + key.len() + 5;
    Some(&row[start..start + row[start..].find('"')?])
}

fn main() {
    let dir = env::var("CARGO_MANIFEST_DIR").expect("cargo names the crate's folder");
    let dir = Path::new(&dir);
    println!("cargo:rerun-if-changed=pages.json");
    println!("cargo:rerun-if-changed=src/pages");
    let table = fs::read_to_string(dir.join("pages.json")).expect("pages.json is the page table");
    let mut modules = String::new();
    let mut drawn = String::new();
    for row in table.split("{ \"name\"").skip(1) {
        let row = format!("\"name\"{row}");
        let (Some(name), Some(address)) = (field(&row, "name"), field(&row, "address")) else {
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
