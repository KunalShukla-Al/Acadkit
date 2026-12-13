#!/bin/bash
# ICICI's new texts into Money, every minute (com.acadkit.money). Full Disk Access reaches bash and
# the Apple tools it starts, never node, so sqlite3 reads Messages here and scripts/money-texts.mjs
# gets only what it printed (docs/money.md).
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DB="${MONEY_CHAT_DB:-$HOME/Library/Messages/chat.db}"
STATE="${MONEY_STATE:-$HOME/.config/acadkit/money}"
umask 077
mkdir -p "$STATE"

after="$(/usr/bin/plutil -extract texts raw -o - "$STATE/cursor.json" 2>/dev/null)"
if [[ "$after" =~ ^[0-9]+$ ]]; then
  sql="select m.ROWID as id, m.date, m.text, hex(m.attributedBody) as body
    from message m join handle h on h.ROWID = m.handle_id
    where m.ROWID > $after and m.is_from_me = 0 and upper(h.id) like '%ICICI%'
    order by m.ROWID"
else
  # The first run starts after the newest message: no past texts are read.
  sql="select coalesce(max(ROWID), 0) as start from message"
fi

rows="$(/usr/bin/sqlite3 -readonly -json "$DB" "$sql" 2>"$STATE/sqlite.err")"
status=$?
cd "$REPO" || exit 1
printf '%s' "$rows" | MONEY_SQLITE_STATUS="$status" MONEY_STATE="$STATE" \
  node --env-file-if-exists=.env.local scripts/money-texts.mjs
