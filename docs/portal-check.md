# Portal check

My Mac reads the student portal's attendance at 13:00 and 18:00 and checks it against my own
marks. When a teacher marks me wrong, Attendance and my phone say which subject and which class.
It never changes my marks.

## Setup

1. `npm run mac:install`. This adds `com.acadkit.portalcheck` and **AcadKit Browser** in
   `~/Applications`.
2. Open AcadKit Browser and sign in to the portal with my `@srmist.edu.in` Google account. The
   browser keeps its own Chrome profile (`~/Library/Application Support/AcadKitBrowser`), so the
   check never touches my everyday Chrome.
3. Settings → Portal → Portal check → **Shadow**.

## Modes

| Mode | Attendance numbers | Card and pushes |
|---|---|---|
| Off | The portal's last snapshot, plus my marks since | None |
| Shadow | As off | What differs, and sign-in alerts |
| On | My marks alone; the portal's % beside each subject that differs | As shadow; the Mac also saves each reading as the portal snapshot |

I run a shadow week before turning it on, to see that its alerts are right. Off is also the
pause switch.

## How it tells a wrong mark from a late one

Teachers enter attendance late but in order. So if the portal has counted N hours of a subject,
those are my first N classes of it. The check compares only those N, and a class the portal
hasn't entered yet never looks wrong. One class counts as `minutes / 50` hours, so a lab is two.

When the portal has more absences in that stretch than I marked absent or OD, the extra
absence appeared between two readings. The card names the classes I marked present that the
portal entered in that gap, often a single class. Once the portal and my marks agree again, the
alert goes away on its own.

It also says when the portal still counts an OD hour as absent, and when the portal has fewer
absences than I marked.

## When it can't read

| What happened | What I see | What it does next |
|---|---|---|
| Google wants a sign-in | A push and the card: open AcadKit Browser | Two more tries, then the next check time |
| The portal's firewall turned it away | A push and the card | Waits a day |
| The numbers don't add up (absent > held, totals off, hours going down) | A push and the card | Keeps the reading out |
| The Mac was asleep at 13:00 or 18:00 | Nothing | Runs when it wakes |
| No report for over a day | The 20:00 push and the card | Nothing |

## Guards

- At most three tries per check time, 25 minutes apart, one run at a time, three minutes each.
- It skips a run while I have AcadKit Browser open.
- It only loads the portal's sign-in, dashboard and report pages, and Google's sign-in. Anything
  else is blocked and logged.
- On Google's side it only clicks my `@srmist.edu.in` account in the account chooser. It never
  types a password.
- It runs in a visible Chrome window placed off screen. Headless Chrome is refused by the
  portal's firewall, and I don't disguise it.
- Log: `~/Library/Logs/AcadKit/portal-check.log`. Screenshots of failed runs stay in
  `~/Library/Application Support/AcadKit/portal-shots` for 7 days.

## By hand

```bash
npm run portal:check -- --dry-run --mode shadow   # read and print, save nothing
npm run portal:check -- --force                   # a real run outside the check times
npm run portal:signin                             # open AcadKit Browser
```
