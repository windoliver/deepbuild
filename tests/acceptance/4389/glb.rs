use serde_json::{json, Value};

#[derive(Default)]
pub struct Binary {
    bin: Vec<u8>,
    views: Vec<Value>,
}

impl Binary {
    pub fn view(&mut self, bytes: &[u8]) -> usize {
        let at = self.bin.len();
        self.bin.extend_from_slice(bytes);
        while !self.bin.len().is_multiple_of(4) {
            self.bin.push(0);
        }
        self.views.push(json!({"buffer": 0, "byteOffset": at, "byteLength": bytes.len()}));
        self.views.len() - 1
    }

    pub fn floats(&mut self, values: &[f32]) -> usize {
        let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        self.view(&bytes)
    }

    pub fn file(self, mut doc: Value) -> Vec<u8> {
        doc["asset"] = json!({"version": "2.0"});
        doc["buffers"] = json!([{"byteLength": self.bin.len()}]);
        doc["bufferViews"] = Value::Array(self.views);
        let mut text = serde_json::to_vec(&doc).unwrap();
        while !text.len().is_multiple_of(4) {
            text.push(b' ');
        }
        let mut out = b"glTF".to_vec();
        out.extend(2u32.to_le_bytes());
        out.extend(((12 + 8 + text.len() + 8 + self.bin.len()) as u32).to_le_bytes());
        out.extend((text.len() as u32).to_le_bytes());
        out.extend(0x4E4F_534Au32.to_le_bytes());
        out.extend(&text);
        out.extend((self.bin.len() as u32).to_le_bytes());
        out.extend(0x004E_4942u32.to_le_bytes());
        out.extend(&self.bin);
        out
    }
}

pub const TRIANGLE: [f32; 9] = [0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0];

pub fn names(fault: &str, word: &str, index: usize) -> bool {
    fault.match_indices(word).any(|(at, _)| {
        if fault[..at].chars().next_back().is_some_and(char::is_alphanumeric) {
            return false;
        }
        let rest = fault[at + word.len()..].strip_prefix('s').unwrap_or(&fault[at + word.len()..]);
        let between = rest.chars().take_while(|c| " /#:=\"".contains(*c)).count();
        if between == 0 || between > 3 {
            return false;
        }
        let digits: String = rest[between..].chars().take_while(char::is_ascii_digit).collect();
        digits == index.to_string()
    })
}
