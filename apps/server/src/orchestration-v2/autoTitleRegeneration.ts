import {
  isListedThreadLineage,
  type OrchestrationV2AppThread,
} from "@t3tools/contracts/orchestrationV2";

// rad fork: decides when a completed run regenerates its thread's title. Kept out of
// Orchestrator.ts so upstream merges touch as little fork code as possible.

export const isAutoTitleTurn = (every: number, completedRuns: number): boolean =>
  every > 0 && completedRuns > 0 && completedRuns % every === 0;

export const threadAcceptsAutoTitle = (
  thread: Pick<OrchestrationV2AppThread, "titleRenamed" | "titleRegeneration" | "lineage">,
  messageCount: number,
): boolean =>
  thread.titleRenamed !== true &&
  thread.titleRegeneration == null &&
  isListedThreadLineage(thread.lineage) &&
  messageCount > 0;
