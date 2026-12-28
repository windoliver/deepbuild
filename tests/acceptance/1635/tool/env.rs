use deep_canvas_scene3d::hdr;
use deep_scene3d_render::env;
use serde_json::{json, Value};

fn read(path: &str) -> Vec<u8> {
    std::fs::read(path).unwrap_or_else(|e| {
        eprintln!("{path}: {e}");
        std::process::exit(2)
    })
}

fn coefficients(c: [[f32; 4]; 9]) -> Value {
    json!(c.iter().map(|k| [k[0], k[1], k[2]]).collect::<Vec<_>>())
}

fn projected(e: &env::Equirect) -> Value {
    json!({"size": e.size, "sh9": coefficients(env::sh9(e))})
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = match args.first().map(String::as_str) {
        Some("sh9") => match env::hdr(&read(&args[1])) {
            Some(e) => projected(&e),
            None => json!({"unread": args[1]}),
        },
        Some("cube") => {
            let faces: Vec<Vec<u8>> = args[1..7].iter().map(|p| read(p)).collect();
            let refs: [&[u8]; 6] = std::array::from_fn(|i| faces[i].as_slice());
            match env::cube(&refs) {
                Ok(e) => projected(&e),
                Err(why) => json!({"refused": why}),
            }
        }
        Some("sun") => {
            let threshold: f64 = args[2].parse().expect("a threshold");
            match hdr::decode(&read(&args[1])) {
                Some((size, rgb)) => {
                    let found = hdr::sun(size, &rgb, threshold, 0.0).map(|(toward, sum)| {
                        json!({"toward": toward, "sum": sum, "illuminance": hdr::luminance(sum)})
                    });
                    json!({"size": size, "sun": found})
                }
                None => json!({"unread": args[1]}),
            }
        }
        _ => json!({"error": "env sh9 <file> | env cube <+x> <-x> <+y> <-y> <+z> <-z> | env sun <file> <threshold>"}),
    };
    println!("{out}");
}
