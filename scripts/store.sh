#!/usr/bin/env bash
# Submits a released zip to the Chrome Web Store, or shows how the store sees the extension when VERSION is empty.
# For .github/workflows/chrome-web-store.yml, which sets:
#   TOKEN     a Google access token for the store (scope chromewebstore)
#   ITEM      publishers/<publisher>/items/<extension>
#   VERSION   the released version to submit, or nothing
#   GH_TOKEN  to download the release from GitHub
set -euo pipefail

API=https://chromewebstore.googleapis.com
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
ANSWER="$WORK/answer.json"

say() { echo "$1" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"; }
fail() {
  echo "::error title=Chrome Web Store::$1"
  exit 1
}

# Calls the store and leaves its answer in $ANSWER. When it fails, only the answer's error is shown and never the request,
# which has the token in it. The old answer goes first, so that it cannot be taken for the new one.
store() {
  local method=$1 url=$2
  shift 2
  rm -f "$ANSWER"
  curl -sS --fail-with-body --max-time 300 -o "$ANSWER" -X "$method" -H "Authorization: Bearer $TOKEN" "$@" "$url" ||
    fail "$method $url failed: $(jq -ce '.error | select(.) | {code, status, message}' "$ANSWER" 2>/dev/null || echo 'no answer')"
}
answer() { jq -r "$1" "$ANSWER"; }
versions() { answer "[.$1.distributionChannels[]?.crxVersion] | join(\" \")"; }
state() { answer ".$1.state // \"\""; }

[ -n "$TOKEN" ] || fail 'There is no access token.'
echo "::add-mask::$TOKEN"

store GET "$API/v2/$ITEM:fetchStatus"
PUBLISHED=$(versions publishedItemRevisionStatus)
SUBMITTED=$(versions submittedItemRevisionStatus)
STATE=$(state submittedItemRevisionStatus)

if [ -z "${VERSION:-}" ]; then
  say "Published: ${PUBLISHED:-nothing}"
  say "Submitted: ${SUBMITTED:-nothing}${STATE:+ ($STATE)}"
  exit 0
fi

# A second run finds what the first one did.
if [[ " $PUBLISHED " == *" $VERSION "* ]]; then
  say "$VERSION is already published."
  exit 0
fi
if [[ " $SUBMITTED " == *" $VERSION "* ]]; then
  case "$STATE" in
    PENDING_REVIEW | STAGED | PUBLISHED | PUBLISHED_TO_TESTERS)
      say "$VERSION is already submitted ($STATE)."
      exit 0
      ;;
    REJECTED) fail "$VERSION was rejected, so running this again won't help. The dashboard says why. Fix it in a new version." ;;
  esac
fi
# The store holds one submission at a time. Whether to replace one that is being reviewed is for a person to decide.
[ "$STATE" != PENDING_REVIEW ] ||
  fail "$SUBMITTED is still in review. Cancel it in the dashboard, or wait, and run this again."

# What people can download, so that the store gets exactly what was released.
ZIP="mind-the-meeting-$VERSION.zip"
gh release download "v$VERSION" --repo "$GITHUB_REPOSITORY" --pattern "$ZIP" --dir "$WORK"
INSIDE=$(unzip -p "$WORK/$ZIP" manifest.json | jq -r .version)
[ "$INSIDE" = "$VERSION" ] || fail "The manifest in $ZIP says $INSIDE."

store POST "$API/upload/v2/$ITEM:upload" -T "$WORK/$ZIP"
UPLOAD=$(answer '.uploadState // ""')
# Both names occur in Google's documentation.
for ((i = 0; i < 30; i++)); do
  case "$UPLOAD" in IN_PROGRESS | UPLOAD_IN_PROGRESS) ;; *) break ;; esac
  sleep "${PAUSE:-10}"
  store GET "$API/v2/$ITEM:fetchStatus"
  UPLOAD=$(answer '.lastAsyncUploadState // ""')
done
[ "$UPLOAD" = SUCCEEDED ] || fail "The upload ended as '$UPLOAD'."

store POST "$API/v2/$ITEM:publish" -H 'Content-Type: application/json' -d '{"publishType":"DEFAULT_PUBLISH"}'
say "$VERSION is submitted for review ($(answer '.state // "no state"'))."
answer '.warningInfo.warnings[]? | "::warning title=Chrome Web Store::\(.reason): \(.description)"'
