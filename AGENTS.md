# AGENTS.md — Quest Log

**Simplicity first: the minimum code that does the job. Any overengineering shows at a glance.**

This is a single Obsidian plugin: one view, one `data.json`, no network. If a change
needs a new layer to make sense, the change is wrong.

## The rules

1. **One rule, one home.** The XP curve is `src/curve.js`. Hero vs skill numbers are
   the two configs in `src/profile.js` and `src/skills.js`. Quest/habit shape is
   `src/records.js`. Coins are paid by `coinFor(xp)`. The level a total XP sits in is
   `src/xp.js`. Never recompute any of these in the UI or in a second module.
2. **Two copies of a body is the bug.** Quests and habits were 450 lines of the same
   eight functions; the two selector modals are 215 lines of the same skeleton. If you
   are about to paste a block, extract it first.
3. **No abstraction for one caller.** A helper exists when a second caller does, not
   in case one might.
4. **`src/` is hand-written. `main.js` is output.** Never port the compiled bundle back
   into `src/`. esbuild shims (`__name`, `__PURE__`, `var _X = class _X`) in `src` mean
   someone did, and it costs ~200 lines of noise.
5. **Every save goes through `plugin.saveSettings()`**: mirror -> domain module ->
   one `data.json` write. Never call `saveData`, `saveDomain` or `flushBlob` from the
   view, and never write a per-domain JSON file.
6. **DOM via Obsidian helpers** (`createEl`, `setIcon`, `addClass`), reusing existing
   `.quest-*` / `.shop-*` classes. New CSS only when no selector expresses it, and
   delete the class when its markup goes.
7. **Don't cut** validation at the data boundary, the sync/merge guard, or the
   destructive-action confirms.

## Before you say done

```bash
npm run build                      # must print no errors
npm test                           # 20 node:test checks (sibling ../quest-log-verify)
python3 ../quest-log-verify/obsidian_e2e.py   # real Obsidian over CDP, port 9223
```

Version bump: `manifest.json`, `package.json` and `package-lock.json` move together;
`scripts/ship.sh` refuses the ship if they disagree.
