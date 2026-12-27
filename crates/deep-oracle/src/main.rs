use std::io::Read;
use std::path::Path;

use deep_oracle::{check, compare, flip, lab, rgb8, truth};
use serde_json::{json, Value};

const USAGE: &str = "usage: deep-oracle check [--planted test_shifted] | flip <reference.png> <test.png> --map <file> | delta-e2000 [--planted delta_e76] | compare | truth";

fn stdin_json() -> Result<Value, String> {
    let mut text = String::new();
    std::io::stdin()
        .read_to_string(&mut text)
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| format!("stdin isn't JSON: {e}"))
}

fn flip_files(reference: &str, test: &str, map: &str) -> Result<Value, String> {
    let (a, w, h) = rgb8(Path::new(reference))?;
    let (b, tw, th) = rgb8(Path::new(test))?;
    if (w, h) != (tw, th) {
        return Err(format!("{w}x{h} and {tw}x{th} differ in size"));
    }
    let values = flip::flip(&a, &b, w, h);
    std::fs::write(map, flip::little_endian(&values)).map_err(|e| e.to_string())?;
    Ok(
        json!({"mean": flip::pooled_mean(&values, w, h), "width": w, "height": h, "ppd": flip::ppd(), "map": map, "source": flip::SOURCE}),
    )
}

fn delta_e(planted: Option<&str>) -> Result<Value, String> {
    let request = stdin_json()?;
    let lab = |v: &Value| -> Option<lab::Lab> {
        let a = v.as_array()?;
        Some([
            a.first()?.as_f64()?,
            a.get(1)?.as_f64()?,
            a.get(2)?.as_f64()?,
        ])
    };
    let values = request["pairs"]
        .as_array()
        .ok_or("no pairs")?
        .iter()
        .map(|pair| {
            let (a, b) = (
                lab(&pair[0]).ok_or("a pair's first color")?,
                lab(&pair[1]).ok_or("a pair's second color")?,
            );
            Ok(match planted {
                Some("delta_e76") => lab::delta_e76(a, b),
                _ => lab::delta_e2000(a, b),
            })
        })
        .collect::<Result<Vec<f64>, String>>()?;
    Ok(json!({"values": values}))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let planted = args
        .iter()
        .position(|a| a == "--planted")
        .and_then(|i| args.get(i + 1))
        .map(String::as_str);
    let map = args
        .iter()
        .position(|a| a == "--map")
        .and_then(|i| args.get(i + 1));
    let answer = match (args.first().map(String::as_str), planted) {
        (Some("check"), None | Some("test_shifted")) => Ok(check(planted.is_some())),
        (Some("flip"), None) => match (args.get(1), args.get(2), map) {
            (Some(a), Some(b), Some(m)) => flip_files(a, b, m),
            _ => Err(USAGE.into()),
        },
        (Some("delta-e2000"), None | Some("delta_e76")) => delta_e(planted),
        (Some("compare"), None) => stdin_json().and_then(|r| compare(&r)),
        (Some("truth"), None) => stdin_json().and_then(|r| truth::truth(&r)),
        _ => Err(USAGE.into()),
    };
    let (line, code) = match answer {
        Ok(v) => {
            let failed = v["verdict"].is_string() && v["verdict"] != "PASS";
            (v, i32::from(failed))
        }
        Err(e) => (json!({"error": e}), 2),
    };
    println!("{line}");
    std::process::exit(code);
}
