# Coding gym

Programs to write and check in the browser, for the Sem 4 courses that ask for them. It is the
Desk's fourth screen, Code, and is made for a laptop's keyboard. It also works on the phone.

## What is in it

| Course | Language | Problems | From |
| --- | --- | --- | --- |
| DAA | C | 45 | The 15 lab programs, and the algorithms past papers ask for |
| DBMS | SQL and PL/SQL | 51 | Queries, joins, subqueries, constraints, views, triggers, procedures and cursors |
| AI | Python | 27 | Searches, game trees, constraint problems, probability and planning |
| Computer Architecture | Zero-, one-, two- and three-address, and load/store programs | 20 | The expressions past papers ask to evaluate |

P&S and Social Engineering ask for no programs.

A problem says how many past papers have a written question on its topic. The list filters by
lab, by past papers (most asked first) and by what isn't solved yet.

Hints come one at a time. The worked answer can be opened at any point.

## How a problem is checked

- Nothing leaves the browser. Each language runs in a worker, so a program that never ends can be
  stopped and the page stays usable.
- **C, Python**: the program and the worked answer both run on each test's input, and the output is
  compared. Spacing and prompts such as "Enter n:" don't count.
- **SQL**: the script runs on fresh tables, then on other rows, so an answer that fits only the
  rows shown fails. Row order counts only where the question asks for it.
- **Constraints, triggers and procedures**: statements that must work, and ones that must be
  refused, run after the script.
- **Machine programs**: they run on two sets of values, and `X` must match the expression.

## Engines

| Language | Engine | First download |
| --- | --- | --- |
| C | `src/gym/c`, an interpreter for the C the labs use | With the page |
| Machine programs | `src/gym/asm` | With the page |
| SQL | PGlite (PostgreSQL in WebAssembly), with `src/gym/sql/plsql.ts` turning Oracle's and MySQL's PL/SQL into PostgreSQL's | Up to 10 MB |
| Python | Pyodide (CPython in WebAssembly), standard library only | About 6 MB |

- The C interpreter names the line of what a compiler may let pass: an index past the end of an
  array, a variable read before it is set, a freed pointer.
- PostgreSQL's own differences stay: `VARCHAR2` and `NUMBER` are read as its types, and a view or a
  block Oracle accepts can still be refused.
- Pyodide's files are copied from `node_modules` to `public/pyodide/<version>/` when Vite starts.

## Offline

The gym isn't part of the app's install. The service worker keeps its files at first use, in the
`gym` cache, and a course then works offline. Opened offline before that, it says it needs the
internet (`src/components/desk/code-gate.tsx`).

Its chunks are named `gym-*` in `vite.config.ts`, which keeps them out of the precache and gives
them their own number in `bundle-budget.json`.

## What is saved

The code, and which problems are solved, stay in that browser's storage (`acadkit:gym` and
`acadkit:gym-code:<id>`). They don't sync between devices.

## Adding a problem

1. Add it to the course's file in `src/gym/problems/`, with its starter, hints, worked answer and tests.
2. For C and Python, add what the first test prints to `examples.ts`.
3. Run `npx vitest run src/gym`. Every worked answer must pass its own tests, and no starter may.
