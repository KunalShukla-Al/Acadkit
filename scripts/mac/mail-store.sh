# Mail's store, for the jobs that read it (money.sh, classroom.sh). Sourced, not run. bash and the
# Apple tools it starts have Full Disk Access; node doesn't, so these copy what node reads.

# MAIL: $1 when given, else Mail's newest store (V10 now), with Mail kept open in the background
# so it fetches.
mail_store() {
  if [ -n "${1:-}" ]; then
    MAIL="$1"
    return
  fi
  local newest=0 d n
  for d in "$HOME"/Library/Mail/V[0-9]*; do
    n="${d##*/V}"
    [[ "$n" =~ ^[0-9]+$ ]] && ((n > newest)) && newest=$n
  done
  MAIL="$HOME/Library/Mail/V$newest"
  /usr/bin/pgrep -xq Mail || /usr/bin/open -gja Mail
}

# Emails from the senders $2 matches (an SQL condition on a.address) past the cursor in
# $1/cursor.json, and any whose file Mail hadn't written yet ($1/mail-pending), in any mailbox:
# their ids into $1/mail-ids and their files into $1/mail-in. The first run lists only the newest
# id, to start after it. Sets MAIL_STATUS (sqlite3's exit) and MAIL_FIRST.
mail_read() {
  local state="$1" senders="$2" after pending sql names=() id
  after="$(/usr/bin/plutil -extract mail raw -o - "$state/cursor.json" 2>/dev/null)"
  pending="$(cat "$state/mail-pending" 2>/dev/null | tr -cd '0-9,')"
  if [[ "$after" =~ ^[0-9]+$ ]]; then
    MAIL_FIRST=0
    sql="select m.ROWID from messages m join addresses a on a.ROWID = m.sender
      where (m.ROWID > $after or m.ROWID in (${pending:-0})) and ($senders)
      order by m.ROWID"
  else
    MAIL_FIRST=1
    sql="select coalesce(max(ROWID), 0) from messages"
  fi
  mkdir -p "$state/mail-in"
  /usr/bin/sqlite3 -readonly "$MAIL/MailData/Envelope Index" "$sql" >"$state/mail-ids" 2>"$state/mail.err"
  MAIL_STATUS=$?
  if [ "$MAIL_STATUS" = 0 ] && [ "$MAIL_FIRST" = 0 ] && [ -s "$state/mail-ids" ]; then
    while read -r id; do names+=(-o -name "$id.emlx" -o -name "$id.partial.emlx"); done <"$state/mail-ids"
    /usr/bin/find "$MAIL" -type f \( "${names[@]:1}" \) -exec /bin/cp {} "$state/mail-in/" \; 2>/dev/null
  fi
  return 0
}
