use deep_js_list::{push_json, How, Lister};
use std::io::{BufRead, BufReader, Read, Write};

fn field<'h>(fields: &mut impl Iterator<Item = &'h str>) -> Result<usize, String> {
    fields
        .next()
        .and_then(|f| f.parse().ok())
        .ok_or_else(|| "a request's header names fewer lengths than it needs".to_string())
}

fn take<'b, const N: usize>(
    input: &mut impl Read,
    lengths: [usize; N],
    into: &'b mut Vec<u8>,
) -> Result<[&'b str; N], String> {
    into.clear();
    into.resize(lengths.iter().sum(), 0);
    input
        .read_exact(into)
        .map_err(|e| format!("a request ended early: {e}"))?;
    let mut rest =
        std::str::from_utf8(into).map_err(|_| "a request's text is not UTF-8".to_string())?;
    let mut parts = [""; N];
    for (part, length) in parts.iter_mut().zip(lengths) {
        (*part, rest) = rest
            .split_at_checked(length)
            .ok_or_else(|| "a request's length splits a character".to_string())?;
    }
    Ok(parts)
}

fn answer(
    lister: &mut Lister,
    header: &str,
    input: &mut impl Read,
    bytes: &mut Vec<u8>,
    out: &mut String,
) -> Result<(), String> {
    let mut fields = header.split(' ');
    match fields.next() {
        Some("list") => {
            let node = field(&mut fields)? == 1;
            let focus = match field(&mut fields)? {
                0 => Some(false),
                1 => Some(true),
                _ => None,
            };
            let [file, joiner, source] = take(
                input,
                [
                    field(&mut fields)?,
                    field(&mut fields)?,
                    field(&mut fields)?,
                ],
                bytes,
            )?;
            out.push('[');
            for (i, listed) in lister
                .list(source, file, joiner, How { node, focus })
                .iter()
                .enumerate()
            {
                out.push_str(if i == 0 { "{\"test\":" } else { ",{\"test\":" });
                push_json(out, &listed.test);
                out.push_str(",\"file\":");
                push_json(out, file);
                out.push_str(&format!(
                    ",\"line\":{},\"tagged\":{}",
                    listed.line, listed.tagged
                ));
                if let Some(names) = &listed.names {
                    out.push_str(",\"names\":[");
                    for (j, name) in names.iter().enumerate() {
                        if j > 0 {
                            out.push(',');
                        }
                        push_json(out, name);
                    }
                    out.push(']');
                }
                out.push('}');
            }
            out.push(']');
        }
        Some("focuses") => {
            let [file, source] = take(input, [field(&mut fields)?, field(&mut fields)?], bytes)?;
            out.push_str(if lister.focuses(source, file) {
                "true"
            } else {
                "false"
            });
        }
        _ => return Err(format!("unknown request {header:?}")),
    }
    Ok(())
}

fn main() {
    let mut input = BufReader::with_capacity(1 << 16, std::io::stdin().lock());
    let mut output = std::io::stdout().lock();
    let mut lister = Lister::default();
    let (mut header, mut bytes, mut out) = (String::new(), Vec::new(), String::new());
    loop {
        header.clear();
        match input.read_line(&mut header) {
            Ok(0) => return,
            Ok(_) => {}
            Err(e) => {
                eprintln!("deep-js-list: {e}");
                std::process::exit(1);
            }
        }
        out.clear();
        if let Err(message) = answer(
            &mut lister,
            header.trim_end(),
            &mut input,
            &mut bytes,
            &mut out,
        ) {
            eprintln!("deep-js-list: {message}");
            std::process::exit(1);
        }
        out.push('\n');
        if output
            .write_all(out.as_bytes())
            .and_then(|()| output.flush())
            .is_err()
        {
            return;
        }
    }
}
