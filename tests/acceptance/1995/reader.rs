use deep_canvas_scene3d::gltf;

fn quoted(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if u32::from(c) < 0x20 => out.push_str(&format!("\\u{:04x}", u32::from(c))),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn list(items: impl Iterator<Item = String>) -> String {
    format!("[{}]", items.collect::<Vec<String>>().join(","))
}

fn number(v: f64) -> String {
    if v.is_finite() {
        format!("{v:?}")
    } else {
        "null".to_string()
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (Some(file), None) = (args.first(), args.get(1)) else {
        eprintln!("reader: it takes <file>");
        std::process::exit(64);
    };
    let bytes = match std::fs::read(file) {
        Ok(bytes) => bytes,
        Err(e) => {
            eprintln!("reader: {file}: {e}");
            std::process::exit(64);
        }
    };
    let scene = match gltf::import(&bytes, "fixture", 0, &|_| None) {
        Ok(scene) => scene,
        Err(fault) => {
            println!("{{\"refused\":{}}}", quoted(&format!("{fault:?}")));
            return;
        }
    };
    let nodes = scene.nodes.iter().map(|node| {
        let primitives = node.primitives.iter().map(|primitive| {
            let normals = primitive
                .mesh
                .normals
                .iter()
                .map(|n| list(n.iter().map(|v| number(*v))));
            format!(
                "{{\"index\":{},\"normals\":{}}}",
                primitive.index,
                list(normals)
            )
        });
        format!(
            "{{\"index\":{},\"primitives\":{}}}",
            node.index,
            list(primitives)
        )
    });
    println!("{{\"nodes\":{}}}", list(nodes));
}
