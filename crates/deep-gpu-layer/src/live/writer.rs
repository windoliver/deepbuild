use deep_canvas::show::{Writer, WriterKind};

pub(super) fn writer_of(text: &str) -> Option<Writer> {
    let (kind, id) = text.split_once(':')?;
    let kind = match kind {
        "you" => WriterKind::You,
        "shell" => WriterKind::Shell,
        "record" => WriterKind::Record,
        "agent" => WriterKind::Agent,
        "plugin" => WriterKind::Plugin,
        _ => return None,
    };
    Some(Writer {
        kind,
        id: id.to_string(),
    })
}
