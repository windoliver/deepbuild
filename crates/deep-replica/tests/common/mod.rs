use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
};

use serde_json::Value;

pub struct Drive {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    pub replica: Value,
    pub out: PathBuf,
}

impl Drive {
    pub fn start(name: &str) -> Drive {
        let out = std::env::temp_dir().join(format!("deep-drive-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&out);
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
            .arg("--out")
            .arg(&out)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("deep-drive starts");
        let stdin = child.stdin.take().unwrap();
        let stdout = BufReader::new(child.stdout.take().unwrap());
        let mut drive = Drive {
            child,
            stdin,
            stdout,
            replica: Value::Null,
            out,
        };
        assert_eq!(drive.read()["ready"], true);
        drive
    }

    fn read(&mut self) -> Value {
        let mut line = String::new();
        self.stdout.read_line(&mut line).expect("a reply line");
        serde_json::from_str(&line).expect("a JSON reply")
    }

    pub fn call(&mut self, mut call: Value) -> Value {
        call["replica"] = self.replica.clone();
        writeln!(self.stdin, "{call}").unwrap();
        self.read()
    }
}

impl Drop for Drive {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.out);
    }
}
