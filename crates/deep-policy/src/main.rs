use std::io::{BufRead, Write};

fn main() {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        writeln!(stdout, "{}", deep_policy::answer(&line)).expect("stdout");
        stdout.flush().expect("stdout");
    }
}
