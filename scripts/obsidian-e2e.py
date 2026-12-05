#!/usr/bin/env python3
"""Prove the built plugin inside a real Obsidian, and re-capture the README shots.

Obsidian must be running with --remote-debugging-port. See README "Develop".

    python3 scripts/obsidian-e2e.py                 # checks only
    python3 scripts/obsidian-e2e.py --shot /tmp/ql.png
    python3 scripts/obsidian-e2e.py --shots docs/images

Needs nothing but the Python standard library plus `websockets`.
"""
import argparse
import asyncio
import base64
import json
import os
import sys
import urllib.request

import websockets

SEED = r"""
(async () => {
  const p = app.plugins.plugins['quest-log'];
  const now = new Date().toISOString();
  p.settings.heroName = 'Hero';
  p.settings.rewardsMode = true;
  p.settings.coins = 320;
  p.settings.currentXp = 4200;
  p.settings.quests = [
    {id:'q1', title:'Ship Quest Log 1.0', description:'Cut the release, tag it, submit to the directory.', difficulty:5, urgency:4, impact:5, xp:0, created:now, skillIds:['s1']},
    {id:'q2', title:'Write the release notes', description:'', difficulty:3, urgency:3, impact:3, xp:0, created:now, skillIds:[]},
    {id:'q3', title:'Test on the phone vault', description:'', difficulty:2, urgency:4, impact:3, xp:0, created:now, skillIds:[]}
  ];
  p.settings.habits = [
    {id:'h1', title:'Morning walk', difficulty:2, urgency:2, impact:3, xp:0, created:now, skillIds:[]},
    {id:'h2', title:'Study Japanese', difficulty:3, urgency:2, impact:4, xp:0, created:now, skillIds:['s1']}
  ];
  p.settings.skills = [
    {id:'s1', name:'Writing', description:'Docs, changelogs and posts.', xp:900, level:1},
    {id:'s2', name:'Rust', description:'Korre and tooling.', xp:400, level:1}
  ];
  p.settings.rewards = [
    {id:'r1', name:'An hour of Elite', price:120},
    {id:'r2', name:'New keyboard switch set', price:400}
  ];
  for (const q of p.settings.quests) q.xp = p.quests.calcQuestXp(q.difficulty, q.urgency, q.impact);
  for (const h of p.settings.habits) h.xp = p.quests.calcQuestXp(h.difficulty, h.urgency, h.impact);
  await p.saveSettings();
  return true;
})()
"""

CLICK_TAB = """(() => {
  const c = document.querySelector('.quest-log-container');
  const el = [...c.querySelectorAll('button, div, span')]
    .find(e => e.textContent.trim() === '%s' && e.children.length === 0);
  if (el) { el.click(); return true; }
  return false;
})()"""


class CDP:
    def __init__(self, ws):
        self.ws = ws
        self.msg_id = 0
        self.events = []

    async def send(self, method, **params):
        self.msg_id += 1
        mid = self.msg_id
        await self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            msg = json.loads(await self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError("%s: %s" % (method, msg["error"]))
                return msg.get("result", {})
            self.events.append(msg)

    async def eval(self, expr):
        res = await self.send("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
        if res.get("exceptionDetails"):
            raise RuntimeError(json.dumps(res["exceptionDetails"])[:600])
        return res["result"].get("value")

    async def wait_for(self, expr, timeout=25.0):
        deadline = asyncio.get_running_loop().time() + timeout
        while asyncio.get_running_loop().time() < deadline:
            try:
                if await self.eval(expr):
                    return True
            except Exception:
                pass
            await asyncio.sleep(0.4)
        raise TimeoutError(expr)

    def console_errors(self):
        out = []
        for e in self.events:
            method = e.get("method")
            if method == "Runtime.exceptionThrown":
                d = e["params"]["exceptionDetails"]
                out.append("exception: " + str(d.get("exception", {}).get("description") or d.get("text", ""))[:400])
            elif method == "Log.entryAdded" and e["params"]["entry"]["level"] == "error":
                out.append("log: " + e["params"]["entry"]["text"][:400])
            elif method == "Runtime.consoleAPICalled" and e["params"]["type"] == "error":
                parts = [a.get("value", a.get("description", "")) for a in e["params"]["args"]]
                out.append("console: " + " ".join(map(str, parts))[:400])
        return out


async def connect(port):
    listing = json.load(urllib.request.urlopen("http://127.0.0.1:%d/json/list" % port, timeout=5))
    pages = [p for p in listing if p.get("type") == "page"]
    page = next((p for p in pages if "obsidian.md/index.html" in p.get("url", "")), pages[0])
    ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=30_000_000)
    cdp = CDP(ws)
    for method in ("Runtime.enable", "Page.enable", "Log.enable"):
        await cdp.send(method)
    return cdp, ws


async def ensure_plugin(cdp):
    trusted = await cdp.eval(
        "(() => {const b=[...document.querySelectorAll('button')]"
        ".find(x=>/Trust author/i.test(x.textContent)); if(b){b.click(); return true;} return false;})()"
    )
    if trusted:
        await asyncio.sleep(2)
    await cdp.wait_for("!!(app.plugins && app.plugins.plugins['quest-log'])", timeout=25)


async def capture(cdp, path, selector=".quest-log-container"):
    box_raw = await cdp.eval(
        "(() => { const el = document.querySelector(%r); if(!el) return 'null';"
        "const r = el.getBoundingClientRect();"
        "return JSON.stringify({x:r.x,y:r.y,width:r.width,height:r.height}); })()" % selector
    )
    box = json.loads(box_raw or "null")
    params: dict = {"format": "png"}
    if box and box.get("width", 0) > 50:
        params["clip"] = {"x": box["x"], "y": box["y"], "width": box["width"], "height": box["height"], "scale": 2}
    png = await cdp.send("Page.captureScreenshot", **params)
    with open(path, "wb") as f:
        f.write(base64.b64decode(png["data"]))
    print("wrote " + path)


async def run_checks(cdp, shot):
    checks = []

    def ok(name, passed, detail=""):
        checks.append((name, bool(passed), str(detail)))

    ok("vault is open", await cdp.eval("!!app.vault"), await cdp.eval("app.vault.getName()"))
    ok("plugin loaded", await cdp.eval("!!app.plugins.plugins['quest-log']"))
    ok(
        "commands registered",
        await cdp.eval("Object.keys(app.commands.commands).filter(k=>k.startsWith('quest-log:')).length >= 3"),
        await cdp.eval("JSON.stringify(Object.keys(app.commands.commands).filter(k=>k.startsWith('quest-log:')))"),
    )

    await cdp.eval("app.commands.executeCommandById('quest-log:open-quest-log')")
    try:
        await cdp.wait_for("document.querySelectorAll('.quest-log-container').length > 0", timeout=15)
        view_up = True
    except TimeoutError:
        view_up = False
    ok("view opens", view_up)

    dom = await cdp.eval("""(() => {
      const c = document.querySelector('.quest-log-container');
      if (!c) return JSON.stringify({});
      return JSON.stringify({
        topbar: !!c.querySelector('.quest-log-topbar'),
        title: (c.querySelector('.topbar-title') || {}).textContent || null,
        display: getComputedStyle(c).display,
        shells: c.querySelectorAll('.ql-shell').length
      });
    })()""")
    d = json.loads(dom or "{}")
    ok("top bar rendered", d.get("topbar"))
    ok("title is Quest Log", d.get("title") == "Quest Log", d.get("title"))
    ok("container visible", d.get("display") not in (None, "none"), d.get("display"))
    ok("one overlay shell", d.get("shells") == 1, d.get("shells"))

    created = await cdp.eval("""(async () => {
      const p = app.plugins.plugins['quest-log'];
      await p.quests.createQuest(p, {title:'E2E quest', difficulty:4, urgency:4, impact:4});
      await p.loadSettings();
      app.workspace.getLeavesOfType('quest-log-view')[0].view.refreshListsAndHeader();
      await new Promise(r => setTimeout(r, 400));
      return JSON.stringify({text: document.querySelector('.quest-log-container').innerText.includes('E2E quest')});
    })()""")
    ok("a created quest renders", json.loads(created or "{}").get("text"), created)

    foo = await cdp.eval("JSON.stringify({export: typeof app.plugins.plugins['quest-log'].exportMarkdown})")
    ok("export hook exists", json.loads(foo or "{}").get("export") == "function", foo)

    if shot:
        await capture(cdp, shot)

    errors = cdp.console_errors()
    ok("no console errors", not errors, "\n".join(errors)[:1500])

    print()
    failed = 0
    for name, passed, detail in checks:
        print(("  ok   " if passed else "  FAIL ") + name + ("" if passed else "  [" + detail + "]"))
        failed += 0 if passed else 1
    print("\n%d/%d e2e checks passed" % (len(checks) - failed, len(checks)))
    return 0 if failed == 0 else 1


async def run_shots(cdp, out):
    os.makedirs(out, exist_ok=True)
    await cdp.send("Emulation.setDeviceMetricsOverride", width=1100, height=900, deviceScaleFactor=1, mobile=False)
    await cdp.eval(SEED)
    await cdp.eval("app.commands.executeCommandById('quest-log:open-quest-log')")
    await cdp.wait_for("document.querySelectorAll('.quest-log-container').length > 0", timeout=20)
    # Obsidian restores the last layout, so the view may predate the seed; reopen for the shop state.
    await cdp.eval("""(async () => {
      const v = app.workspace.getLeavesOfType('quest-log-view')[0].view;
      await v.onClose(); await v.onOpen(); return true;
    })()""")
    await asyncio.sleep(1.0)
    await capture(cdp, os.path.join(out, "quests.png"))

    opened = await cdp.eval(
        "(() => {const v=app.workspace.getLeavesOfType('quest-log-view')[0].view; return v.openOverlay('shop');})()"
    )
    print("shop overlay:", opened)
    await asyncio.sleep(1.0)
    await capture(cdp, os.path.join(out, "rewards-shop.png"))
    return 0


async def main_async(args):
    cdp, ws = await connect(args.port)
    try:
        await ensure_plugin(cdp)
        if args.shots:
            return await run_shots(cdp, args.shots)
        return await run_checks(cdp, args.shot)
    finally:
        await ws.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9223)
    ap.add_argument("--shot", default="")
    ap.add_argument("--shots", default="", help="directory to (re)write README screenshots into")
    args = ap.parse_args()
    sys.exit(asyncio.run(main_async(args)))


if __name__ == "__main__":
    main()
