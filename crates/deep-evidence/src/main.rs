use deep_evidence::scrub::{Final, Found, Rules, Scrubber};
use deep_evidence::Sha256;
use std::io::{self, BufRead, BufReader, Read, Write};

fn main() {
    let mut input = BufReader::with_capacity(1 << 20, io::stdin().lock());
    let mut output = io::stdout().lock();
    let mut header = String::new();
    let mut tail = Vec::new();
    let mut data = Vec::new();
    let mut reply = String::new();
    let mut scrubber: Option<Scrubber> = None;
    loop {
        header.clear();
        match input.read_line(&mut header) {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
        let line = header.trim_end();
        reply.clear();
        let mut payload: Vec<u8> = Vec::new();
        if let Some(request) = Request::parse(line) {
            if read_into(&mut input, &mut tail, request.tail).is_err()
                || read_into(&mut input, &mut data, request.data).is_err()
            {
                return;
            }
            match Sha256::resume(request.words, request.bytes, &tail)
                .and_then(|mut hash| hash.update(&data).map(|()| hash))
            {
                Ok(hash) => write_state(&mut reply, &hash),
                Err(error) => reply.push_str(&format!("error {error}")),
            }
        } else if let Some(len) = line.strip_prefix("rules ").and_then(|n| n.parse().ok()) {
            if read_into(&mut input, &mut data, len).is_err() {
                return;
            }
            match std::str::from_utf8(&data)
                .map_err(|e| e.to_string())
                .and_then(Rules::parse)
            {
                Ok(rules) => {
                    scrubber = Some(Scrubber::new(rules));
                    reply.push('0');
                }
                Err(error) => reply.push_str(&format!("error {error}")),
            }
        } else if let Some(request) = Scrub::parse(line) {
            let mut values = Vec::with_capacity(request.values.len());
            for &len in &request.values {
                if read_into(&mut input, &mut tail, len).is_err() {
                    return;
                }
                values.push(tail.clone());
            }
            if read_into(&mut input, &mut data, request.text).is_err() {
                return;
            }
            match scrubber.as_mut() {
                None => reply.push_str("error deep-evidence was sent no rules"),
                Some(scrubber) => {
                    payload = answer(scrubber, &request, &values, &data, &mut reply);
                }
            }
        } else {
            eprintln!("deep-evidence: unreadable request {line:?}");
            std::process::exit(2);
        }
        reply.push('\n');
        if output
            .write_all(reply.as_bytes())
            .and_then(|()| output.write_all(&payload))
            .and_then(|()| output.flush())
            .is_err()
        {
            return;
        }
    }
}

fn answer(
    scrubber: &mut Scrubber,
    request: &Scrub,
    values: &[Vec<u8>],
    text: &[u8],
    reply: &mut String,
) -> Vec<u8> {
    use std::fmt::Write;
    let found = |reply: &mut String, matches: &[Found]| {
        for m in matches {
            let _ = write!(reply, " {}:{}:{}", m.at, m.len, u8::from(m.field));
        }
    };
    match request.kind {
        Kind::Text | Kind::Values => {
            let out = scrubber.scrub(text, values, request.kind == Kind::Text);
            let _ = write!(reply, "{}", out.len());
            out
        }
        Kind::Matches => {
            reply.push('0');
            found(reply, &scrubber.pattern_matches(text));
            Vec::new()
        }
        Kind::Prefix => {
            let prefix =
                scrubber.scrub_prefix(text, values, request.target, request.last, request.from);
            let _ = write!(
                reply,
                "{} {} {} {}",
                prefix.bytes.len(),
                prefix.end,
                u8::from(prefix.continuable),
                u8::from(prefix.stale)
            );
            found(reply, &prefix.matches);
            prefix.bytes
        }
    }
}

#[derive(PartialEq, Eq)]
enum Kind {
    Text,
    Values,
    Prefix,
    Matches,
}

struct Scrub {
    kind: Kind,
    target: isize,
    last: Final,
    from: isize,
    values: Vec<usize>,
    text: usize,
}

impl Scrub {
    fn parse(line: &str) -> Option<Scrub> {
        let ["scrub", kind, target, last, from, values, text] =
            line.split(' ').collect::<Vec<_>>()[..]
        else {
            return None;
        };
        Some(Scrub {
            kind: match kind {
                "text" => Kind::Text,
                "values" => Kind::Values,
                "prefix" => Kind::Prefix,
                "matches" => Kind::Matches,
                _ => return None,
            },
            target: target.parse().ok()?,
            last: match last {
                "f" => Final::No,
                "t" => Final::Yes,
                "s" => Final::Stable,
                "g" => Final::Growing,
                _ => return None,
            },
            from: from.parse().ok()?,
            values: if values == "-" {
                Vec::new()
            } else {
                values
                    .split(',')
                    .map(|n| n.parse().ok())
                    .collect::<Option<_>>()?
            },
            text: text.parse().ok()?,
        })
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
