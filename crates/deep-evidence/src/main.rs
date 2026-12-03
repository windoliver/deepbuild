use deep_evidence::Sha256;
use std::io::{self, BufRead, BufReader, Read, Write};

fn main() {
    let mut input = BufReader::with_capacity(1 << 20, io::stdin().lock());
    let mut output = io::stdout().lock();
    let mut header = String::new();
    let mut tail = Vec::new();
    let mut data = Vec::new();
    let mut reply = String::new();
    loop {
        header.clear();
        match input.read_line(&mut header) {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
        let Some(request) = Request::parse(header.trim_end()) else {
            eprintln!("deep-evidence: unreadable request {:?}", header.trim_end());
            std::process::exit(2);
        };
        if read_into(&mut input, &mut tail, request.tail).is_err()
            || read_into(&mut input, &mut data, request.data).is_err()
        {
            return;
        }
        reply.clear();
        match Sha256::resume(request.words, request.bytes, &tail)
            .and_then(|mut hash| hash.update(&data).map(|()| hash))
        {
            Ok(hash) => write_state(&mut reply, &hash),
            Err(error) => reply.push_str(&format!("error {error}")),
        }
        reply.push('\n');
        if output
            .write_all(reply.as_bytes())
            .and_then(|()| output.flush())
            .is_err()
        {
            return;
        }
    }
}

struct Request {
    words: [u32; 8],
    bytes: u64,
    tail: usize,
    data: usize,
}

impl Request {
    fn parse(line: &str) -> Option<Request> {
        let ["sha", words, bytes, tail, data] = line.split(' ').collect::<Vec<_>>()[..] else {
            return None;
        };
        let mut parsed = [0u32; 8];
        for (word, text) in parsed.iter_mut().zip(words.split(',')) {
            *word = u32::from_str_radix(text, 16).ok()?;
        }
        if words.split(',').count() != 8 {
            return None;
        }
        Some(Request {
            words: parsed,
            bytes: bytes.parse().ok()?,
            tail: tail.parse().ok()?,
            data: data.parse().ok()?,
        })
    }
}

fn read_into(input: &mut impl Read, into: &mut Vec<u8>, len: usize) -> io::Result<()> {
    into.resize(len, 0);
    input.read_exact(into)
}

fn write_state(out: &mut String, hash: &Sha256) {
    use std::fmt::Write;
    let words = hash.words().map(|w| format!("{w:08x}")).join(",");
    let tail: String = hash.tail().iter().map(|b| format!("{b:02x}")).collect();
    let sha: String = hash.finish().iter().map(|b| format!("{b:02x}")).collect();
    let _ = write!(out, "{words} {} {tail} {sha}", hash.bytes());
}
