#!/bin/bash
# Google Classroom's new emails into AcadKit, every 2 minutes (com.acadkit.classroom), so they're
# read before I delete them. sqlite3 finds them in Mail's index, in any mailbox, cp copies each,
# and scripts/classroom.mjs reads only what lands in the state folder (docs/classroom.md).
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
. "$REPO/scripts/mac/mail-store.sh"
STATE="${CLASSROOM_STATE:-$HOME/.config/acadkit/classroom}"
mail_store "${CLASSROOM_MAIL_DIR:-}"
umask 077
mkdir -p "$STATE"
rm -rf "$STATE/mail-in" "$STATE/mail-ids"
mail_read "$STATE" "lower(a.address) like '%@classroom.google.com'"

cd "$REPO" || exit 1
CLASSROOM_STATE="$STATE" CLASSROOM_MAIL_STATUS="$MAIL_STATUS" CLASSROOM_MAIL_FIRST="$MAIL_FIRST" \
  node --env-file-if-exists=.env.local scripts/classroom.mjs
