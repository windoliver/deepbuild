use std::env;
use std::process::{exit, Command, Stdio};

fn schtasks(args: &[&str]) -> bool {
    Command::new("schtasks")
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|ended| ended.success())
        .unwrap_or(false)
}

fn main() {
    let definition = env::args().nth(1).unwrap();
    let name = env::var("DH1355_TASK").unwrap();
    if !schtasks(&["/Create", "/TN", &name, "/XML", &definition, "/F"]) {
        exit(1);
    }
    exit(if schtasks(&["/Run", "/TN", &name]) { 0 } else { 2 });
}
