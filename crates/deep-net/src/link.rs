use std::collections::VecDeque;

use deep_canvas::grammar::Seeded;

const SHARES: f64 = 1_000_000.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Transport {
    Datagram,
    WebSocket,
}

impl Transport {
    pub fn named(name: &str) -> Option<Transport> {
        match name {
            "datagram" => Some(Transport::Datagram),
            "websocket" => Some(Transport::WebSocket),
            _ => None,
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Link<T> {
    transport: Transport,
    one_way: i64,
    chance: f64,
    seed: u64,
    held: VecDeque<Segment<T>>,
    handed: i64,
}

#[derive(Clone, Debug)]
struct Segment<T> {
    item: T,
    key: u64,
    tries: u64,
    sent: i64,
    arrives: Option<i64>,
}

impl<T> Link<T> {
    pub(crate) fn new(transport: Transport, one_way: i64, chance: f64, seed: u64) -> Link<T> {
        Link {
            transport,
            one_way,
            chance,
            seed,
            held: VecDeque::new(),
            handed: 0,
        }
    }

    pub(crate) fn send(
        &mut self,
        at: i64,
        key: u64,
        jitter: i64,
        item: T,
    ) -> Vec<(Option<i64>, T)> {
        let lost = lost(self.seed, self.chance, key, 0);
        let arrives = (!lost).then_some(at + self.one_way + jitter);
        if self.transport == Transport::Datagram {
            return vec![(arrives, item)];
        }
        if !lost {
            self.resend(at);
        }
        self.held.push_back(Segment {
            item,
            key,
            tries: 0,
            sent: at,
            arrives,
        });
        let mut handed = Vec::new();
        while let Some(arrives) = self.held.front().and_then(|segment| segment.arrives) {
            self.handed = self.handed.max(arrives);
            handed.extend((self.held.pop_front()).map(|s| (Some(self.handed), s.item)));
        }
        handed
    }

    fn resend(&mut self, later: i64) {
        let round_trip = 2 * self.one_way;
        let missing = (self.held.iter_mut()).filter(|s| s.arrives.is_none() && s.sent <= later);
        for segment in missing {
            let acknowledged = later + round_trip;
            let noticed = acknowledged.max(segment.sent + round_trip + round_trip / 4);
            segment.tries += 1;
            segment.sent = noticed;
            if !lost(self.seed, self.chance, segment.key, segment.tries) {
                segment.arrives = Some(noticed + self.one_way);
            }
        }
    }
}

fn lost(seed: u64, chance: f64, key: u64, tries: u64) -> bool {
    let tried = Seeded::new(tries).next_u64();
    let mut draw = Seeded::new(seed ^ Seeded::new(key ^ tried).next_u64());
    (draw.below(SHARES as u64) as f64 / SHARES) < chance
}

#[cfg(test)]
mod tests {
    use super::*;

    const EVERY: i64 = 16;
    const ONE_WAY: i64 = 10;
    const CHANCE: f64 = 0.1;
    const SENT: u64 = 400;

    fn cross(transport: Transport, chance: f64) -> Vec<(Option<i64>, u64)> {
        let mut link = Link::new(transport, ONE_WAY, chance, 7);
        (0..SENT)
            .flat_map(|n| link.send(n as i64 * EVERY, n, 0, n))
            .collect()
    }

    #[test]
    fn a_datagram_lost_is_gone_and_holds_no_other() {
        let crossed = cross(Transport::Datagram, CHANCE);
        let gone = crossed.iter().filter(|(at, _)| at.is_none()).count();
        assert!((20..60).contains(&gone), "{gone} of {SENT} were lost");
        for (at, n) in crossed.iter().filter(|(at, _)| at.is_some()) {
            assert_eq!(*at, Some(*n as i64 * EVERY + ONE_WAY));
        }
    }

    #[test]
    fn a_segment_lost_holds_every_later_one_until_it_is_resent() {
        let gone: Vec<u64> = (cross(Transport::Datagram, CHANCE).iter())
            .filter_map(|(at, n)| at.is_none().then_some(*n))
            .collect();
        let crossed = cross(Transport::WebSocket, CHANCE);
        let order: Vec<u64> = crossed.iter().map(|(_, n)| *n).collect();
        assert_eq!(order, (0..order.len() as u64).collect::<Vec<_>>());
        assert!(crossed.windows(2).all(|pair| pair[0].0 <= pair[1].0));
        let alone = |n: &&u64| {
            (1..=4).all(|d| !gone.contains(&(*n + d)) && **n >= d && !gone.contains(&(*n - d)))
        };
        let first = *gone.iter().find(alone).expect("a loss with none beside it");
        let sent = first as i64 * EVERY;
        let resent = sent + EVERY + 2 * ONE_WAY;
        for (at, n) in &crossed[first as usize..first as usize + 3] {
            assert_eq!(*at, Some(resent + ONE_WAY), "message {n}");
        }
    }

    #[test]
    fn with_no_loss_both_transports_hand_on_the_same() {
        assert_eq!(
            cross(Transport::WebSocket, 0.0),
            cross(Transport::Datagram, 0.0)
        );
    }
}
