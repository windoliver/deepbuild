use std::io::{BufRead, BufReader, Read};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::Duration;

use crate::processes::InGroup;

pub(crate) fn posted(
    chrome: &Path,
    (name, page): (&str, &str),
    flags: &[&str],
    (deadline, later): (Duration, Duration),
    answer: impl Fn(&str, &str, &mut TcpStream) + Send + 'static,
) -> Result<Option<Vec<u8>>, String> {
    if !chrome.exists() {
        return Err(format!("no Chrome at {}", chrome.display()));
    }
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let (sent, post) = mpsc::channel();
    let stop = Arc::new(AtomicBool::new(false));
    let server = {
        let stop = stop.clone();
        std::thread::spawn(move || {
            while !stop.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        if let Some(body) = served(stream, &answer) {
                            let _ = sent.send(body);
                        }
                    }
                    Err(_) => std::thread::sleep(Duration::from_millis(10)),
                }
            }
        })
    };
    let profile =
        std::env::temp_dir().join(format!("deep-{name}-chrome-{}-{port}", std::process::id()));
    let started = Command::new(chrome)
        .args([
            "--headless=new",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-extensions",
            "--use-mock-keychain",
            "--password-store=basic",
            "--disable-background-networking",
            "--disable-component-update",
        ])
        .args(flags)
        .arg(format!("--user-data-dir={}", profile.display()))
        .arg(format!("http://127.0.0.1:{port}{page}"))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn_in_group();
    let got = match started {
        Ok(mut child) => {
            let body = post.recv_timeout(deadline).ok();
            std::thread::sleep(later);
            crate::processes::stop(&child);
            let _ = child.wait();
            Ok(body)
        }
        Err(e) => Err(format!("Chrome didn't start: {e}")),
    };
    stop.store(true, Ordering::Relaxed);
    let _ = server.join();
    let _ = std::fs::remove_dir_all(&profile);
    got
}

fn served(mut stream: TcpStream, answer: &impl Fn(&str, &str, &mut TcpStream)) -> Option<Vec<u8>> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(60)));
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    let (method, target) = (parts.next()?, parts.next()?);
    let mut length = 0usize;
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).unwrap_or(0) == 0 || h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                length = v.trim().parse().unwrap_or(0);
            }
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    answer(method, target, &mut stream);
    (method == "POST").then_some(body)
}
