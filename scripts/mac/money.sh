#!/bin/bash
# ICICI's new texts, emails and statements into Money, every minute (com.acadkit.money). Full Disk
# Access reaches bash and the Apple tools it starts, never node. So here sqlite3 reads Messages and
# Mail's index, cp copies each new email and each statement saved to Downloads, and
# scripts/money.mjs reads only what lands in the state folder (docs/money.md).
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
. "$REPO/scripts/mac/mail-store.sh"
STATE="${MONEY_STATE:-$HOME/.config/acadkit/money}"
CHAT="${MONEY_CHAT_DB:-$HOME/Library/Messages/chat.db}"
DOWNLOADS="${MONEY_DOWNLOADS:-$HOME/Downloads}"
mail_store "${MONEY_MAIL_DIR:-}"
umask 077
mkdir -p "$STATE/mail-in" "$STATE/statements-in"
rm -f "$STATE"/mail-in/* "$STATE"/statements-in/* "$STATE/texts.json" "$STATE/mail-ids"
cursor() { /usr/bin/plutil -extract "$1" raw -o - "$STATE/cursor.json" 2>/dev/null; }

# Messages: ICICI's texts past the cursor. The first run starts after the newest message, so no
# past texts are read.
after="$(cursor texts)"
if [[ "$after" =~ ^[0-9]+$ ]]; then
  sql="select m.ROWID as id, m.date, m.text, hex(m.attributedBody) as body
    from message m join handle h on h.ROWID = m.handle_id
    where m.ROWID > $after and m.is_from_me = 0 and upper(h.id) like '%ICICI%'
    order by m.ROWID"
else
  sql="select coalesce(max(ROWID), 0) as start from message"
fi
/usr/bin/sqlite3 -readonly -json "$CHAT" "$sql" >"$STATE/texts.json" 2>"$STATE/texts.err"
texts=$?

# Mail: emails from ICICI's own domains.
mail_read "$STATE" "lower(a.address) like '%@icicibank.com' or lower(a.address) like '%.icicibank.com'
  or lower(a.address) like '%@icici.bank.in' or lower(a.address) like '%.icici.bank.in'"

# Statements: iMobile PDFs saved to Downloads since the last run, copied; each stays where it is.
# The first run only marks the time, and money.mjs adds no row from before Money started reading.
/usr/bin/touch "$STATE/statements-seen.new"
if [ -f "$STATE/statements-seen" ]; then
  /usr/bin/find "$DOWNLOADS" -maxdepth 1 -type f -name 'OpTransactionHistory*.pdf' -newer "$STATE/statements-seen" \
    -exec /bin/cp {} "$STATE/statements-in/" \; 2>/dev/null
fi
/bin/mv "$STATE/statements-seen.new" "$STATE/statements-seen"

cd "$REPO" || exit 1
MONEY_STATE="$STATE" MONEY_TEXTS_STATUS="$texts" MONEY_MAIL_STATUS="$MAIL_STATUS" MONEY_MAIL_FIRST="$MAIL_FIRST" \
  node --env-file-if-exists=.env.local scripts/money.mjs
