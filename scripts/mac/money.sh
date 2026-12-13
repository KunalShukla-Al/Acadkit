#!/bin/bash
# ICICI's new texts, emails and statements into Money, every minute (com.acadkit.money). Full Disk
# Access reaches bash and the Apple tools it starts, never node. So here sqlite3 reads Messages and
# Mail's index, cp copies each new email and each statement saved to Downloads, and
# scripts/money.mjs reads only what lands in the state folder (docs/money.md).
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
STATE="${MONEY_STATE:-$HOME/.config/acadkit/money}"
CHAT="${MONEY_CHAT_DB:-$HOME/Library/Messages/chat.db}"
DOWNLOADS="${MONEY_DOWNLOADS:-$HOME/Downloads}"
if [ -n "${MONEY_MAIL_DIR:-}" ]; then
  MAIL="$MONEY_MAIL_DIR"
else
  # Mail's newest store (V10 now), with Mail kept open in the background so it fetches.
  newest=0
  for d in "$HOME"/Library/Mail/V[0-9]*; do
    n="${d##*/V}"
    [[ "$n" =~ ^[0-9]+$ ]] && ((n > newest)) && newest=$n
  done
  MAIL="$HOME/Library/Mail/V$newest"
  /usr/bin/pgrep -xq Mail || /usr/bin/open -gja Mail
fi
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

# Mail: emails from ICICI's own domains past the cursor, and any whose file Mail hadn't written yet.
after="$(cursor mail)"
pending="$(cat "$STATE/mail-pending" 2>/dev/null | tr -cd '0-9,')"
if [[ "$after" =~ ^[0-9]+$ ]]; then
  first=0
  sql="select m.ROWID from messages m join addresses a on a.ROWID = m.sender
    where (m.ROWID > $after or m.ROWID in (${pending:-0}))
      and (lower(a.address) like '%@icicibank.com' or lower(a.address) like '%.icicibank.com'
        or lower(a.address) like '%@icici.bank.in' or lower(a.address) like '%.icici.bank.in')
    order by m.ROWID"
else
  first=1
  sql="select coalesce(max(ROWID), 0) from messages"
fi
/usr/bin/sqlite3 -readonly "$MAIL/MailData/Envelope Index" "$sql" >"$STATE/mail-ids" 2>"$STATE/mail.err"
mail=$?
if [ "$mail" = 0 ] && [ "$first" = 0 ] && [ -s "$STATE/mail-ids" ]; then
  names=()
  while read -r id; do names+=(-o -name "$id.emlx" -o -name "$id.partial.emlx"); done <"$STATE/mail-ids"
  /usr/bin/find "$MAIL" -type f \( "${names[@]:1}" \) -print 2>/dev/null | while IFS= read -r file; do
    /bin/cp "$file" "$STATE/mail-in/"
  done
fi

# Statements: iMobile PDFs saved to Downloads since the last run, copied; each stays where it is.
# The first run only marks the time, and money.mjs adds no row from before Money started reading.
/usr/bin/touch "$STATE/statements-seen.new"
if [ -f "$STATE/statements-seen" ]; then
  /usr/bin/find "$DOWNLOADS" -maxdepth 1 -type f -name 'OpTransactionHistory*.pdf' -newer "$STATE/statements-seen" \
    -exec /bin/cp {} "$STATE/statements-in/" \; 2>/dev/null
fi
/bin/mv "$STATE/statements-seen.new" "$STATE/statements-seen"

cd "$REPO" || exit 1
MONEY_STATE="$STATE" MONEY_TEXTS_STATUS="$texts" MONEY_MAIL_STATUS="$mail" MONEY_MAIL_FIRST="$first" \
  node --env-file-if-exists=.env.local scripts/money.mjs
