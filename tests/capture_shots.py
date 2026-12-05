#!/usr/bin/env python3
"""Seed a demo vault and capture README screenshots from a live Obsidian.

Run against a scratch vault (see tests/README.md):

    python3 tests/capture_shots.py --port 9223 --out docs/images
"""
import argparse
import asyncio
import base64
import json
import os
import sys
import urllib.request

import websockets

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from e2e_obsidian import CDP  # noqa: E402  (same directory, runnable from repo root)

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
    {id:'s2', name:'Rust', description:'Korre and tooling.', xp:400, level:1},
    {id:'s3', name:'Japanese', description:'Daily practice.', xp:150, level:1}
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


async def shot(cdp, path, selector=".quest-log-container"):
    box_raw = await cdp.eval(
        "(() => { const el = document.querySelector(%r); if(!el) return 'null';"
        "const r = el.getBoundingClientRect();"
        "return JSON.stringify({x:r.x,y:r.y,width:r.width,height:r.height}); })()" % selector
    )
    params = {"format": "png"}
    box = json.loads(box_raw or "null")
    if box and box.get("width", 0) > 50:
        params["clip"] = {
            "x": box["x"],
            "y": box["y"],
            "width": box["width"],
            "height": box["height"],
            "scale": 2,
        }
    png = await cdp.send("Page.captureScreenshot", **params)
    with open(path, "wb") as f:
        f.write(base64.b64decode(png["data"]))
    print("wrote", path)


async def run(port, out):
    os.makedirs(out, exist_ok=True)
    listing = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5))
    pages = [p for p in listing if p.get("type") == "page"]
    page = next((p for p in pages if "obsidian.md/index.html" in p.get("url", "")), pages[0])
    ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=30_000_000)
    cdp = CDP(ws)
    for method in ("Runtime.enable", "Page.enable", "Log.enable"):
        await cdp.send(method)

    # a taller viewport so the modal and lists fit in the shots
    await cdp.send("Emulation.setDeviceMetricsOverride", width=1100, height=900,
                   deviceScaleFactor=1, mobile=False)

    await cdp.eval(SEED)
    await cdp.eval("app.commands.executeCommandById('quest-log:open-quest-log')")
    await cdp.wait_for("document.querySelectorAll('.quest-log-container').length > 0", timeout=20)
    # Obsidian restores the previous layout, so the view may have opened before the
    # seed; reopen it so onOpen builds the rewards-shop state from the new settings.
    await cdp.eval("""(async () => {
      const v = app.workspace.getLeavesOfType('quest-log-view')[0].view;
      await v.onClose(); await v.onOpen(); return true;
    })()""")
    await asyncio.sleep(1.0)
    await shot(cdp, os.path.join(out, "quests.png"))

    print("tab habit:", await cdp.eval(CLICK_TAB % "HABITS"))
    await asyncio.sleep(0.7)
    await shot(cdp, os.path.join(out, "habits.png"))

    await cdp.eval(CLICK_TAB % "QUESTS")
    await asyncio.sleep(0.6)
    fab = await cdp.eval(
        "(() => {const b=document.querySelector('.quest-log-container .quest-fab')"
        "||document.querySelector('.quest-log-container .fab');"
        "if(b){b.click(); return b.className;} return null;})()"
    )
    print("fab:", fab)
    await asyncio.sleep(0.9)
    await shot(cdp, os.path.join(out, "create-quest.png"))
    await cdp.eval(
        "document.querySelectorAll('.quest-log-container .ql-overlay.open')"
        ".forEach(e => e.classList.remove('open')); true"
    )

    await asyncio.sleep(0.4)
    opened = await cdp.eval(
        "(() => {const v=app.workspace.getLeavesOfType('quest-log-view')[0].view;"
        "return v.openOverlay('shop');})()"
    )
    print("shop overlay:", opened)
    await asyncio.sleep(1.0)
    await shot(cdp, os.path.join(out, "rewards-shop.png"))
    await ws.close()
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9223)
    ap.add_argument("--out", default="docs/images")
    args = ap.parse_args()
    sys.exit(asyncio.run(run(args.port, args.out)))


if __name__ == "__main__":
    main()
