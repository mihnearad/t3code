import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import { T, useGT, useMessages, Var } from "gt-react";
import { useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";

import type { UploadProgressStore } from "./uploadProgressStore";

/** Upload progress shown above the file tree while dropped files are sent to the server. */
export function WorkspaceUploadStatus(props: { store: UploadProgressStore; onCancel: () => void }) {
  const gt = useGT();
  const m = useMessages();
  const progress = useSyncExternalStore(props.store.subscribe, props.store.get);
  if (!progress) return null;
  const fraction = progress.bytesTotal > 0 ? progress.bytesDone / progress.bytesTotal : 0;
  const current = Math.min(progress.filesDone + 1, progress.fileCount);
  return (
    <div role="status" className="shrink-0 border-b border-border/60 px-2 py-1.5 text-xs">
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 font-medium">
          <T>
            Uploading <Var>{current}</Var> of <Var>{progress.fileCount}</Var>
          </T>
        </span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {progress.currentPath ?? ""}
        </span>
        <Button type="button" variant="ghost" size="xs" onClick={props.onCancel}>
          <T>Cancel</T>
        </Button>
      </div>
      <div
        className="mt-1 h-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
        aria-label={gt`Upload progress`}
      >
        <div className="h-full bg-primary" style={{ width: `${fraction * 100}%` }} />
      </div>
      <div className="pt-0.5 text-muted-foreground">
        <T>
          <Var>{formatAttachmentSize(progress.bytesDone, m, undefined)}</Var> of{" "}
          <Var>{formatAttachmentSize(progress.bytesTotal, m, undefined)}</Var>
        </T>
      </div>
    </div>
  );
}
