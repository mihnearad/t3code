import { describe, expect, it } from "@effect/vitest";
import { CommandId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";

import { isAutoTitleTurn, threadAcceptsAutoTitle } from "./autoTitleRegeneration.ts";

const lineage = {
  parentThreadId: null,
  relationshipToParent: null,
  rootThreadId: ThreadId.make("thread:root"),
} as const;
const thread = { titleRenamed: false, titleRegeneration: null, lineage };

describe("isAutoTitleTurn", () => {
  it("fires on every multiple of N", () => {
    expect(isAutoTitleTurn(10, 9)).toBe(false);
    expect(isAutoTitleTurn(10, 10)).toBe(true);
    expect(isAutoTitleTurn(10, 11)).toBe(false);
    expect(isAutoTitleTurn(10, 20)).toBe(true);
  });

  it("never fires when the setting is off or no run completed", () => {
    expect(isAutoTitleTurn(0, 10)).toBe(false);
    expect(isAutoTitleTurn(10, 0)).toBe(false);
  });
});

describe("threadAcceptsAutoTitle", () => {
  it("accepts a listed thread with messages", () => {
    expect(threadAcceptsAutoTitle(thread, 4)).toBe(true);
  });

  it("keeps a title the user set by hand", () => {
    expect(threadAcceptsAutoTitle({ ...thread, titleRenamed: true }, 4)).toBe(false);
  });

  it("does not queue a second regeneration while one is pending", () => {
    const titleRegeneration = {
      requestId: CommandId.make("command:other"),
      startedAt: DateTime.makeUnsafe("2026-12-06T00:00:00.000Z"),
    };
    expect(threadAcceptsAutoTitle({ ...thread, titleRegeneration }, 4)).toBe(false);
  });

  it("skips side chats, subagents and threads without messages", () => {
    expect(threadAcceptsAutoTitle({ ...thread, lineage: { ...lineage, sideChat: true } }, 4)).toBe(
      false,
    );
    expect(
      threadAcceptsAutoTitle(
        { ...thread, lineage: { ...lineage, relationshipToParent: "subagent" } },
        4,
      ),
    ).toBe(false);
    expect(threadAcceptsAutoTitle(thread, 0)).toBe(false);
  });
});
