#!/bin/bash
# Rehearses npm run mac:install without installing: renders every launch agent and the Quick
# Action into a scratch folder, lints them, checks what they run exists, and says which of the
# installed agents a real install would change. Writes nothing under ~/Library, loads nothing.
#   npm run mac:check
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
fail=0
bad() { echo "✗ $1"; fail=1; }

render() { sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO|g" "$1" > "$2"; }

for template in "$REPO"/scripts/mac/com.acadkit.*.plist; do
  name="$(basename "$template")"
  plist="$OUT/$name"
  render "$template" "$plist"
  plutil -lint "$plist" >/dev/null || { bad "$name doesn't parse"; continue; }
  ! grep -q "__HOME__\|__REPO__" "$plist" || bad "$name keeps a placeholder"

  # What it runs: each scripts/… file it names, and the node its PATH finds first.
  for script in $(grep -oE "scripts/[A-Za-z0-9/_.-]+\.(mjs|sh)" "$plist" | sort -u); do
    [ -f "$REPO/$script" ] || bad "$name runs $script, which doesn't exist"
  done
  path="$(plutil -extract EnvironmentVariables.PATH raw "$plist" 2>/dev/null || echo "$PATH")"
  node="$(PATH="$path" command -v node || true)"
  if [ -z "$node" ]; then
    bad "$name finds no node on its PATH"
  elif [ "$("$node" -p 'process.versions.node.split(".")[0]')" != "$(cat "$REPO/.nvmrc")" ]; then
    bad "$name runs node $("$node" -v), not the .nvmrc major $(cat "$REPO/.nvmrc")"
  fi

  # Against what's installed, which may come from another checkout of the repo.
  installed="$HOME/Library/LaunchAgents/$name"
  from="$(grep -oE "$HOME/[A-Za-z0-9._-]+" "$installed" 2>/dev/null | sed 's/\.$//' | grep -v "/Library$" | sort | uniq -c | sort -rn | awk 'NR==1{print $2}' || true)"
  if [ ! -f "$installed" ]; then echo "  $name: not installed yet"
  elif cmp -s "$plist" "$installed"; then echo "  $name: installed, unchanged"
  elif [ -n "$from" ] && sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$from|g" "$template" | cmp -s - "$installed"; then
    echo "  $name: installed from $from, otherwise unchanged"
  else echo "  $name: installed, a real install would change it"; fi
done

[ -f "$REPO/scripts/mac/auto-sync.sh" ] || bad "auto-sync.sh is missing"
[ -x "$REPO/scripts/mac/money.sh" ] || bad "money.sh is missing or not executable"
[ -x "$REPO/scripts/mac/classroom.sh" ] || bad "classroom.sh is missing or not executable"
[ -f "$REPO/scripts/mac/mail-store.sh" ] || bad "mail-store.sh is missing"
[ -x "$REPO/scripts/mac/portal-signin.sh" ] || bad "portal-signin.sh is missing or not executable"
flow="$OUT/document.wflow"
render "$REPO/scripts/mac/send-to-phone.workflow/Contents/document.wflow" "$flow"
plutil -lint "$flow" >/dev/null || bad "the Quick Action doesn't parse"
[ -f "$REPO/scripts/mac/send-to-phone.mjs" ] || bad "send-to-phone.mjs is missing"

# Money's local model is optional: without it, an unread message only says when it came.
model="${MONEY_MODEL:-$HOME/.config/acadkit/models/qwen2.5-1.5b-instruct-q4_k_m.gguf}"
if [ -f "$model" ] && [ -x "${MONEY_LLAMA:-/opt/homebrew/bin/llama-completion}" ]; then echo "  Money's local model: ready"
else echo "  Money's local model: not set up (docs/money.md)"; fi

if [ "$fail" = 0 ]; then echo "✓ The install would load cleanly. Nothing was installed."; fi
exit "$fail"
