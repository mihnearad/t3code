# Deploying the `rad` fork

This page applies to the `rad` branch of the RAD Digital Solutions fork only. It
replaces the official nightly on our own machines with a build of `rad`. The
upstream release workflow is in [release.md](./release.md).

Agents run the whole cycle (check, merge, verify, push, build, install, Mac
line) with the `rad-nightly` skill in `.claude/skills/rad-nightly/`. This page
describes the steps it uses.

The Linux hosts run the normal `t3` service. We install our build through
`t3 update` from a private feed, so `t3 service`, the database backup and the
automatic rollback on a failed start continue to work. The Mac runs only the
desktop app, which we build on the Mac.

## Merge an upstream nightly

On a clean `rad` checkout, run:

```sh
scripts/rad-merge-nightly.sh            # the newest nightly tag
scripts/rad-merge-nightly.sh <tag>      # or a specific tag
```

The script merges the tag, stops on conflicts or duplicate migration numbers,
runs `vp i` and then `vp run check:changed <tag>`. Against the tag, the
changed files are the fork's own changes, so the check selects the tests for
our features. The script prints the files that both sides changed, because
upstream can rename code that our features or tests use. It does not push,
build or restart.

A global gitleaks pre-commit hook often blocks the merge commit on upstream
test fixtures and `.repos/` content. Run `scripts/rad-gitleaks-merge-gate.sh <tag>`.
When it exits 0, every finding is also in the public upstream tag at the same
path, and `SKIP_GITLEAKS=1 git commit` is safe. Any other finding came from
the fork or from a conflict resolution: do not skip the hook.

## Version number

Use the `preview` shape: `<base>-preview.<YYYYMMDD>.<n>`, for example
`0.1.8-preview.20261107.1`. Use the base version of the current nightly.

T3 Code gives preview builds no update feed and never offers them as updates.
Thus the nightly does not replace our build. A preview version also sorts
above the nightly with the same base version, so no `--allow-downgrade` is
necessary.

## Build the Linux archive

The native executable step needs the exact Node version in the root `package.json`
engines (26.13.1 at the time of writing). Put that Node first in `PATH`, or the
build stops with "Native CLI executables must be built with Node ...".

Build in a separate worktree, because the version step changes every
`package.json`. You need `vp`, `cargo` and `patchelf`. If `patchelf` is not
installed, `uv tool install patchelf` installs it without sudo.

```sh
V=0.1.8-preview.20261107.1
git worktree add --detach ../t3code-rad-build rad   # or: git -C ../t3code-rad-build checkout --detach rad
cd ../t3code-rad-build
vp i
node scripts/update-release-package-versions.ts "$V"
vp run build:desktop:bundle
node apps/server/scripts/cli.ts build-exe --verbose
cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml
mkdir -p ../t3-rad-feed/rm/linux-x64
cp native/resource-monitor/target/release/t3-resource-monitor ../t3-rad-feed/rm/linux-x64/
node scripts/build-cli-archive.ts --platform linux --arch x64 --version "$V" \
  --resource-monitor-dir ../t3-rad-feed/rm --output-dir ../t3-rad-feed/out
```

Make sure that the extracted binary reports the correct version:

```sh
tar -xzf ../t3-rad-feed/out/t3-$V-linux-x64.tar.gz -C /tmp
/tmp/t3-$V-linux-x64/t3 --version   # t3 v<V>
```

## Make the feed

`t3 update` reads a feed with the same layout as the GitHub release downloads:

```sh
cd ../t3-rad-feed
mkdir -p feed/v$V
cp out/t3-$V-linux-x64.tar.gz feed/v$V/
(cd feed/v$V && sha256sum t3-$V-linux-x64.tar.gz > SHA256SUMS)
```

To install on another host, copy the feed to it first. Then each host serves
the feed on `127.0.0.1` only, and no port opens on the network:

```sh
scp -r feed <user>@<host>:t3-rad-feed
ssh <user>@<host> 'cd ~/t3-rad-feed/v'"$V"' && sha256sum -c SHA256SUMS'
```

## Install on a host

Restarting the service stops all agent turns, terminals and remote clients on
that host. Make sure nothing important is running first.

```sh
cd ~/t3-rad-feed   # the feed folder itself, the one that contains v<V>/, not its parent
python3 -m http.server 18765 --bind 127.0.0.1 &
SERVER_PID=$!
T3CODE_RELEASE_BASE_URL=http://127.0.0.1:18765 t3 update "$V" --yes
kill "$SERVER_PID"
```

`t3 update` asks you to confirm a preview build in a terminal, even with
`--yes`. When you run it without a terminal, for example through a
non-interactive SSH command, wrap it in `script` and send the answer:

```sh
(sleep 3; printf 'y\r'; sleep 300) | T3CODE_RELEASE_BASE_URL=http://127.0.0.1:18765 \
  script -qec "t3 update $V --yes" /dev/null
```

Then make sure that the service runs the new version:

```sh
t3 --version
t3 service status
```

## Build the Mac desktop app

Do this on the Mac, after you push `rad` to the fork. Use the same version
number as the servers. The Mac keeps a permanent checkout of the fork. Clone it
one time only:

```sh
git clone https://github.com/mihnearad/t3code.git <checkout> && git -C <checkout> checkout rad
```

For each update, pull `rad` and run the script with the same version as the
servers and the SHA-1 of the Apple Development certificate:

```sh
cd <checkout> && git restore . && git checkout rad && git pull --ff-only origin rad \
  && RAD_SIGN_ID=<identity-hash> bash scripts/rad-mac-update.sh <V>
```

`scripts/rad-mac-update.sh` builds the `.dmg`, quits the app, archives the
installed app as a zip in `~/T3-app-backup`, installs the new app in
`/Applications`, signs it and opens it.

Obey these rules when you change the script:

- Keep `set -euo pipefail` in the subshell, and keep the checks before the
  lines that change `/Applications`. Without them, a failed step leaves
  `$NAME` empty and the next lines operate on `/Applications` itself.
- `git restore .` discards all uncommitted changes in the checkout. The
  version step changes every `package.json` and the next pull fails if these
  changes stay. Do not edit files by hand in this checkout.
- A preview version builds an app named `T3 Code (Beta).app`. A nightly build
  is named `T3 Code (Nightly).app`, so the two can stay in `/Applications`
  together.
- The `hdiutil` deprecation warnings have no effect on the result.
- Keep the old app as a zip, not as a second `.app`. Two bundles with the same
  bundle ID confuse macOS, and zip files are not registered as apps.
- The `codesign` identity is the SHA-1 hash of the Apple Development
  certificate (from `security find-identity`). A stable identity keeps the Local
  Network permission across rebuilds. `codesign --verify` stops the script, so a
  bad signature never launches. Sign before `xattr -cr`; this is the tested
  order.

If macOS blocks the first launch, right-click the app, then select Open. To go
back to the previous build, quit the app, remove it from `/Applications`, and
unzip `~/T3-app-backup/<name>-previous.zip` into `/Applications`:

```sh
ditto -x -k ~/T3-app-backup/"T3 Code (Beta)-previous.zip" /Applications
```

## Roll back to the nightly

`t3 update` removes the old version folders, so a rollback downloads the
nightly again from GitHub:

```sh
t3 update --channel nightly --allow-downgrade
```

On the Mac, quit `T3 Code (Beta)` and open `T3 Code (Nightly)`. If you removed
the nightly app, download it again from the GitHub releases page.
