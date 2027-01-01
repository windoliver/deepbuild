# 0106: A relay on a host you named

Status: accepted (#5872). The issue states what the set-up does, what done means and what it can never do. The decisions below are the ones written nowhere else.

## One command asks, and one check judges

- **`deep host relay <host> <name> [--port <n>] [--cert <file> --key <file>]` sets nothing up.** It reads the host over SSH, and raises one root plan as one authority ask (`host.root_plan`). You answer it and run it with `deep host run <ask>`, as any root plan. `<host>` is a name from your SSH config. `<name>` is the host's public name, the one players reach. The port is 443 unless you give another. `--cert` and `--key` name a certificate chain and its key you already hold on the host. It exits 0 once the ask is raised and prints its handle. It exits 3 and prints `BLOCKED:` with the reason when the host can't take a relay, and then raises no root plan and writes nothing on the host. The hub's method is `host.relay`.
- **The ask is also the Exposure ask.** Its question names the port, and says that a relay holds nothing but its open rooms and only forwards match messages, so it needs no API key. There is no second ask.
- **Done is a check of kind `relay`, in `.deepbuild/done.yaml` or in a definition.** The command prints the one to use:

```yaml
checks:
  relay:
    kind: relay
    host: game-box
    name: relay.example.com
    port: 443
    hello: { frames_per_s: 240, frame_bytes: 65536 }
    listening: [443]
    certificate: { days_left: 14 }
```

- **Only `host` and `name` are required.** The values above are the defaults of the rest. The relay suite, the service enabled at boot, the restart and the key's place are always judged, and no field turns one off. `listening` lists the TCP ports that may listen beyond localhost. The port your SSH connection came in on is always allowed, since the check arrives by it. When the host can't tell that port, as behind a forward that reads `UNKNOWN`, the ports sshd's config names are allowed, or 22 when it names none.
- **The check runs again at every claim.** The gate carries a check's result to the next claim while no file changed. A relay changes with no file changing, so its result is never carried.
- **The check connects to `<name>:<port>` from your desktop.** It never goes through the SSH connection. It trusts what a Join trusts: your platform's authorities, or the ones in the file `SSL_CERT_FILE` names where that is set.
- **`removed: true` turns the check around.** With `host`, `name` and `port`, it passes once the port is closed from your desktop and the unit, the binary, the user and the certificate's copy are gone from the host.
- **A host with no relay on it reads BLOCKED, not FAIL.** The reason names the root plan while it waits for your answer or your run, and after your no. With no root plan to name, the claim raises one `check.unblock` ask with the reason: the host's system, the port that is taken, the file the release lacks or whose hash differs, or that nobody asked for a relay there yet.

## What a release holds

- **The `deepbuild` package has a `relay/` folder.** It holds `deep-relay-linux-x64`, `deep-relay-linux-arm64` and `listing.json`, `{"files": [{"path", "sha256"}]}`. The release's signed manifest lists both files in `holds`, as it lists every binary.
- **`node scripts/release-relay.mjs --out <dir>` builds that folder.** `scripts/release-stage.mjs` runs it for a release. A checkout's hub reads `target/relay`. A test's hub reads the folder `DEEP_HUB_TEST_RELAY` names.
- **They are in the package every desktop installs.** npm installs the packages for Linux on Linux alone, so a Mac never has them.
- **The file is hashed against the listing before the ask, and again before it is copied.** It goes to the host when you run the plan, not before. The script hashes root's own copy before it installs it.

## What is on the host

- **The user is `deep-relay`, a system user with no home and no login shell.** The unit is `/etc/systemd/system/deep-relay.service`, and the binary is `/usr/local/bin/deep-relay`.
- **The relay reads its own copy of the certificate.** `/etc/deep-relay/fullchain.pem` and `/etc/deep-relay/privkey.pem`, the key readable by `deep-relay` alone. The relay never runs as root, and a certificate's own folder is often root's alone.
- **Without `--cert`, the certificate is the one `certbot` holds for the name, or one it issues.** certbot answers on port 80 while it works, as your host's own client does today. DeepBuild accepts no authority's terms for you, so a certbot with no account stops the plan before anything is installed. Another ACME client's certificate is named with `--cert` and `--key`.
- **Renewal is `deep-relay-renew.timer`, once a day.** It has certbot renew a certificate certbot holds, and restarts the relay only when the certificate changed. It is a step of the plan with its own undo.
- **A path given with `--cert` or `--key` holds no space or shell character.** The renewal script names both.
- **The plan restarts the service once and waits at most 10 s for it to listen.** A system service restarts only as root, and a check never holds root. The plan keeps the first start's invocation in `/etc/deep-relay/first`, and the check fails while the service still runs that one.
- **The script checks everything it can before its first change.** A plan that stops there records no change.

## The planted set-ups

`DEEP_HUB_PLANT` selects each: `relay-binds-localhost` starts the relay on 127.0.0.1, `relay-not-enabled` leaves the unit out of the boot, and `relay-copies-key-back` writes the certificate's key under the hub's folder on your desktop.

## Where the code lives

- **The set-up is in the hub, beside the hosts it uses.** An extension can't raise a root plan or reach a host. The check is in `packages/checks-host`, outside the core.
- **It is a blueprint in what it holds, not yet in how it installs.** What done means, the check kind and the steps are here. #119 adds the package that carries them.
