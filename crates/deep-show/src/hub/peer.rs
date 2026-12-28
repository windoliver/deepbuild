use deep_canvas::show::{Writer, WriterKind};

use super::Hub;

impl<'a> Hub<'a> {
    pub(super) fn peer_writer(&self, pid: u64, start: i64) -> (Writer, Option<&'a str>) {
        let s = self.scenario;
        let mut at = s
            .processes
            .iter()
            .find(|p| p.pid == pid && p.start == start);
        let mut steps = 0;
        while let Some(p) = at {
            if let Some(session) = s.sessions.values().find(|x| x.process == (p.pid, p.start)) {
                return (
                    Writer {
                        kind: WriterKind::Agent,
                        id: session.thread.clone(),
                    },
                    Some(session.name.as_str()),
                );
            }
            at = s
                .processes
                .iter()
                .find(|q| q.pid == p.ppid && q.start <= p.start && q.pid != p.pid);
            steps += 1;
            if steps > s.processes.len() {
                break;
            }
        }
        (
            Writer {
                kind: WriterKind::You,
                id: "you".into(),
            },
            None,
        )
    }
}
