# #5872: a relay on a host you named, end to end

The host is a fresh Ubuntu LTS VM on this Mac, made by Lima from `tests/acceptance/5872/fixtures/relay.yaml` and named `game-box` in the hub. The desktop reaches it at `lima-dh5872-b409a1d0.local`. The proof ran on 2026-12-18 from 03:56 to 04:00 PST, at load average 14 to 20, with this branch's hub, CLI and release. `run.sh.txt` started it and `drive.ts.txt` drove it.

The driver calls the blind suite's own helpers and judges (`tests/acceptance/5872/helpers.ts`, `judges.ts`). They stand in for Claude Code and for you answering the ask, and they type the sudo password into the VM. Everything else ran for real: SSH, systemd, the firewall, the relay, the relay suite, the app and the web player. The certificate comes from the suite's own test authority, so the relay suite is given `--ca`.

What you gave: one root plan (`root-plan.json`). Its one authority ask names port 443 and says the relay needs no API key. Its default is decline.

Files:
- `listing.json`: the release's `relay/` listing. It holds `deep-relay` for Linux x86_64 and arm64, each with its SHA-256.
- `host-relay.txt`: `deep host relay`, the ask it raised, and the check it puts in `done.yaml`.
- `root-plan.json`: that ask.
- `root-terminal.txt`: the root plan as `deep host run` ran it. The relay answered within 0.1 s of a restart.
- `receipt.txt`: the claim's verdict, PASS, and the check's receipt.
- `relay-suite.json`: the relay suite, run from this Mac against the host's name. relay@1 PASS, with every check PASS. The hello allows 240 frames a second of 65,536 bytes. The suite opened 18 connections.
- `match.json`, `match-hashes.tsv`: two copies of the suite's fixture piece played through the relay, one in the app and one in the web player. All 600 steps have equal full-state hashes. The app ran 640 steps and the web player 638, and the app's record holds 51 of the web player's inputs.
- `remove.txt`: `deep host remove` undid all six changes in one root plan. Then the claim that the relay is removed passed.
- `remove-edited-unit.txt`: a line was added to the unit by hand, then `deep host remove` ran. The undo stopped at `/etc/systemd/system/deep-relay.service`, kept a backup, named both and read partial. With the line taken out, the rest undid.
- `plant-relay-binds-localhost.txt`: FAIL, naming the refused connection to the host's name on port 443.
- `plant-relay-not-enabled.txt`: FAIL, naming `deep-relay.service` as not enabled at boot.
- `plant-relay-copies-key-back.txt`: FAIL, naming the file on this desktop that holds the key.
- `plant-release-without-relay.txt`: BLOCKED, naming `relay/deep-relay-linux-arm64`. `deep host relay` exits 3 and raises no plan.
- `film-match.ts.txt`: the suite's `match.ts` from before its waits were redrafted, with filming added. It takes stills of the web player and of the app's panel, and a screencast of the web player.
- `tidy.mjs.txt`: turns each verdict's JSON into the lines above.
- `mdns-fix.sh.txt`: the workaround, described below.

Pictures and the recording are on `refs/evidence/5872`, listed in `media.json`:
- `5872-web-join-prompt.png`: the web player names the relay host and says two players play through it, with a Join button.
- `5872-web-mid-match.png`: "Joined.", taken while the two copies play.
- `5872-web-match-end.png`: "The match ended: left, since player 1 left." The app's copy stopped after its last step.
- `5872-web-match.mp4`: the web player from Join to the end of the match.
- `5872-app-panel.png`: the app's copy of the piece, in its panel, before it joins.

The table doesn't move in any of these. That is right for this piece: it keeps its match state in a logic program (score, serve and tally), and its boxes have no bodies. The match hashes are the proof that the two copies played the same match.

The mDNS workaround: the suite's VM recipe installs `avahi-daemon`, while the image already answers mDNS through systemd-resolved. With both running, a fresh host's `.local` name sometimes didn't resolve (#6060). For this filmed run only, `mdns-fix.sh.txt` turned avahi off on each fresh host. The suite has since been redrafted blind: each fresh host turns resolved's mDNS off, keeps avahi, and is used once its name answers. Its runs since had no outside help, and every fresh host's name answered: `setup.test.ts` 7/7, `plants.test.ts` 3/3, `blocked.test.ts` 5/5 and `release.test.ts` 1/1.

What the proof leaves: nothing on the host. The suite's own reading after the last removal is an empty list, and the VM is deleted.
