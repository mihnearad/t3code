# Merge notes for rad

Lessons from earlier merges. Add new ones at the end of the right section;
remove a note when upstream code makes it untrue.

## Files that conflict often

- `apps/web/src/i18n/translations/*.json`: every merge. Take upstream's, then
  `vp i` before `vp run @t3tools/web#i18n:generate`, then `vp fmt` on them.
  `pl.json` can miss rad-only keys: fill them with English.
- `oxlint-plugin-t3code/legacy-mock-soup-allowlist.json`: upstream keeps
  removing entries as it migrates tests. Take upstream's, then add the rad
  tests that `t3code/no-mock-soup-in-tests` flags (so far:
  `WorkspaceFileSystem.mutations.test.ts`, `WorkspaceUpload.test.ts`,
  `useWorkspaceUpload.test.ts`).
- `apps/server/src/workspace/WorkspaceEntries.ts`: rad coalesces rescans per
  cwd (`rescan`, `drainRescans`, `refreshStates`); a passive caller returns at
  once while a rescan runs, or upstream's test hangs. Upstream edits the old
  inline loop: move its change into `rescan` (16/12/2026: the passive idle
  window `passiveRefreshActiveMillis`; 30/12/2026: `lastSearchedAt` and `markSearched`
  became the `searches` map, which also holds the directory identity).
- `apps/server/src/workspace/WorkspaceSearchIndex.ts` and
  `WorkspaceFileSystem.test.ts`: rad filters upload-part files
  (`isUploadPartFilePath`). Keep both sides.
- `apps/server/src/ws.ts`: rad adds handlers for `projectsDeleteEntry`,
  `projectsCreateUploadUrl`, `projectsMoveEntry`, `projectsCreateDirectory`
  (next to `projectsWriteFile`) and `vcsGetGraph`, `vcsGetRepositoryRefs`,
  `vcsGetCommitDetails` (next to `reviewGetBranchCommits`), plus the
  `VcsGraphService` service in the same layer. Since 16/12/2026 upstream splits
  ws RPCs into groups; take upstream's file and add these again.
- `packages/contracts/src/settings.ts`: rad adds
  `ThreadTitleRegenerateEveryTurns`. Keep both sides.
- `FileBrowserPanel.tsx`: rad keeps its own `useWorkspaceDownload`; upstream's
  `useFileDownload` stays for ChatMarkdown.
- `ChatView.tsx`: rad keeps `gitGraphAvailable`.
- `apps/server/src/orchestration-v2/Orchestrator.ts`: rad calls
  `regenerateTitleEveryTurns` in `handleRunUpdate` when a run completes.
  Upstream adds calls at the same place (19/12/2026:
  `notifyDroppedSteerSenders`). Keep both: rad's call first.
- `apps/web/src/components/chat/DiffStatLabel.tsx`: rad only exports
  `formatCompactDiffCount` for `GitGraphDetails.tsx`. Take upstream's file and
  add `export` again.

- `apps/web/src/components/chat/RightPanelSurfaceContent.tsx`: since
  22/12/2026 upstream loads panels with `lazyPanel`. Load `GitGraphPanel` the
  same way.
- `apps/web/src/components/files/FileBrowserPanel.browser.test.tsx`: upstream
  download tests expect `(cwd, path)`. Rad's `useWorkspaceDownload` mock gets
  only `path`.
- `WorkspaceFileSystem.ts`: upstream saves through `writeTarget` with a lock
  per file and `ifRevisions`. Keep rad's `createOnly` in the contract and the
  open flags, and add rad's four methods to the returned service.

- `FileBrowserPanel.tsx` since 26/12/2026: upstream has multi-file Download and
  Copy file. Rad uses `useWorkspaceDownload` for one file (progress, cancel) and
  upstream's `useFileDownload` for a multi-selection. The browser test mocks both.
- `FileBrowserPanel.tsx` since 30/12/2026: upstream keeps one `dragMention` in
  state and ends drags with `endRowDrag`. Keep rad's `isRootDrop`, `onDragOver`,
  `onDragLeave` and `onDrop` next to it.
- `WorkspaceFileSystem.ts` since 26/12/2026: upstream writes with
  `replaceContents`. Rad's `createOnly` needs its own `O_EXCL` write.

## Upstream API changes that broke rad code

- General Translation v12: `gt("x")` and `m(msg("{a}"),{a})` became gt`x` and
  `m(msg`${{a}}`)`. Typecheck does not catch `msg` with braces: grep for it.
- 16/12/2026: the global `m` in `~/i18n/messages` is gone. In components use
  `const m = useMessages()` (from `gt-react`); in async code
  `const m = await getMessages()`; pass `m: M` to sync helpers.
  `showAnchoredCopyErrorToast(ref, error, m)` and
  `formatEnvironmentQueryError(cause, m)` now take `m`.
- `formatAttachmentSize(bytes, resolve, locale)`; `formatCompactDiffCount`
  takes an `Intl.NumberFormat`; `selectCommit` takes a repositoryPath;
  `revisionedQuery` moved to `@t3tools/client-runtime/state/revisionedQuery`.
- Upstream can remove an import that a rad test still uses (16/12/2026: `vi`
  in `WorkspaceEntries.test.ts`).
- Upstream renames internals that rad tests spy on (4606: `scanFiles` became
  `scanFilesAsync`).

- 22/12/2026: `formatRelativeTimeLabel(iso, m, nowMs?)` moved from
  `~/timestampFormat` to `@t3tools/client-runtime/relative-time`.

- 26/12/2026: the `@t3tools/contracts` barrel is gone. Import from subpaths
  (`@t3tools/contracts/git`, `/baseSchemas`, `/auth`, ...). `effect/http` and
  `effect/reactivity` need namespace subpath imports
  (`import * as Atom from "effect/reactivity/Atom"`).
- 26/12/2026: `client-runtime` exports are plain strings. Add rad's
  `state/git-graph`, `git-graph-collapse` and `git-graph-layout` again.

## Process

- Gitleaks blocks most merge commits on `.repos/` and upstream test fixtures.
  `scripts/rad-gitleaks-merge-gate.sh` decides if the skip is safe.
- `check:changed` against the tag picks over 1000 test files and times out;
  it also exits 0 when format or typecheck fail. Use the steps in the skill.
- Web browser tests need `--project browser`.
- The duplicate migration check must ignore `*.test.ts`: each migration can
  have a test file with the same number.
- A new nightly can raise the Node version in `engines`: `fnm install <version>`.
- `scripts/rad-merge-nightly.sh` ends with `check:changed`, which times out. When
  the dry run shows no conflicts, run `git merge --no-ff --no-commit <tag>` and
  then the skill's own checks (28/12/2026: 470 commits, no conflicts, no fixes).
- 30/12/2026: the full `vp run check` needs about 12 GB. When memory is short, run
  it in three parts one after another: `apps/web`, `apps/server`, then all other
  tracked paths except `.repos`. Each part takes about 10 seconds.
