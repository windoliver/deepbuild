use std::io::{BufRead, BufReader, ErrorKind};
use std::time::Instant;

use crate::remote;

pub(crate) enum Got {
    Line(String),
    Timeout,
    Closed,
}

pub(crate) fn read_line<S: remote::Timed>(
    reader: &mut BufReader<S>,
    deadline: Option<Instant>,
) -> Got {
    if reader.buffer().contains(&b'\n') {
        let mut text = String::new();
        return match reader.read_line(&mut text) {
            Ok(_) => Got::Line(text),
            Err(_) => Got::Closed,
        };
    }
    let left = match deadline {
        Some(deadline) => match deadline.checked_duration_since(Instant::now()) {
            Some(left) if !left.is_zero() => Some(left),
            _ => return Got::Timeout,
        },
        None => None,
    };
    if reader.get_ref().read_timeout(left).is_err() {
        return Got::Closed;
    }
    read_now(reader)
}

pub(crate) fn read_now(reader: &mut impl BufRead) -> Got {
    let mut line = String::new();
    match reader.read_line(&mut line) {
        Ok(n) if n > 0 && line.ends_with('\n') => Got::Line(line),
        Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => Got::Timeout,
        _ => Got::Closed,
    }
}
