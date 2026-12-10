<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# RTL caption rendering

## Sub-features

Per-line bidi direction handles mixed Hebrew, English, numbers and punctuation. Wrapped lines inherit their paragraph's direction. The renderer preserves the relationship between word timing and highlighting, and typewriter animation reveals whole graphemes, including Hebrew marks and joined emoji.

## How to get to it (user POV)

Create two caption lines in the Captions editor, one Hebrew-first and one English-first, using brackets, punctuation and a number. Play the timeline using a word-highlight or typewriter style. Compare preview and export at the same point in the cue.

## Driving it with the canvas test harness

Preconditions: Install npm dependencies. Use an isolated server and local media for visual inspection. The optional visual script requires its follow-up RTL checkout and a local Chrome executable.

```bash
node_modules/.bin/tsx --test tests/rtl-matrix.test.ts
if test -f scripts/rtl-visual-check.mjs; then
  node scripts/rtl-visual-check.mjs
fi
```

The matrix tests bidi ordering, mirroring, numeric and Latin runs, inherited direction, logical word IDs, highlight placement and grapheme reveal. The optional Chrome script compares frames from preview and export.

## Gotchas

The visual check is optional and lives with the separate RTL follow-up. The SRT check exercises subtitle direction markers in the file format. This matrix exercises the on-canvas preview and export layout.
