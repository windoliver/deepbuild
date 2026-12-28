#[path = "../326-panels-redraft-4382/common.rs"]
mod common;

fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(suite::run());
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_326_redraft_3149_surfaces: INCONCLUSIVE; the replica runs on macOS only, so nothing ran");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use std::path::PathBuf;
    use std::time::Duration;

    use deep_replica::{repo_root, Posted, Replica, Sound};
    use serde_json::{json, Value};

    const S1: &str = "01MD326SESS000000000000N01";
    const S2: &str = "01MD326SESS000000000000N02";
    const T1: &str = "task:01MD326TASK00000000000N01";
    const T2: &str = "task:01MD326TASK00000000000N02";

    fn fixture(name: &str) -> PathBuf {
        repo_root()
            .join("tests/acceptance/326/surfaces/fixtures")
            .join(name)
    }

    fn raise(replica: &mut Replica, session: &str, task: &str, n: u64) -> String {
        let path = fixture("live.json");
        let text = std::fs::read_to_string(&path)
            .unwrap_or_else(|error| panic!("{}: {error}", path.display()));
        let live: Value = serde_json::from_str(&text).expect("live.json is JSON");
        let mut event = live["ask.created"].clone();
        let id = format!("01MD3149{n:018}");
        event["id"] = json!(id);
        event["ts"] = json!(replica.now());
        event["data"]["deadline"] = json!(replica.now() + 2 * 86_400_000);
        event["data"]["unblocks"] = json!([task]);
        replica.append(session, event);
        format!("ask:{id}")
    }

    fn one_device_plays_the_sound(replica: &Replica, asks: &[String], when: &str) {
        let posts: Vec<Posted> = replica
            .notifications()
            .into_iter()
            .filter(|posted| posted.ask.as_ref().is_some_and(|ask| asks.contains(ask)))
            .collect();
        let sounding: Vec<&Posted> = posts.iter().filter(|posted| posted.sound.is_some()).collect();
        let devices: Vec<usize> = sounding.iter().map(|posted| posted.device).collect();
        assert_eq!(
            sounding.len(),
            1,
            "{when}: {} sounds played, on devices {devices:?} of two; only one device plays a sound: {posts:?}",
            sounding.len()
        );
        assert_eq!(
            sounding[0].sound,
            Some(Sound::Question),
            "{when}: the one sound is not the question's: {posts:?}"
        );
    }

    fn ac2_only_one_of_two_devices_plays_the_sound_of_asks_coming_due_together_and_of_a_later_one() {
        let mut replica = Replica::open_devices(&fixture("notify.events.jsonl"), 2);
        let together = [
            raise(&mut replica, S1, T1, 1),
            raise(&mut replica, S1, T1, 2),
            raise(&mut replica, S2, T2, 3),
        ];
        replica.advance(Duration::from_millis(1_500));
        one_device_plays_the_sound(
            &replica,
            &together,
            "three asks in two sessions coming due in one tick",
        );
        replica.advance(Duration::from_millis(3_000));
        let later = [raise(&mut replica, S1, T1, 4)];
        replica.advance(Duration::from_millis(1_500));
        one_device_plays_the_sound(&replica, &later, "an ask coming due 4.5 s after them");
    }

    pub fn run() -> i32 {
        super::common::run(&[(
            "ac2_only_one_of_two_devices_plays_the_sound_of_asks_coming_due_together_and_of_a_later_one",
            ac2_only_one_of_two_devices_plays_the_sound_of_asks_coming_due_together_and_of_a_later_one,
        )])
    }
}
