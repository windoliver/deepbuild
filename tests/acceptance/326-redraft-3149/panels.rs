#[path = "../326-panels-redraft-4382/common.rs"]
mod common;
#[cfg(target_os = "macos")]
#[path = "../326/panels/hub.rs"]
mod hub;

fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(suite::run());
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_326_redraft_3149_panels: INCONCLUSIVE; the headless app needs macOS, so nothing ran");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use std::time::{Duration, Instant};

    use deep_app::views::Layout;
    use deep_replica::{
        shell::open_shell,
        snapshot::{from_observed, Node, Snapshot},
    };
    use deep_shell::ui::test::TestWindowExt as _;
    use deep_shell::ui::{AnyWindowHandle, HeadlessAppContext};
    use serde_json::Value;

    use super::hub::*;

    #[derive(Debug)]
    struct Drawn {
        needs_you_count: Option<usize>,
        open_rows: Vec<String>,
        session_page_count: Option<usize>,
    }

    fn value_of(node: &Node) -> Option<&str> {
        node.value.as_ref().and_then(Value::as_str)
    }

    fn is_handle(id: &str) -> bool {
        id.strip_prefix("ask:")
            .is_some_and(|rest| !rest.is_empty() && rest.chars().all(|c| c.is_ascii_alphanumeric()))
    }

    fn named<'a>(node: &'a Node, name: &str) -> Option<&'a Node> {
        if node.name.as_deref() == Some(name) {
            return Some(node);
        }
        node.children.iter().find_map(|child| named(child, name))
    }

    fn every<'a>(node: &'a Node, nodes: &mut Vec<&'a Node>) {
        nodes.push(node);
        for child in &node.children {
            every(child, nodes);
        }
    }

    fn draw_one_frame(cx: &mut HeadlessAppContext, window: AnyWindowHandle) -> Snapshot {
        cx.update(deep_app::record::sync);
        cx.update_window(window, |_, window, cx| {
            deep_app::canvas::clear_items();
            window.render_frame(cx);
            from_observed(window)
        })
        .expect("the window draws")
    }

    fn read_both_views(snapshot: &Snapshot) -> Drawn {
        let mut list = Vec::new();
        if let Some(tasks) = named(&snapshot.tree, "Tasks") {
            every(tasks, &mut list);
        }
        let needs_you_count = list
            .iter()
            .find(|node| node.name.as_deref() == Some("Needs you"))
            .and_then(|heading| value_of(heading))
            .and_then(|count| count.parse().ok());
        let open_rows = list
            .iter()
            .filter(|node| node.id.as_deref().is_some_and(is_handle))
            .filter(|node| value_of(node) != Some("answered"))
            .filter_map(|node| node.id.clone())
            .collect();
        let session_page_count = snapshot
            .items
            .iter()
            .find(|(id, _)| id == "session-readout")
            .and_then(|(_, readout)| readout["text"].as_str())
            .and_then(|count| count.parse().ok());
        Drawn {
            needs_you_count,
            open_rows,
            session_page_count,
        }
    }

    fn needs_you_and_a_sessions_page_reflect_the_same_log_pos_after_each_frame() {
        let hub = Hub::start();
        let mut cx = deep_replica::headless_context();
        let reader = deep_app::record::RecordReader::open(&hub.socket, &hub.token_file)
            .unwrap_or_else(|error| panic!("the record reader can't open the test hub: {error:?}"));
        deep_app::record::install(reader);
        let (window, _) = cx.update(|cx| open_shell(&Layout::shipped("session"), cx, |_, _| {}));

        let mut frames: Vec<Value> = (1..=6).map(ask_created).collect();
        frames.push(ask_answered(7, &handle_of(&frames[0])));
        let mut open: Vec<String> = Vec::new();
        for frame in frames {
            let at = frame["log_pos"].as_u64().unwrap();
            if frame["kind"] == "ask.created" {
                open.push(handle_of(&frame));
            } else {
                open.retain(|handle| *handle != frame["subject"]);
            }
            hub.append(frame);
            let deadline = Instant::now() + Duration::from_secs(10);
            loop {
                deep_app::record::poll(Duration::from_millis(100))
                    .unwrap_or_else(|error| panic!("polling the record reader failed: {error:?}"));
                let drawn = read_both_views(&draw_one_frame(&mut cx, window));
                let page = drawn.session_page_count.unwrap_or(0);
                assert!(
                    drawn.needs_you_count.unwrap_or(0) == page && drawn.open_rows.len() == page,
                    "after the frame at log_pos {at}, Needs you counts {:?} and draws {} open asks' rows, and the session's page counts {:?}: the two views reflect different log positions; {drawn:?}",
                    drawn.needs_you_count,
                    drawn.open_rows.len(),
                    drawn.session_page_count
                );
                if drawn.open_rows == open && drawn.needs_you_count == Some(open.len()) {
                    break;
                }
                assert!(
                    Instant::now() < deadline,
                    "10 s after the frame at log_pos {at}, the two views draw {drawn:?}, not the record's open asks {open:?}"
                );
            }
        }
        assert_eq!(
            hub.subscriptions(),
            1,
            "the app subscribed to the stream more than once"
        );
    }

    pub fn run() -> i32 {
        deep_app::views::set_state(deep_replica::load_state());
        super::common::run(&[(
            "needs_you_and_a_sessions_page_reflect_the_same_log_pos_after_each_frame",
            needs_you_and_a_sessions_page_reflect_the_same_log_pos_after_each_frame,
        )])
    }
}
