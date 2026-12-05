# Testing Quest Log

Two layers, one fast and one real.

## Headless suite (`npm test`)

`tests/smoke.cjs` bundles `src/` with esbuild, aliases `obsidian` to
`tests/stubs/obsidian.js`, installs jsdom, and drives the actual plugin code:
migration, domain CRUD, XP math, the view, the overlay shell, live-sync adoption
and merge, markdown export and reset. It needs no Obsidian install and runs on CI.

What it does not prove: real rendering, real layout, real Obsidian APIs. That
E2E does.

## Real-app E2E (`npm run test:e2e`)

Point a throwaway Vault at a throwaway Obsidian profile so nothing touches a real
vault:

```bash
E2E=~/.cache/quest-log-e2e
mkdir -p "$E2E/vault/.obsidian/plugins/quest-log" "$E2E/config"
cp main.js manifest.json styles.css "$E2E/vault/.obsidian/plugins/quest-log/"
echo '["quest-log"]' > "$E2E/vault/.obsidian/community-plugins.json"
echo '{}' > "$E2E/vault/.obsidian/app.json"

/usr/lib/electron43/electron \
  --user-data-dir="$E2E/config" --remote-debugging-port=9223 \
  --ozone-platform=x11 --disable-gpu \
  /usr/lib/obsidian/app.asar "$E2E/vault"
```

Then, in another shell:

```bash
python3 tests/e2e_obsidian.py --port 9223 --shot /tmp/quest-log.png
```

On a fresh profile Obsidian shows its "trust this vault" prompt; the script clicks
it. The checks: plugin loads, commands register, the view opens and renders, a
quest created through the API shows up in the list, and no console error appears.

`tests/capture_shots.py` uses the same connection to seed a demo log and write the
README screenshots into `docs/images/`.
