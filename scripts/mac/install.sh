#!/bin/bash
# The Mac side of the study sync: the auto-sync tick, the launch agent that keeps the folder
# watcher running (scripts/mac/watch.mjs), the night shift's, the Desk's Ask listener, Money's
# reader of ICICI's texts, emails and statements, the portal check, and the Finder's Quick Action. Run
# from the repo the Mac syncs from, after pulling:
#   npm run mac:install
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
STATE="$HOME/Library/Application Support/AcadKit"
AGENT="$HOME/Library/LaunchAgents/com.acadkit.studysync.plist"
mkdir -p "$STATE" "$HOME/Library/Logs/AcadKit" "$HOME/Library/LaunchAgents"

# A new file renamed into place: bash reads a running script as it goes.
cp "$REPO/scripts/mac/auto-sync.sh" "$STATE/auto-sync.sh.new"
chmod 755 "$STATE/auto-sync.sh.new"
mv "$STATE/auto-sync.sh.new" "$STATE/auto-sync.sh"

sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.studysync.plist" > "$AGENT"
plutil -lint "$AGENT" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.studysync" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$AGENT"
echo "Installed. The study folder syncs 10 s after it goes quiet, and the app's requests every 3 minutes."

# The night shift: from 23:00, awake on the charger for the 02:00 job (scripts/night-shift.mjs).
NIGHT="$HOME/Library/LaunchAgents/com.acadkit.nightshift.plist"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.nightshift.plist" > "$NIGHT"
plutil -lint "$NIGHT" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.nightshift" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$NIGHT"
echo "Night shift: from 23:00, on the charger with the lid open."

# The watchdog: every 10 minutes, restart the watcher if its heartbeat goes stale (scripts/mac/watchdog.mjs).
WATCHDOG="$HOME/Library/LaunchAgents/com.acadkit.watchdog.plist"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.watchdog.plist" > "$WATCHDOG"
plutil -lint "$WATCHDOG" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.watchdog" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$WATCHDOG"
echo "Watchdog: checks the sync every 10 minutes and restarts it if it goes silent."

# Ask Claude from the phone: answers the Desk's questions with Claude Code on this Mac (scripts/desk-ask.mjs).
ASK="$HOME/Library/LaunchAgents/com.acadkit.deskask.plist"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.deskask.plist" > "$ASK"
plutil -lint "$ASK" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.deskask" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$ASK"
echo "Desk: questions asked on the phone are answered here. Log: ~/Library/Logs/AcadKit/desk-ask.log"

# Money: ICICI's new texts, emails and statements every minute (scripts/mac/money.sh). Its first run starts
# after the newest message, which shows Messages is open to bash.
MONEY="$HOME/Library/LaunchAgents/com.acadkit.money.plist"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.money.plist" > "$MONEY"
plutil -lint "$MONEY" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.money" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$MONEY"
read_from() { /usr/bin/plutil -extract "$1" raw -o - "$HOME/.config/acadkit/money/cursor.json" >/dev/null 2>&1; }
for _ in 1 2 3 4 5 6 7 8 9 10; do
  read_from texts && break
  sleep 1
done
if read_from texts && read_from mail; then
  echo "Money: reading ICICI's texts, emails and statements every minute. Log: ~/Library/Logs/AcadKit/money.log"
elif read_from texts; then
  echo "Money: reading texts, but not Mail. Check Mail has the Gmail that gets ICICI's emails, then run this again. Log: ~/Library/Logs/AcadKit/money.log"
else
  echo "Money: can't read Messages yet. Add /bin/bash under System Settings → Privacy & Security → Full Disk Access, then run this again. Log: ~/Library/Logs/AcadKit/money.log"
fi

# Classroom: its new emails every 2 minutes, before I delete them (scripts/mac/classroom.sh). Its first run
# starts after the newest email, which shows Mail is open to bash.
CLASSROOM="$HOME/Library/LaunchAgents/com.acadkit.classroom.plist"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.classroom.plist" > "$CLASSROOM"
plutil -lint "$CLASSROOM" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.classroom" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$CLASSROOM"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  /usr/bin/plutil -extract mail raw -o - "$HOME/.config/acadkit/classroom/cursor.json" >/dev/null 2>&1 && break
  sleep 1
done
if /usr/bin/plutil -extract mail raw -o - "$HOME/.config/acadkit/classroom/cursor.json" >/dev/null 2>&1; then
  echo "Classroom: reading its emails every 2 minutes. Log: ~/Library/Logs/AcadKit/classroom.log"
else
  echo "Classroom: can't read Mail yet. Check Mail has the college Gmail and /bin/bash has Full Disk Access, then run this again. Log: ~/Library/Logs/AcadKit/classroom.log"
fi

# The portal check: my attendance against the portal's at 13:00 and 18:00 (scripts/portal-check.mjs), in its
# own Chrome profile. AcadKit Browser opens that profile for me to sign in when Google asks.
PORTAL="$HOME/Library/LaunchAgents/com.acadkit.portalcheck.plist"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$REPO/scripts/mac/com.acadkit.portalcheck.plist" > "$PORTAL"
plutil -lint "$PORTAL" >/dev/null
launchctl bootout "gui/$(id -u)/com.acadkit.portalcheck" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PORTAL"
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/AcadKit Browser.app"
osacompile -o "$HOME/Applications/AcadKit Browser.app" -e "do shell script \"/bin/bash '$REPO/scripts/mac/portal-signin.sh'\""
echo "Portal check: 13:00 and 18:00, once Settings turns it on. Sign in with AcadKit Browser. Log: ~/Library/Logs/AcadKit/portal-check.log"

# Continue from the Mac: "Send to AcadKit phone" in the Finder's Quick Actions (scripts/mac/send-to-phone.mjs).
SERVICE="$HOME/Library/Services/Send to AcadKit phone.workflow"
mkdir -p "$HOME/Library/Services"
rm -rf "$SERVICE"
cp -R "$REPO/scripts/mac/send-to-phone.workflow" "$SERVICE"
sed -i '' "s|__REPO__|$REPO|g" "$SERVICE/Contents/document.wflow"
plutil -lint "$SERVICE/Contents/document.wflow" >/dev/null
/System/Library/CoreServices/pbs -update 2>/dev/null || true
echo "Finder: right-click files → Quick Actions → Send to AcadKit phone."

echo "Log: ~/Library/Logs/AcadKit/study-sync.log"
