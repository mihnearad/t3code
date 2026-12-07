# Automatic thread title regeneration

- Status: Shipped on `rad` (07/12/2026).
- Started: 06/12/2026

## Goal

Keep a long thread's title current without the manual "Regenerate title"
action. After every N completed runs, the server regenerates the title.

## Setting

`threadTitleRegenerateEveryTurns` in `settings.json`: a whole number from 0 to 1000. The default is 0 (off). There is no Settings UI and no project override,
to keep the diff small. Each regeneration costs one text-generation call.

## How it works

- `handleRunUpdate` in `Orchestrator.ts` reacts to each completed run. Failed,
  interrupted and cancelled runs do not count and do not trigger.
- When the count of completed runs is a multiple of N, it sends the same
  `thread.metadata.update` command with `regenerateTitle: true` as the manual
  action. The command ID is `command:auto-title:<runId>`, so a replay does not
  queue a second regeneration.
- It skips a thread that was named by hand (`titleRenamed`), a thread with a
  regeneration in progress, side chats, subagent and workflow step threads,
  and threads without messages. Threads started from the CLI or MCP with a
  title count as named by hand.
- The decision logic is in `autoTitleRegeneration.ts`, so the change in
  `Orchestrator.ts` stays small for upstream merges.

## Rollback

Set the setting to 0, or revert the commit.
