# Portal check

My Mac reads the student portal's attendance and academic calendar at 13:00 and 18:00, and its
marks and exam timetable once a day, and in January, June and July my results, and checks them
against what I keep in AcadKit. When a teacher marks me wrong,
Attendance and my phone say which subject and which class. When a mark goes up on the portal,
Marks and my phone say so. When the college moves a holiday or a day order, Calendar and my phone
say which days. When the exam timetable is out, each end-sem becomes a deadline with its hall and
seat, and an archived semester takes its official grades. Nothing I entered by hand is ever
changed, except a declared holiday the college calendar now carries and a predicted grade.

## Setup

1. `npm run mac:install`. This adds `com.acadkit.portalcheck` and **AcadKit Browser** in
   `~/Applications`.
2. Open AcadKit Browser and sign in to the portal with my `@srmist.edu.in` Google account. The
   browser keeps its own Chrome profile (`~/Library/Application Support/AcadKitBrowser`), so the
   check never touches my everyday Chrome.
3. Settings → Portal → Portal check → **Shadow**.

## Modes

| Mode | Attendance | Marks | Calendar | End-sems | Results | Cards and pushes |
|---|---|---|---|---|---|---|
| Off | The portal's last snapshot, plus my marking since | As I entered them | The built-in rotation and my declared days | As I entered them | As I archived them | None |
| Shadow | As off | As off | As off | As off | As off | What differs, new marks, calendar changes, the exam timetable, results, sign-in alerts |
| On | My marking alone; the portal's % beside each subject that differs | A mark new on the portal is added | The college's day orders and holidays | Each becomes a deadline | An archived semester takes the official grades | As shadow; each attendance reading becomes the portal snapshot |

I run a shadow week before turning it on, to see that its alerts are right. Off is also the
pause switch.

## How it tells a wrong attendance mark from a late one

Teachers enter attendance late but in order. So if the portal has counted N hours of a subject,
those are my first N classes of it. The check compares only those N, and a class the portal
hasn't entered yet never looks wrong. One class counts as `minutes / 50` hours, so a lab is two.

When the portal has more absences in that stretch than I marked absent or OD, the extra
absence appeared between two readings. The card names the classes I marked present that the
portal entered in that gap, often a single class. Once the portal and my marks agree again, the
alert goes away on its own.

It also says when the portal still counts an OD hour as absent, and when the portal has fewer
absences than I marked.

## Marks

The Mac reads Internal Mark Details once a day, in the 18:00 check or the first run after it.
Each subject's View Details lists its components with the day each was entered:
FT, FJ, FP, FML and FMT are formative tests, LLT and LLJ are labs, PBL is a project.

- **Matching.** A portal component lines up with my mark of the same test in any dialect: FJ-II,
  FT-2 and CT2 are one test. A score I typed out of the paper's total (38/50) matches the portal's
  scaled one (11.4/15).
- **New on the portal.** Since the last read, one push per subject: "DAA: 2 new marks on the
  portal". The first read only sets the baseline. With the check on, the mark is added to my
  marks as a portal mark.
- **Differs.** When I typed a different score, Marks and a push say both. My mark stays.
- **Changed.** When the portal corrects a mark it gave me, the check on follows it.
- **Sanity.** Each subject's components add up to its total to the hundredth. A read that
  doesn't is held back whole.

## Calendar

The portal's Academic Calendar lists every date of the semester: working day or holiday, its day
order, and a remark. It has two templates. FET is the Faculty of Engineering and Technology's,
mine. SAID is the School of Architecture and Interior Design's, which differs on a few days and
runs later. The check reads FET on every run.

- **The semester's days.** The first day with a day order starts it. The remark "Last Working Day"
  that names B.Tech in my year ends it. Semester 4 is my second year. When no remark names mine,
  AcadKit keeps its own end.
- **Day orders and holidays.** With the check on, the college's day orders replace the weekday
  rotation, and its weekday holidays replace the built-in list. Reminders follow the same days.
- **My declared days.** A holiday I declared stays until the college calendar lists it. Then the
  calendar carries it and AcadKit drops mine. A holiday the portal hasn't caught up on keeps
  shifting or cancelling the day orders, as I chose.
- **What it says.** A new semester's calendar gets one push. After that, a push names the days
  ahead that read differently, such as "Fri, 15 Jan: Day 1 → Pongal". The Calendar card shows the
  same, plus how many earlier days differ.
- **Last semester's.** While every class day on the portal's calendar is behind me, it's last
  semester's, and the check leaves AcadKit alone.
- **Sanity.** Every date appears once and in order, and every day order is 1 to 5. A read that
  doesn't hold together is kept out whole.

## Exam timetable

The Mac reads the Exam Time Table once a day, with the marks. Each row is an exam: course code,
"12-MAY-2027 FN (09:30-12:30)", hall and seat. A course without an end-sem lists "- -" and is
left out. Exams for courses AcadKit doesn't have are another semester's.

- **New.** One push when exams first appear: "The exam timetable is out: 4 exams". With the
  check on, each becomes an End Sem deadline at its start time, marked as from the portal.
- **Moved.** When the portal moves an exam it gave me, the deadline follows it.
- **Differs.** When I typed an end-sem on another day, a push says both. Mine stays.
- **Hall and seat.** They're added once the college assigns them, with a push. The deadline's
  sheet shows them on exam day.

## Results

Results come out in January and in June or July, so the Mac reads them daily in those months
only. `--results` reads them in any month.

- **Grade / Mark & Credit.** Every semester's courses, each attempt on its own row, the
  university's SGPA under each and the CGPA at the end. A retake's latest grade counts.
- **Examination Results.** The provisional page. Its "Exam Month & Year" stays blank until
  results are out; then one push per session says so. It also shows my name and register
  number, which are never kept.
- **Against my archive.** A semester's grades and SGPA are checked against its archive, matched
  by label ("Semester 3"). A predicted semester differs once the official grades land: a push
  names each grade and the SGPA. With the check on, the archive takes them, marked official.
  An absent or withheld grade leaves its row alone.
- **No archive.** A semester new since the last read gets "Semester 4 results are out" with its
  grades. The first read only notes which semesters exist.

History's Results card shows the latest read with the portal's CGPA and credits.

## When it can't read

| What happened | What I see | What it does next |
|---|---|---|
| Google wants a sign-in | A push and the card: open AcadKit Browser | Two more tries, then the next check time |
| The portal's firewall turned it away | A push and the card | Waits a day |
| The numbers don't add up (absent > held, totals off, hours going down) | A push and the card | Keeps the reading out |
| The marks don't add up to their totals | A push and the Marks card | Keeps them out until tomorrow |
| The marks page fails | The Marks card | Tries again at the next check time |
| The calendar skips a day or misreads an order | A push and the Calendar card | Keeps it out until the next check |
| The calendar page fails | The Calendar card | Tries again at the next check time |
| An exam's date doesn't read | A push and the Deadlines card | Keeps the timetable out until tomorrow |
| The exam timetable page fails | The Deadlines card | Tries again tomorrow |
| A grade or SGPA doesn't read | A push and the History card | Keeps the results out until tomorrow |
| A results page fails | The History card | Tries again tomorrow |
| The Mac was asleep at 13:00 or 18:00 | Nothing | Runs when it wakes |
| No report for over a day | The 20:00 push and the card | Nothing |

## Guards

- At most three tries per check time, 25 minutes apart, one run at a time, three minutes each.
- It skips a run while I have AcadKit Browser open.
- It only loads the portal's sign-in, dashboard, report and View Details pages, and Google's
  sign-in. Anything else is blocked and logged. The one control it changes is the calendar's
  template list, to pick FET.
- On Google's side it only clicks my `@srmist.edu.in` account in the account chooser. It never
  types a password.
- It runs in a visible Chrome window placed off screen. Headless Chrome is refused by the
  portal's firewall, and I don't disguise it.
- Log: `~/Library/Logs/AcadKit/portal-check.log`. Screenshots of failed runs stay in
  `~/Library/Application Support/AcadKit/portal-shots` for 7 days.

## By hand

```bash
npm run portal:check -- --dry-run --mode shadow   # read and print, save nothing
npm run portal:check -- --force                   # a real run now, marks included
npm run portal:signin                             # open AcadKit Browser
```
