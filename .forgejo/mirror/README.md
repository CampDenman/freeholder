<!-- Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0 -->
# Self-hosted Forgejo mirror sync

GitHub `CampDenman/freeholder` supplies the reviewed source. A self-hosted Forgejo
mirror (for example `forge.example.com/owner/freeholder`) can follow GitHub `main`
using `.forgejo/mirror/sync-main.sh`. The sync fetches both tips afresh, logs their
SHAs and commit counts, and fast-forwards only the mirror's `main` branch. It
requires the old mirror tip to be an ancestor of upstream and guards against
overwriting a concurrent change. `--check` exits 0 when the tips match, 1 when a
fast-forward is available, and 2 when mirror-only commits exist.

## Set up the timer

Use a Linux operations host with Git, Bash, OpenSSH, `flock` and systemd.
Replace `forge.example.com:2222/owner/freeholder.git` with your Forgejo mirror URL
in `freeholder-mirror.service`, then install the units from the repository root:

```sh
sudo useradd --system --user-group --home-dir /var/lib/freeholder-mirror \
  --shell /usr/sbin/nologin freeholder-mirror
sudo install -d -m 0700 -o freeholder-mirror -g freeholder-mirror /var/lib/freeholder-mirror
sudo -u freeholder-mirror git init --bare /var/lib/freeholder-mirror/cache.git
sudo install -D -m 0755 .forgejo/mirror/sync-main.sh /usr/local/libexec/freeholder-mirror-sync
sudo install -m 0644 .forgejo/mirror/freeholder-mirror.service \
  .forgejo/mirror/freeholder-mirror.timer /etc/systemd/system/
```

Generate an unattended SSH key for `freeholder-mirror` at
`/var/lib/freeholder-mirror/id_ed25519`. Add its public half as a write-enabled
deploy key on your mirror repository only. Install the independently verified SSH
host key for `[forge.example.com]:2222` in
`/var/lib/freeholder-mirror/known_hosts`, readable by the service user. Keep
both files inside the service's private state directory.

Run a read-only comparison before enabling updates:

```sh
sudo -u freeholder-mirror env \
  GIT_SSH_COMMAND='/usr/bin/ssh -F /dev/null -i /var/lib/freeholder-mirror/id_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/var/lib/freeholder-mirror/known_hosts' \
  /usr/local/libexec/freeholder-mirror-sync --check /var/lib/freeholder-mirror/cache.git \
  https://github.com/CampDenman/freeholder.git \
  ssh://git@forge.example.com:2222/owner/freeholder.git
```

If the tips match or there are zero mirror-only commits, start the service
and inspect the first run before enabling the timer:

```sh
sudo systemctl daemon-reload
sudo systemctl start freeholder-mirror.service
sudo journalctl -u freeholder-mirror.service -n 30 --no-pager
sudo systemctl enable --now freeholder-mirror.timer
```

A mirror push can trigger Forgejo's `main` workflows. Review the mirror's
Actions configuration before the first write. Keep deployment credentials in
the private Forgejo repository rather than in a public repository.
