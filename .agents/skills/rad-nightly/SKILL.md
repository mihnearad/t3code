---
name: rad-nightly
description: Bring the rad fork up to the newest upstream T3 Code nightly from start to finish. Check for a new nightly tag, merge it, fix conflicts and breaks, verify, commit, push, build the Linux preview, install it on the Linux hosts and print the Mac update line. Use when asked to check for new releases or nightlies, update or sync the fork, or "merge, build, deploy". Only on the `rad` branch.
---

# Update rad to the newest nightly

The developer has authorised this whole cycle without approvals (16/12/2026).
Do every step yourself. Stop and ask only for a [stop condition](#stop-conditions).
Give short progress lines while you work. At the end, report in the format in
[Report](#report).

Use Node from the root `package.json` engines: prepend
`~/.local/share/fnm/node-versions/v<engines.node>/installation/bin` to `PATH`
for every `vp` and build command. Run `git` test suites with
`GIT_CONFIG_GLOBAL=/dev/null` (the global `core.hooksPath` breaks them).
Read [merge-notes.md](references/merge-notes.md) before you resolve conflicts.

## 1. Check

```sh
git fetch upstream --tags --quiet
git tag -l 'v*-nightly.*' --sort=-v:refname | head -1
```

If `rad` already contains that tag, say so and stop. Otherwise, before the
merge, show the developer a short summary: the commit count, the main
features (`git log --no-merges --format=%s <last-merged-tag>..<tag> | grep ^feat`),
and the files that a dry run says will conflict
(`git merge-tree --write-tree --name-only HEAD <tag>`). Then continue at once.

## 2. Merge

On a clean `rad`, run `scripts/rad-merge-nightly.sh <tag>`. If it stops on
conflicts:

- i18n catalogs: `git checkout --theirs` them; they are regenerated in step 3.
- `oxlint-plugin-t3code/legacy-mock-soup-allowlist.json`: take upstream's copy,
  then add back only the rad tests that lint flags in step 3.
- A file that upstream rewrote and rad changed a little (`git diff <base> HEAD -- <file>`
  is small): take upstream's copy and apply the rad diff again in the new layout.
- Other files: keep both sides. Rad behaviour must stay the same, and upstream's
  change must still apply (see merge-notes for known places).

Then `vp i`, `vp run @t3tools/web#i18n:generate`, `vp fmt apps/web/src/i18n/translations/`.

## 3. Verify

All of these must pass before you commit:

1. No duplicate migration numbers in `apps/server/src/persistence/Migrations`.
2. `vp run i18n:check`.
3. `vp run check` (whole workspace: format, lint, types; about 1 minute).
   Usual breaks are renamed or changed upstream APIs in rad code. Fix them the
   way upstream changed its own call sites (`git log -S<symbol> <base>..<tag>`).
4. Tests that rad changed, per package, plus the test files of every
   conflicted source file:
   `git diff --name-only <tag> -- '*.test.ts' '*.test.tsx'`, run with
   `vp test run <files>` from each package folder; browser tests with
   `vp test run --project browser <files>` in `apps/web`. Do not run
   `check:changed` here: its test step picks over 1000 files and times out.

## 4. Commit and push

Commit normally first. If the global gitleaks hook blocks the merge commit, run
`scripts/rad-gitleaks-merge-gate.sh <tag>`. If it exits 0 (every finding is
also in the upstream tag), commit with `SKIP_GITLEAKS=1`. Never use
`SKIP_GITLEAKS=1` for any other reason, and never print a finding's value.
Commit message: `chore: merge upstream nightly <version>` plus the attribution
trailers. Then `git push origin rad`.

## 5. Build

Version: `<base>-preview.<YYYYMMDD>.<n>`, base from the nightly tag, `n` = 1
unless that version already exists in `../t3-rad-feed/feed/`.

```sh
git -C ../t3code-rad-build restore . && git -C ../t3code-rad-build checkout --detach rad
bash ../t3-rad-feed/build.sh <version> > ../t3-rad-feed/build-<YYYYMMDD>.log 2>&1
```

Run the build in the background (about 10 minutes). It must end with `BUILD-OK`.

## 6. Deploy

```sh
bash ../t3-rad-feed/deploy.sh <version>
```

Run it in the background: it takes about 10 minutes per host. It installs on this host and every remote host, and checks that each host
reports `t3 v<version>` and an active service. Restarting the service stops
agent turns on that host; this session does not run under that service. An
unreachable host is skipped: report it, it is not a stop condition.

## 7. Mac

The Mac builds its own app. Print this line for the developer, with
`MAC_DIR` and `RAD_SIGN_ID` from `../t3-rad-feed/mac.conf` (private, not in the
repo):

```sh
cd <MAC_DIR> && git restore . && git checkout rad && git pull --ff-only origin rad && RAD_SIGN_ID=<RAD_SIGN_ID> bash scripts/rad-mac-update.sh <version>
```

## Stop conditions

Stop, leave the work in place, and ask the developer only when:

- The gitleaks gate finds anything that is not in the upstream tag.
- A conflict where the rad feature and upstream's change need different
  behaviour, so a merge of both is a product decision.
- Checks or tests fail and the fix is not small and clear (more than a
  call-site update, or it changes how a rad feature behaves).
- Upstream adds a migration with the same number as a rad migration.
- The build fails for a reason other than the environment (a missing tool or
  wrong Node version you can fix).
- A host fails to start the new version (`deploy.sh` reports a version or
  service mismatch). Roll back on that host with
  `t3 update --channel nightly --allow-downgrade` only if the developer agrees.

## Report

End with: the tag merged and commit count, conflicts and how you resolved each,
code fixes you made, test totals, the pushed commit, the version built, each
host's result, and the Mac line. Then add anything new you learned to
[merge-notes.md](references/merge-notes.md) and commit it to `rad`.
