use serde::de::DeserializeOwned;
use serde::Serialize;

const MAGIC: &[u8; 4] = b"dpk1";
const RAW: u8 = 0;
const DEFLATED: u8 = 1;
const LEVEL: u8 = 1;

pub(crate) fn encode<T: Serialize>(value: &T) -> Vec<u8> {
    postcard::to_allocvec(value).expect("a checkpoint part encodes")
}

pub(crate) fn decode<T: DeserializeOwned>(bytes: &[u8]) -> Result<T, String> {
    postcard::from_bytes(bytes).map_err(|e| e.to_string())
}

pub(crate) fn world<T: Serialize>(value: &T, squeeze: bool) -> Vec<u8> {
    let plain = encode(value);
    let (how, body) = if squeeze {
        (
            DEFLATED,
            miniz_oxide::deflate::compress_to_vec(&plain, LEVEL),
        )
    } else {
        (RAW, plain)
    };
    let mut out = Vec::with_capacity(9 + body.len());
    out.extend_from_slice(MAGIC);
    out.push(how);
    out.extend_from_slice(&(body.len() as u32).to_le_bytes());
    out.extend(body);
    out
}

pub(crate) fn world_of<T: DeserializeOwned>(bytes: &[u8]) -> Result<(T, &[u8]), String> {
    let rest = bytes
        .strip_prefix(MAGIC)
        .ok_or_else(|| format!("it doesn't start with the frame mark {MAGIC:?}"))?;
    let (&how, rest) = rest.split_first().ok_or("it ends before its encoding")?;
    let (len, rest) = rest
        .split_first_chunk::<4>()
        .ok_or("it ends before its world's length")?;
    let len = u32::from_le_bytes(*len) as usize;
    if rest.len() < len {
        return Err(format!(
            "its world needs {len} bytes and {} remain",
            rest.len()
        ));
    }
    let (body, rest) = rest.split_at(len);
    let value = match how {
        RAW => decode(body)?,
        DEFLATED => {
            let plain = miniz_oxide::inflate::decompress_to_vec(body)
                .map_err(|e| format!("its world doesn't inflate: {e:?}"))?;
            decode(&plain)?
        }
        other => return Err(format!("its world's encoding {other} is unknown")),
    };
    Ok((value, rest))
}
