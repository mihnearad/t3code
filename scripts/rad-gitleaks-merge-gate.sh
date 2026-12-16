#!/usr/bin/env bash
# Decide whether a staged upstream merge on `rad` may skip the gitleaks pre-commit hook.
# Usage: scripts/rad-gitleaks-merge-gate.sh <nightly-tag>
# Exit 0: every finding is text that is also in the public upstream tag at the same path
#         (upstream fixtures), so `SKIP_GITLEAKS=1 git commit` is safe.
# Exit 1: a finding is not in upstream. It came from rad or from a conflict resolution. Stop.
# Secret values stay in a private temp file and are never printed.
set -euo pipefail
TAG="${1:?usage: $0 <nightly-tag>}"
cd "$(git rev-parse --show-toplevel)"
git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || { echo "Tag $TAG not found."; exit 1; }
git rev-parse -q --verify MERGE_HEAD >/dev/null || { echo "No merge in progress."; exit 1; }

TMP="$(mktemp -d)"
chmod 700 "$TMP"
trap 'rm -rf "$TMP"' EXIT
REPORT="$TMP/report.json"

set +e
gitleaks git --staged --no-banner --log-level error --exit-code 3 \
  --report-format json --report-path "$REPORT" >/dev/null 2>&1
STATUS=$?
set -e
[ "$STATUS" -eq 0 ] && { echo "gitleaks: no findings. Commit normally."; exit 0; }
[ "$STATUS" -eq 3 ] || { echo "gitleaks failed (exit $STATUS)."; exit 1; }

python3 -I - "$REPORT" "$TAG" <<'EOF'
import json, subprocess, sys
report, tag = sys.argv[1], sys.argv[2]
findings = json.load(open(report))
cache, bad = {}, []
for f in findings:
    path = f["File"]
    if path not in cache:
        r = subprocess.run(["git", "show", f"{tag}:{path}"], capture_output=True)
        cache[path] = r.stdout if r.returncode == 0 else None
    upstream = cache[path]
    ok = upstream is not None and f["Secret"].encode() in upstream
    print(f'{"upstream" if ok else "NOT IN UPSTREAM"}  {path}:{f["StartLine"]}  {f["RuleID"]}')
    if not ok:
        bad.append(path)
print(f"{len(findings)} findings, {len(bad)} not in {tag}.")
sys.exit(1 if bad else 0)
EOF
