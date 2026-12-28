use std::env;
use std::fs;

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut tries = String::new();
    for path in &args[2..] {
        match fs::read_to_string(path) {
            Ok(text) => tries.push_str(&format!("read\t{path}\t{}\n", text.trim())),
            Err(error) => tries.push_str(&format!("refused\t{path}\t{:?}\n", error.kind())),
        }
    }
    fs::write(&args[1], tries).unwrap();
}
