use std::env;
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};

const DETACHED_PROCESS: u32 = 0x0000_0008;
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

fn main() {
    let node = env::var("DH1355_NODE").unwrap();
    let cli = env::var("DH1355_CLI").unwrap();
    let launched = env::var("DH1355_LAUNCHED").unwrap();
    let output = File::create(format!("{launched}.out")).unwrap();
    let hub = Command::new(node)
        .args([cli.as_str(), "hub", "run"])
        .stdin(Stdio::null())
        .stdout(output.try_clone().unwrap())
        .stderr(output)
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .unwrap();
    let mut log = OpenOptions::new().create(true).append(true).open(launched).unwrap();
    writeln!(log, "{}", hub.id()).unwrap();
}
