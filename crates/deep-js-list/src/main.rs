use deep_js_list::{Listed, Lister};
use std::io::{self, BufRead, BufReader, Read, Write};

fn main() {
    let mut input = BufReader::with_capacity(1 << 16, io::stdin().lock());
    let mut output = io::stdout().lock();
    let mut lister = Lister::default();
    let mut header = String::new();
    let mut file = Vec::new();
    let mut source = Vec::new();
    let mut reply = Vec::new();
    loop {
        header.clear();
        match input.read_line(&mut header) {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
        let Some(request) = Request::parse(header.trim_end()) else {
            eprintln!("deep-js-list: unreadable request {:?}", header.trim_end());
            std::process::exit(2);
        };
        if read_into(&mut input, &mut file, request.file).is_err()
            || read_into(&mut input, &mut source, request.source).is_err()
        {
            return;
        }
        let file = String::from_utf8_lossy(&file);
        let source = String::from_utf8_lossy(&source);
        reply.clear();
        match request.op {
            Op::List { node, focus } => {
                write_listing(&mut reply, &lister.list(&file, &source, node, focus))
            }
            Op::Focus => reply.extend_from_slice(if lister.focuses_tests(&file, &source) {
                b"true"
            } else {
                b"false"
            }),
        }
        reply.push(b'\n');
        if output
            .write_all(&reply)
            .and_then(|()| output.flush())
            .is_err()
        {
            return;
        }
    }
}

enum Op {
    List { node: bool, focus: Option<bool> },
    Focus,
}

struct Request {
    op: Op,
    file: usize,
    source: usize,
}

impl Request {
    fn parse(line: &str) -> Option<Request> {
        let words: Vec<&str> = line.split(' ').collect();
        let (op, sizes) = match words.as_slice() {
            ["list", node, focus, sizes @ ..] => {
                let focus = match *focus {
                    "-" => None,
                    "0" => Some(false),
                    "1" => Some(true),
                    _ => return None,
                };
                (
                    Op::List {
                        node: *node == "1",
                        focus,
                    },
                    sizes,
                )
            }
            ["focus", sizes @ ..] => (Op::Focus, sizes),
            _ => return None,
        };
        let [file, source] = sizes else {
            return None;
        };
        Some(Request {
            op,
            file: file.parse().ok()?,
            source: source.parse().ok()?,
        })
    }
}

fn read_into(input: &mut impl Read, into: &mut Vec<u8>, len: usize) -> io::Result<()> {
    into.resize(len, 0);
    input.read_exact(into)
}

fn write_listing(out: &mut Vec<u8>, listed: &[Listed]) {
    out.push(b'[');
    for (i, l) in listed.iter().enumerate() {
        if i > 0 {
            out.push(b',');
        }
        out.extend_from_slice(format!("[{},{},[", l.line, l.tagged).as_bytes());
        for (j, name) in l.names.iter().enumerate() {
            if j > 0 {
                out.push(b',');
            }
            write_string(out, name);
        }
        out.extend_from_slice(b"]]");
    }
    out.push(b']');
}

fn write_string(out: &mut Vec<u8>, units: &[u16]) {
    out.push(b'"');
    for c in char::decode_utf16(units.iter().copied()) {
        match c {
            Ok('"') => out.extend_from_slice(b"\\\""),
            Ok('\\') => out.extend_from_slice(b"\\\\"),
            Ok(c) if (c as u32) < 0x20 => {
                out.extend_from_slice(format!("\\u{:04x}", c as u32).as_bytes())
            }
            Ok(c) => {
                let mut buffer = [0; 4];
                out.extend_from_slice(c.encode_utf8(&mut buffer).as_bytes());
            }
            Err(lone) => {
                out.extend_from_slice(format!("\\u{:04x}", lone.unpaired_surrogate()).as_bytes())
            }
        }
    }
    out.push(b'"');
}
