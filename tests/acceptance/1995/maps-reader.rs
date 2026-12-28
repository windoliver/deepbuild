use std::collections::BTreeSet;

use deep_codecs::maps;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (Some(file), None) = (args.first(), args.get(1)) else {
        eprintln!("maps-reader: it takes <file>");
        std::process::exit(64);
    };
    let bytes = match std::fs::read(file) {
        Ok(bytes) => bytes,
        Err(e) => {
            eprintln!("maps-reader: {file}: {e}");
            std::process::exit(64);
        }
    };
    let ready = match maps::ready(&bytes, maps::Role::Data, None, maps::Blocks::None, false) {
        Ok(ready) => ready,
        Err(why) => {
            println!("{{\"refused\":{:?}}}", why);
            return;
        }
    };
    let format = ready.format;
    let width = if format.contains("32") {
        4
    } else if format.contains("16") {
        2
    } else {
        1
    };
    let channels = if format.starts_with("rgba") || format.starts_with("bgra") {
        4
    } else if format.starts_with("rg") {
        2
    } else {
        1
    };
    let texels = (ready.size[0] as usize) * (ready.size[1] as usize);
    let stride = width * channels;
    let mut distinct = BTreeSet::new();
    for t in 0..texels {
        let at = t * stride;
        let Some(cell) = ready.data.get(at..at + width) else {
            break;
        };
        let mut value: u64 = 0;
        for (k, b) in cell.iter().enumerate() {
            value |= u64::from(*b) << (8 * k);
        }
        distinct.insert(value);
    }
    println!(
        "{{\"format\":{:?},\"size\":[{},{}],\"distinct\":{}}}",
        format,
        ready.size[0],
        ready.size[1],
        distinct.len()
    );
}
