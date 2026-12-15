#!/bin/bash
# AcadKit Browser: the Chrome profile the portal check (scripts/portal-check.mjs) signs in
# with, opened at the portal for me to sign in by hand. The check waits while it's open.
set -euo pipefail
PROFILE="$HOME/Library/Application Support/AcadKitBrowser"
mkdir -p "$PROFILE"
chmod 700 "$PROFILE"
open -na "Google Chrome" --args --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check \
  "https://sp.srmist.edu.in/srmiststudentportal/students/loginManager/youLogin.jsp"
