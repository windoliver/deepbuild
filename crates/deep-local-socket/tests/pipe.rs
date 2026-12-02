#![cfg(windows)]

use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

use deep_local_socket::{pipe_name, Listener, Local};

fn socket_named(test: &str) -> PathBuf {
    std::env::temp_dir().join(format!(
        "deep-local-socket-{}-{test}.sock",
        std::process::id()
    ))
}

fn accepted(listener: &Listener) -> Local {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        match listener.accept() {
            Ok((stream, ())) => return stream,
            Err(error) if error.kind() == ErrorKind::WouldBlock && Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(5))
            }
            Err(error) => panic!("no client was accepted: {error}"),
        }
    }
}

#[test]
fn a_listener_with_no_caller_would_block_then_takes_a_callers_line_and_answers_it() {
    let socket = socket_named("line");
    let listener = Listener::bind(&socket).expect("the first listener on a path binds");
    listener.set_nonblocking(true).unwrap();
    assert_eq!(
        listener.accept().err().map(|error| error.kind()),
        Some(ErrorKind::WouldBlock),
        "with no caller, a listener that doesn't wait says it would block"
    );
    let caller = std::thread::spawn({
        let socket = socket.clone();
        move || {
            let mut stream = Local::connect(&socket).expect("a caller connects");
            stream.write_all(b"session/abc\n").unwrap();
            let mut answer = String::new();
            BufReader::new(&stream).read_line(&mut answer).unwrap();
            answer
        }
    });
    let stream = accepted(&listener);
    stream
        .set_read_timeout(Some(Duration::from_secs(20)))
        .unwrap();
    let mut line = String::new();
    BufReader::new(&stream).read_line(&mut line).unwrap();
    assert_eq!(
        line, "session/abc\n",
        "the listener reads the caller's line"
    );
    writeln!(&stream, "opened").unwrap();
    assert_eq!(
        caller.join().unwrap(),
        "opened\n",
        "the caller reads the answer"
    );
}

#[test]
fn a_read_with_nothing_to_read_ends_at_its_timeout_and_one_that_does_not_wait_would_block() {
    let socket = socket_named("timeout");
    let listener = Listener::bind(&socket).unwrap();
    listener.set_nonblocking(true).unwrap();
    let mut caller = Local::connect(&socket).unwrap();
    let _held = accepted(&listener);
    let other = caller.try_clone().unwrap();
    other
        .set_read_timeout(Some(Duration::from_millis(50)))
        .unwrap();
    let asked = Instant::now();
    let mut byte = [0u8; 1];
    assert_eq!(
        caller.read(&mut byte).err().map(|error| error.kind()),
        Some(ErrorKind::TimedOut),
        "a timeout set on one handle of the connection holds a read on the other"
    );
    assert!(
        asked.elapsed() < Duration::from_secs(5),
        "the read ended near its 50 ms timeout, not after {:?}",
        asked.elapsed()
    );
    other.set_read_timeout(None).unwrap();
    other.set_nonblocking(true).unwrap();
    assert_eq!(
        caller.read(&mut byte).err().map(|error| error.kind()),
        Some(ErrorKind::WouldBlock),
        "a read that doesn't wait, with nothing to read, says it would block"
    );
}

#[test]
fn a_second_listener_on_a_path_one_listens_on_is_refused() {
    let socket = socket_named("second");
    let _first = Listener::bind(&socket).unwrap();
    assert!(
        Listener::bind(&socket).is_err(),
        "a path with a listener takes no second one"
    );
}

#[test]
fn a_listeners_pipe_lets_in_only_you() {
    let socket = socket_named("yours");
    let _listener = Listener::bind(&socket).unwrap();
    let whole = pipe_name(&socket);
    let name = whole.rsplit(char::from(92u8)).next().unwrap();
    let read = [
        "$stream = [System.IO.Pipes.NamedPipeClientStream].GetConstructor([type[]]@([string],[string],[System.IO.Pipes.PipeAccessRights],[System.IO.Pipes.PipeOptions],[System.Security.Principal.TokenImpersonationLevel],[System.IO.HandleInheritability]))".to_string(),
        format!("$pipe = $stream.Invoke(@('.', '{name}', [System.IO.Pipes.PipeAccessRights]'ReadData, ReadPermissions', [System.IO.Pipes.PipeOptions]::None, [System.Security.Principal.TokenImpersonationLevel]::None, [System.IO.HandleInheritability]::None))"),
        "$pipe.Connect(5000)".to_string(),
        "$pipe.GetAccessControl().GetSecurityDescriptorSddlForm('Access')".to_string(),
        "$pipe.Dispose()".to_string(),
        "[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value".to_string(),
    ]
    .join("; ");
    let shell =
        PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:/Windows".into()))
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe");
    let ran = Command::new(shell)
        .args(["-NoProfile", "-NonInteractive", "-Command", &read])
        .output()
        .expect("Windows PowerShell runs");
    let said = String::from_utf8_lossy(&ran.stdout);
    let mut words = said.split_whitespace();
    let (access, you) = (words.next().unwrap_or(""), words.next().unwrap_or(""));
    assert_eq!(
        access.replace(you, "<you>").replace("D:P(", "D:("),
        "D:(A;;FA;;;<you>)",
        "the pipe's access list is one entry, full control for you: {said} {}",
        String::from_utf8_lossy(&ran.stderr)
    );
}
