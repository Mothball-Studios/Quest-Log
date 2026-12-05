# Quest Log for Obsidian

Track your tasks as quests. Give each one a difficulty, an urgency and an impact,
earn XP, level up, and build the skills the work actually trains. Habits work the
same way, and an optional rewards shop turns coins into things you actually want.

![Quest list](docs/images/quests.png)

Quest Log is a single Obsidian plugin. It keeps its own data in
`.obsidian/plugins/quest-log/data.json`, makes no network calls, and works on
desktop and mobile.

## What it does

- **Quests.** Every quest is scored on difficulty, urgency and impact, and its XP
  comes from a curve that makes hard, urgent, high-impact work worth vastly more
  than busywork.
- **Levels and coins.** XP fills a hero bar; each level-up pays a coin bonus and
  shows a level-up card.
- **Habits.** Check one off for XP, or mark it failed and lose the same XP (never
  below zero).
- **Skills.** A parallel XP track with its own curve and a radar graph. Attach
  quests and habits to a skill and their XP flows into it.
- **Completed archive.** Finished quests move out of the list instead of vanishing.
- **Rewards shop** (optional). Coins from quests and level-ups buy rewards you
  define, at prices you set.
- **Live sync.** If `data.json` changes under you (phone, laptop, a sync service, an
  editor), the open view reloads in place. If you were mid-edit, the save
  three-way merges instead of clobbering the other side.
- **Markdown export.** Settings → Export writes quests, habits, skills, completed
  quests and a user profile into folders you choose, with YAML frontmatter.

![Rewards shop](docs/images/rewards-shop.png)

## Install

**From the community directory** (once published): Settings → Community plugins →
Browse → search **Quest Log**.

**Manually**, from a [release](https://github.com/Mothball-Studios/Quest-Log/releases):
download `main.js`, `manifest.json` and `styles.css` into
`<vault>/.obsidian/plugins/quest-log/`, restart Obsidian, and enable **Quest Log**
under Community plugins.

**With BRAT**: add `Mothball-Studios/Quest-Log` as a beta plugin.

Requires Obsidian **1.5.7** or newer.

## Using it

Open the log from the ribbon (gamepad icon), the command palette
(`Quest Log: Open Quest Log`), or the **Reward Shop** / **Skill Graph** commands.

- The **+** button in the corner creates a quest, habit or skill for the active tab.
- Click a row to open its details. The check button completes it.
- **Settings → Quest Log** holds the difficulty curves, folder paths, markdown
  export, and a guarded reset.

### The XP curve

Each quest scores `difficulty + urgency + impact` (1–5 each) and pays:

```
XP = 100 * 5000 ^ ((sum - 3) / 12)
```

so a trivial errand is 100 XP and a maximum-effort quest is 500,000. The level
curve scales with the difficulty setting; the settings tab shows a preview table
for both the hero and skill curves.

## Your data

Everything lives in `data.json` inside the plugin folder. Quest Log keeps quests,
completed quests, habits, completed habits, skills and the profile in that one file
through `loadData`/`saveData`, and never writes outside the vault. Markdown export
is the one thing that writes notes, and only when you press **Export**.

## Develop

```bash
npm install
npm run build   # bundle src/main.js → main.js
npm test        # XP curves, merge rules, save path (node:test, no dependencies)
npm run ship    # build, then copy main.js + styles.css + manifest.json into a vault
```

`test/` covers what can corrupt data: the merge rules, the save path against a
missing or half-written `data.json`, and the XP curves. There is no browser test
suite, because layout is checked by looking at it.

To check the built plugin in a real app, start a scratch vault with
`--remote-debugging-port=9223`, install the build into it, and run:

```bash
npm run e2e     # opens the view, creates a quest, fails on a console error
npm run shots   # re-captures the screenshots above from the same vault
```

Bump `manifest.json` and `package.json` together, and keep the release tag equal to
the manifest version.

### Layout

```
src/
  main.js      plugin entry: lifecycle, commands, migration, export/reset actions
  storage.js   data.json load/save, domain slices, legacy migration
  sync.js      external-change detection and 3-way merge
  quests.js    quest CRUD + XP formula
  habits.js    habit CRUD
  skills.js    skill CRUD + skill XP curve
  profile.js   hero XP/level math
  settings.js  settings domain + settings tab
  overlay.js   the overlay shell (shop, skill graph)
  render.js    the view: lists, modals, graph, shop
  export.js    markdown sidecars
test/          unit tests (node:test)
scripts/       ship.sh, obsidian-e2e.py
```

The repo is the source tree. The vault plugin folder is a deploy target: it holds
`main.js`, `manifest.json`, `styles.css` and the runtime `data.json`, and it is
never the git root.

## Contributing

One maintainer, part time. Bug reports and ideas are welcome as issues; open one
before sending a large pull request so we can agree on the shape first.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
