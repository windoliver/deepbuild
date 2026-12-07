use std::path::Path;

use super::RecordReader;
use crate::hub::HubError;

impl RecordReader {
    pub fn unopened(socket: &Path, token_file: &Path) -> RecordReader {
        RecordReader {
            socket: socket.to_path_buf(),
            token_file: Some(token_file.to_path_buf()),
            ..RecordReader::default()
        }
    }

    pub fn unopened_folded(socket: &Path) -> RecordReader {
        RecordReader {
            socket: socket.to_path_buf(),
            folds: true,
            checks: true,
            ..RecordReader::default()
        }
    }

    pub fn open(socket: &Path, token_file: &Path) -> Result<RecordReader, HubError> {
        let mut reader = RecordReader::unopened(socket, token_file);
        reader.connect()?;
        Ok(reader)
    }

    pub fn open_folded(socket: &Path, token_file: &Path) -> Result<RecordReader, HubError> {
        let mut reader = RecordReader {
            folds: true,
            checks: true,
            ..RecordReader::unopened(socket, token_file)
        };
        reader.connect()?;
        Ok(reader)
    }

    pub(super) fn token(&self) -> std::io::Result<String> {
        let token_file =
            (self.token_file.clone()).unwrap_or_else(|| crate::hub::token(&self.socket));
        std::fs::read_to_string(token_file)
    }
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use super::super::*;

    #[cfg(unix)]
    #[test]
    fn the_windows_reader_presents_the_token_of_a_hub_started_after_it() {
        use std::io::{BufRead, BufReader, Write};
        use std::os::unix::net::UnixListener;
        let dir = std::env::temp_dir().join(format!("dh2958r-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("hub.sock");
        let mut reader = RecordReader::unopened_folded(&socket);

        let beside = dir.join(
            crate::hub::token(&crate::hub::root().join("hub.sock"))
                .strip_prefix(crate::hub::root())
                .unwrap(),
        );
        std::fs::create_dir_all(beside.parent().unwrap()).unwrap();
        std::fs::write(&beside, "later-hub-token\n").unwrap();
        let listener = UnixListener::bind(&socket).unwrap();
        let (said, heard) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut writer = stream.try_clone().unwrap();
            let hello = json!({ "v": 1, "hello": "deep-hub", "contract": crate::hub::CONTRACT, "features": crate::hub::NEEDS });
            writeln!(writer, "{hello}").unwrap();
            let mut line = String::new();
            BufReader::new(stream).read_line(&mut line).unwrap();
            let _ = said.send(serde_json::from_str::<Value>(&line).unwrap());
            writeln!(
                writer,
                "{}",
                json!({ "v": 1, "error": { "code": "credential" } })
            )
            .unwrap();
        });
        let _ = reader.poll(Duration::from_millis(100));
        let hello = heard.recv_timeout(Duration::from_secs(10));
        std::fs::remove_dir_all(&dir).unwrap();
        let hello = hello.expect("the reader said hello to the hub at its socket");
        assert!(
            hello["token"] == "later-hub-token",
            "the reader presented another token than the one beside the socket"
        );
    }
    #[cfg(unix)]
    #[test]
    fn the_reader_holds_every_open_ask_when_inbox_read_pages_them() {
        use std::io::{BufRead, BufReader, Write};
        use std::os::unix::net::UnixListener;
        let dir = std::env::temp_dir().join(format!("dh4821p-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("hub.sock");
        let token = dir.join("hub.token");
        std::fs::write(&token, "app-token\n").unwrap();
        let listener = UnixListener::bind(&socket).unwrap();
        std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut writer = stream.try_clone().unwrap();
            let hello = json!({ "v": 1, "hello": "deep-hub", "start": "s1", "contract": crate::hub::CONTRACT, "features": crate::hub::NEEDS });
            writeln!(writer, "{hello}").unwrap();
            let open = |ask: &str| json!({ "ask": ask, "kind": "choice", "session": "S", "status": "shown", "outcome": "unanswered", "closed_at": null });
            for line in BufReader::new(stream).lines() {
                let said: Value = serde_json::from_str(&line.unwrap()).unwrap();
                let result = match (
                    said["hello"].as_str(),
                    said["method"].as_str(),
                    said["params"]["page"].as_str(),
                ) {
                    (Some(_), _, _) => {
                        writeln!(writer, "{}", json!({ "v": 1, "role": "app" })).unwrap();
                        continue;
                    }
                    (_, Some("inbox.read"), None) => {
                        json!({ "log_pos": 7, "asks": [open("ask:A")], "rows": [], "rest": 0, "next": "open:ask:A" })
                    }
                    (_, Some("inbox.read"), Some("open:ask:A")) => {
                        json!({ "log_pos": 7, "asks": [open("ask:B")], "rows": [], "rest": 0, "next": null })
                    }
                    _ => json!({}),
                };
                writeln!(
                    writer,
                    "{}",
                    json!({ "v": 1, "id": said["id"], "result": result })
                )
                .unwrap();
            }
        });
        let mut reader = RecordReader::unopened(&socket, &token);
        let _ = reader.poll(Duration::from_millis(200));
        std::fs::remove_dir_all(&dir).unwrap();
        let held: Vec<&str> = reader
            .view
            .inbox
            .iter()
            .filter_map(|ask| ask["ask"].as_str())
            .collect();
        assert_eq!(
            held,
            ["ask:A", "ask:B"],
            "the reader held only the first page of the open asks"
        );
    }
}
