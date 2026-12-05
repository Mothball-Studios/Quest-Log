# Contributing to Quest Log

Thanks for taking a look. This is a small plugin with a small surface, so the bar
is simple: it builds, the tests pass, and the behavior stays honest.

## Before you write code

Open an issue first for anything larger than a typo. Quest Log has strong opinions
about how XP, storage and live sync work, and a short conversation saves a rewrite.

## Setup

```bash
npm install
npm run dev     # watch build
npm test        # headless suite: real plugin code, stub Obsidian, jsdom
```

`npm run build` writes the production `main.js`. The repository does not commit
that file; releases ship it as an artifact.

## The rules

- **One concern per module.** `storage.js` owns files, `sync.js` owns external
  change detection, and the view owns pixels. Rendering must not write storage
  directly.
- **Never lose data.** Any change to load/save/merge paths needs a test that
  proves the old data survives, including an invalid or truncated `data.json`.
- **Test the behavior, not the implementation.** Add a case to
  `tests/smoke.cjs`; if it touches layout or Obsidian APIs, verify it once in a
  real vault with `tests/e2e_obsidian.py`.
- **Update** `CHANGELOG.md` and bump `version` in `manifest.json` and
  `package.json` together. The release tag must match them.

## Pull requests

- One topic per PR, with a sentence on what users get from it.
- Say how you verified it: test name, or the manual steps plus what you saw.
- Keep diffs readable. Reformatting a file you did not otherwise change makes the
  review harder, not easier.

## Reporting bugs

Include the Obsidian version, the plugin version, what you expected, what
happened, and any console error (Ctrl/Cmd+Shift+I → Console). If the bug involves
lost or duplicated quests, attach a copy of `data.json` with anything private
removed.
