# AcadKit on a Mac

The same app as on the phone, laid out for a wide window and a keyboard. Everything here is off on
a phone-sized screen, which keeps its one column and full-screen viewer.

## Study beside the preview

On a window at least 1,024 px wide, a file in Study opens beside the list instead of over it. The
list keeps its folder, scroll and search, so comparing files is one click each, not open and back.

| Input | Does |
|---|---|
| Click a file | Opens it beside the list (`?open=` in the URL) |
| ⌘-click a file | Opens it in a new tab, as a link |
| ↓ / ↑ on a file | Moves to the next file and opens it |
| ← / → on the divider | Narrows or widens the list by 5%, between 25% and 60% |
| Home / End on the divider | The narrowest or widest list |
| ✕ in the preview | Closes it |
| ⤢ in the preview | Opens the file full screen, in the viewer |

- The width is kept in this browser (`acadkit.study-split`).
- Only the preview side loads on demand (`study-split.tsx`). The list stays in one place, so opening a
  file never remounts it or drops its focus.
- It stays only if it makes finding files faster on the real Mac: the trial is in
  docs/device-checks.md. If it doesn't, it comes out.
