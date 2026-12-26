import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { VcsCommitDetailsResult } from "@t3tools/contracts/git";
import * as Schema from "effect/Schema";
import { Check, Copy, FileDiff, File as FileIcon } from "lucide-react";
import { part, plural, T, useGT, useMessages } from "gt-react";
import { useRef, useState, type ReactNode } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import { cn } from "~/lib/utils";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useDiffPanelStore } from "~/diffPanelStore";
import { useRightPanelStore } from "~/rightPanelStore";
import { gitGraphEnvironment } from "~/state/gitGraph";
import { useEnvironmentQuery } from "~/state/query";
import {
  showAnchoredCopyErrorToast,
  ANCHORED_COPY_TOAST_TIMEOUT_MS,
} from "../ui/anchoredCopyToast";
import { Button } from "../ui/button";
import { MiddleTruncate } from "../ui/middle-truncate";
import { ScrollArea } from "../ui/scroll-area";
import { Skeleton } from "../ui/skeleton";
import { formatCompactDiffCount } from "../chat/DiffStatLabel";
import { GitGraphRefBadge } from "./GitGraphRefBadge";
import { columnMaxSize, GitGraphResizeHandle } from "./GitGraphResizeHandle";
import {
  formatCommitDate,
  pathBasename,
  refBadgeLabel,
  splitCommitTrailers,
  type GitGraphDisplayRow,
} from "./gitGraph.logic";

function openCommitInDiff(threadRef: ScopedThreadRef, sha: string) {
  useDiffPanelStore.getState().selectCommit(threadRef, sha, null);
  useRightPanelStore.getState().open(threadRef, "diff");
}

function openUncommittedInDiff(threadRef: ScopedThreadRef) {
  useDiffPanelStore.getState().selectGitScope(threadRef, "unstaged");
  useRightPanelStore.getState().open(threadRef, "diff");
}

function CopyHashButton({ sha }: { sha: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const m = useMessages();
  const { copyToClipboard, isCopied } = useCopyToClipboard<void>({
    onError: (error) => showAnchoredCopyErrorToast(ref, error, m),
    timeout: ANCHORED_COPY_TOAST_TIMEOUT_MS,
  });
  return (
    <Button ref={ref} variant="outline" size="xs" onClick={() => copyToClipboard(sha, undefined)}>
      {isCopied ? <Check /> : <Copy />}
      {isCopied ? <T>Copied</T> : <T>Copy hash</T>}
    </Button>
  );
}

function Field(props: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="min-w-0 break-words text-foreground">{props.children}</dd>
    </>
  );
}

function RefBadges({ row }: { row: GitGraphDisplayRow }) {
  if (row.refs.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {row.refs.map((badge) => (
        <GitGraphRefBadge
          key={badge.kind === "head" ? "head" : `${badge.kind}:${badge.name}`}
          badge={badge}
          color={row.layout.color}
        />
      ))}
    </div>
  );
}

const CARD_HEIGHT_KEY = "t3code.gitGraph.detailsCardHeight";
const CARD_HEIGHT_DEFAULT = 224;
const CARD_HEIGHT_MIN = 160;
const CARD_HEIGHT_MAX_RATIO = 0.7;

/** The card sits in the surface root, whose height bounds the card at 70%. */
function maxCardHeight(card: HTMLElement): number {
  const surface = card.parentElement?.clientHeight ?? 0;
  return Math.max(CARD_HEIGHT_MIN, Math.floor(surface * CARD_HEIGHT_MAX_RATIO));
}

const COLUMN_WIDTH_KEY = "t3code.gitGraph.detailsColumnWidth";
const COLUMN_WIDTH_DEFAULT = 320;
const COLUMN_WIDTH_MIN = 260;
const COLUMN_WIDTH_MAX = 560;
const maxColumnWidth = columnMaxSize(COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN);

/** The wide layout gives the card its own column; the narrow one a resizable card under the graph. */
function DetailsShell(props: { layout: "column" | "card"; children: ReactNode }) {
  const gt = useGT();
  const cardRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useLocalStorage(CARD_HEIGHT_KEY, CARD_HEIGHT_DEFAULT, Schema.Number);
  const [width, setWidth] = useLocalStorage(COLUMN_WIDTH_KEY, COLUMN_WIDTH_DEFAULT, Schema.Number);
  const body = (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col gap-3 p-3 text-card-foreground">{props.children}</div>
    </ScrollArea>
  );
  if (props.layout === "column") {
    return (
      <div
        ref={columnRef}
        data-git-graph-column
        style={{ width: Math.min(COLUMN_WIDTH_MAX, Math.max(COLUMN_WIDTH_MIN, width)) }}
        className="relative flex min-h-0 shrink-0"
      >
        <div className="flex min-h-0 w-full flex-col overflow-hidden rounded-xl border bg-card">
          {body}
        </div>
        <GitGraphResizeHandle
          orientation="vertical"
          targetRef={columnRef}
          size={width}
          defaultSize={COLUMN_WIDTH_DEFAULT}
          minSize={COLUMN_WIDTH_MIN}
          maxSize={maxColumnWidth}
          ariaMax={COLUMN_WIDTH_MAX}
          growDirection={-1}
          label={gt`Resize commit details`}
          onSizeChange={setWidth}
          className="-left-[3px]"
        />
      </div>
    );
  }
  return (
    <div
      ref={cardRef}
      style={{ height: Math.max(CARD_HEIGHT_MIN, height), maxHeight: "70%" }}
      className="m-2 flex min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border bg-card"
    >
      <GitGraphResizeHandle
        orientation="horizontal"
        targetRef={cardRef}
        size={height}
        defaultSize={CARD_HEIGHT_DEFAULT}
        minSize={CARD_HEIGHT_MIN}
        maxSize={maxCardHeight}
        growDirection={-1}
        label={gt`Resize details`}
        onSizeChange={setHeight}
      />
      {body}
    </div>
  );
}

export function GitGraphDetails(props: {
  row: GitGraphDisplayRow;
  environmentId: EnvironmentId;
  threadRef: ScopedThreadRef;
  cwd: string;
  /** The wide layout puts the card in its own column; the narrow one under the graph. */
  layout: "column" | "card";
}) {
  const { row } = props;
  const gt = useGT();
  const decimal = new Intl.NumberFormat(useFormattingLocale(), { maximumFractionDigits: 1 });
  const sha = row.commit?.sha ?? null;
  const detailsQuery = useEnvironmentQuery(
    sha === null
      ? null
      : gitGraphEnvironment.commitDetails({
          environmentId: props.environmentId,
          input: { cwd: props.cwd, sha },
        }),
  );
  const details = detailsQuery.data?.sha === sha ? detailsQuery.data : null;
  // Keep the last loaded commit on screen while the next one loads, so the card does not collapse.
  const [shownDetails, setShownDetails] = useState<VcsCommitDetailsResult | null>(details);
  if (details !== null && details !== shownDetails) setShownDetails(details);
  if (row.worktree) {
    const worktree = row.worktree;
    return (
      <DetailsShell layout={props.layout}>
        <div className="text-sm font-medium text-warning-foreground">
          <T>Uncommitted changes</T>
        </div>
        <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <Field label={gt`Folder`}>{pathBasename(worktree.path)}</Field>
          <Field label={gt`Files`}>{worktree.changedFiles}</Field>
          <Field label={gt`Based on`}>
            <span className="font-mono">{worktree.sha?.slice(0, 7)}</span>
          </Field>
        </dl>
        {worktree.isCurrent ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="xs"
              onClick={() => openUncommittedInDiff(props.threadRef)}
            >
              <FileDiff />
              <T>Open in Diff</T>
            </Button>
          </div>
        ) : null}
      </DetailsShell>
    );
  }

  const commit = row.commit;
  if (commit === null || sha === null) return null;
  const subject = details?.subject ?? commit.subject;
  const parents = details?.parents ?? commit.parents;
  const loaded = details ?? shownDetails;
  const stale = details === null && loaded !== null;
  const { message, trailers } = splitCommitTrailers(loaded?.body ?? "");
  return (
    <DetailsShell layout={props.layout}>
      <RefBadges row={row} />
      <div className="text-sm font-medium text-foreground">{subject}</div>
      <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        <Field label={gt`Commit`}>
          <span className="font-mono">{sha}</span>
        </Field>
        <Field label={gt`Parents`}>
          {parents.length === 0 ? (
            <T>None</T>
          ) : (
            <span className="font-mono">
              {parents.map((parent) => parent.slice(0, 7)).join(", ")}
            </span>
          )}
        </Field>
        <Field label={gt`Author`}>{details?.authorName ?? commit.authorName}</Field>
        <Field label={gt`Date`}>{formatCommitDate(details?.authoredAt ?? commit.authoredAt)}</Field>
        {row.refs.length > 0 ? (
          <Field label={gt`On`}>{row.refs.map(refBadgeLabel).join(", ")}</Field>
        ) : null}
      </dl>
      <div className="flex flex-wrap gap-2">
        <CopyHashButton sha={sha} />
        <Button variant="outline" size="xs" onClick={() => openCommitInDiff(props.threadRef, sha)}>
          <FileDiff />
          <T>Open in Diff</T>
        </Button>
      </div>
      {detailsQuery.error ? (
        <div className="flex items-center justify-between gap-2 text-xs text-destructive-foreground">
          <span className="min-w-0 truncate">{detailsQuery.error}</span>
          <Button variant="outline" size="xs" onClick={detailsQuery.refresh}>
            <T>Retry</T>
          </Button>
        </div>
      ) : loaded === null ? (
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="mt-2 h-4 w-1/3" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : (
        <div aria-busy={stale} className={cn("flex min-h-0 flex-col gap-3", stale && "opacity-50")}>
          {message ? (
            <p className="whitespace-pre-line text-sm text-foreground/75">{message}</p>
          ) : null}
          {trailers.length > 0 ? (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
              {trailers.map((trailer) => (
                <Field key={`${trailer.label}:${trailer.value}`} label={trailer.label}>
                  {trailer.value}
                </Field>
              ))}
            </dl>
          ) : null}
          <div className="flex min-h-0 flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                {loaded.filesTruncated
                  ? gt`${plural(
                      { count: loaded.files.length },
                      {
                        one: part`${{ count: loaded.files.length }} changed file (truncated)`,
                        other: part`${{ count: loaded.files.length }} changed files (truncated)`,
                      },
                    )}`
                  : gt`${plural(
                      { count: loaded.files.length },
                      {
                        one: part`${{ count: loaded.files.length }} changed file`,
                        other: part`${{ count: loaded.files.length }} changed files`,
                      },
                    )}`}
              </span>
              <span className="font-mono tabular-nums">
                <span className="text-diff-addition-foreground">
                  +
                  {formatCompactDiffCount(sum(loaded.files.map((file) => file.additions)), decimal)}
                </span>{" "}
                <span className="text-diff-deletion-foreground">
                  -
                  {formatCompactDiffCount(sum(loaded.files.map((file) => file.deletions)), decimal)}
                </span>
              </span>
            </div>
            <ul className="flex flex-col">
              {loaded.files.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    disabled={stale}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-1 py-1 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none"
                    onClick={() => openCommitInDiff(props.threadRef, sha)}
                  >
                    <FileIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    <MiddleTruncate value={file.path} className="flex-1" />
                    <span className="shrink-0 font-mono tabular-nums">
                      {file.additions === null || file.deletions === null ? (
                        <span className="text-muted-foreground">
                          <T>binary</T>
                        </span>
                      ) : (
                        <>
                          <span className="text-diff-addition-foreground">+{file.additions}</span>{" "}
                          <span className="text-diff-deletion-foreground">-{file.deletions}</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </DetailsShell>
  );
}

function sum(values: ReadonlyArray<number | null>): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}
