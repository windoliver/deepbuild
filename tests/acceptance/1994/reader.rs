use std::sync::mpsc;
use std::time::Duration;

use deep_canvas_scene3d::gltf;

fn quoted(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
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

fn import_as_json(bytes: &[u8]) -> String {
    let scene = match gltf::import(bytes, "fixture", 0, &|_| None) {
        Ok(scene) => scene,
        Err(fault) => return format!("{{\"refused\":{}}}", quoted(&format!("{fault:?}"))),
    };
    let nodes = scene.nodes.iter().map(|node| {
        let primitives = node.primitives.iter().map(|primitive| {
            let mesh = &primitive.mesh;
            let positions = mesh.positions.iter();
            let f32_bits = mesh.positions.iter();
            format!(
                "{{\"positions\":{},\"f32_bits\":{},\"indices\":{}}}",
                list(positions.map(|p| list(p.iter().map(|v| number(*v))))),
                list(f32_bits.map(|p| list(p.iter().map(|v| (*v as f32).to_bits().to_string())))),
                list(mesh.indices.iter().map(|i| i.to_string())),
            )
        });
        format!("{{\"index\":{},\"primitives\":{}}}", node.index, list(primitives))
    });
    format!("{{\"imported\":{{\"nodes\":{}}}}}", list(nodes))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let within = args.first().and_then(|ms| ms.parse::<u64>().ok());
    let (Some(within), Some(file), None) = (within, args.get(1), args.get(2)) else {
        eprintln!("reader: it takes <milliseconds> <file>");
        std::process::exit(64);
    };
    let bytes = match std::fs::read(file) {
        Ok(bytes) => bytes,
        Err(e) => {
            eprintln!("reader: {file}: {e}");
            std::process::exit(64);
        }
    };
    let (answer, answered) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = answer.send(import_as_json(&bytes));
    });
    // deadline: the import alone must answer within the bound; a walk that never ends reads late
    match answered.recv_timeout(Duration::from_millis(within)) {
        Ok(line) => println!("{line}"),
        Err(mpsc::RecvTimeoutError::Timeout) => println!("{{\"late\":{within}}}"),
        Err(mpsc::RecvTimeoutError::Disconnected) => std::process::exit(101),
    }
}
