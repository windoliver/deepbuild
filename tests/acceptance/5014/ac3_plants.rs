use crate::idle::run_planted;

const AGENTS_POLL: &str = "agents-poll-250ms";
const TERMINAL_POLL: &str = "terminal-poll-250ms";

fn fails_the_counter(test: &str, plant: &str, counter: &str) {
    let (passed, said) = run_planted(test, plant);
    let tail: String = said.lines().rev().take(40).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
    assert!(
        !passed && said.contains(counter),
        "FAIL: with DEEP_HUB_PLANT={plant}, {test} {} (a build without the env-plants feature plants nothing); its \
         output ends:\n{tail}",
        if passed { "passed" } else { "failed without its zero-reads counter's finding" }
    );
}

#[test]
fn ac3_a_planted_250_ms_agents_poll_fails_the_zero_hub_reads_counter() {
    fails_the_counter(crate::ac1_agents::ZERO_READS, AGENTS_POLL, "hub reads, not 0");
}

#[test]
fn ac3_a_planted_250_ms_terminal_poll_fails_the_zero_grid_reads_counter() {
    fails_the_counter(crate::ac2_terminal::ZERO_READS, TERMINAL_POLL, "grid reads, not 0");
}
