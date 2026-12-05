#!/usr/bin/env python3
"""Load Quest Log in a real Obsidian and prove it works.

Runs against a live Obsidian started with --remote-debugging-port.
It trusts the vault, waits for the community plugin to load, opens the view,
creates a quest through the plugin API, and fails on any console error.

    python3 tests/e2e_obsidian.py --port 9223 --shot /tmp/quest-log.png
"""
import argparse
import asyncio
import base64
import json
import sys
import urllib.request

import websockets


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
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
            self.events.append(msg)

    async def eval(self, expr):
        res = await self.send(
            "Runtime.evaluate",
            expression=expr,
            returnByValue=True,
            awaitPromise=True,
        )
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
                exc = d.get("exception", {})
                out.append("exception: " + str(exc.get("description") or d.get("text", ""))[:400])
            elif method == "Log.entryAdded" and e["params"]["entry"]["level"] == "error":
                out.append("log: " + e["params"]["entry"]["text"][:400])
            elif method == "Runtime.consoleAPICalled" and e["params"]["type"] == "error":
                parts = [a.get("value", a.get("description", "")) for a in e["params"]["args"]]
                out.append("console: " + " ".join(map(str, parts))[:400])
        return out


async def run(port, shot):
    listing = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5))
    pages = [p for p in listing if p.get("type") == "page"]
    page = next((p for p in pages if "obsidian.md/index.html" in p.get("url", "")), pages[0])
    ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=20_000_000)
    cdp = CDP(ws)
    await cdp.send("Runtime.enable")
    await cdp.send("Log.enable")
    await cdp.send("Page.enable")

    checks = []

    def ok(name, passed, detail=""):
        checks.append((name, bool(passed), str(detail)))

    ok("vault is open", await cdp.eval("!!app.vault"), await cdp.eval("app.vault.getName()"))

    trusted = await cdp.eval(
        "(() => {const b=[...document.querySelectorAll('button')]"
        ".find(x=>/Trust author/i.test(x.textContent)); if(b){b.click(); return true;} return false;})()"
    )
    if trusted:
        await asyncio.sleep(2)

    try:
        await cdp.wait_for("!!(app.plugins && app.plugins.plugins['quest-log'])", timeout=25)
        loaded = True
    except TimeoutError:
        loaded = False
    ok("plugin loaded", loaded)

    ok(
        "command palette entries registered",
        await cdp.eval(
            "Object.keys(app.commands.commands).filter(k=>k.startsWith('quest-log:')).length >= 3"
        ),
        await cdp.eval(
            "JSON.stringify(Object.keys(app.commands.commands).filter(k=>k.startsWith('quest-log:')))"
        ),
    )

    await cdp.eval("app.commands.executeCommandById('quest-log:open-quest-log')")
    try:
        await cdp.wait_for("document.querySelectorAll('.quest-log-container').length > 0", timeout=15)
        view_up = True
    except TimeoutError:
        view_up = False
    ok("quest log view opens", view_up)

    dom = await cdp.eval("""(() => {
      const c = document.querySelector('.quest-log-container');
      if (!c) return JSON.stringify({});
      return JSON.stringify({
        topbar: !!c.querySelector('.quest-log-topbar'),
        title: (c.querySelector('.topbar-title') || {}).textContent || null,
        display: getComputedStyle(c).display,
        shells: c.querySelectorAll('.ql-shell').length,
        cards: c.querySelectorAll('[class*=quest]').length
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
      const leaf = app.workspace.getLeavesOfType('quest-log-view')[0];
      leaf.view.refreshListsAndHeader();
      await new Promise(r => setTimeout(r, 400));
      const c = document.querySelector('.quest-log-container');
      return JSON.stringify({text: c.innerText.includes('E2E quest')});
    })()""")
    ok("quest renders in the list", json.loads(created or "{}").get("text"), created)

    if shot:
        png = await cdp.send("Page.captureScreenshot", format="png")
        with open(shot, "wb") as f:
            f.write(base64.b64decode(png["data"]))
        print("screenshot: " + shot)

    errors = cdp.console_errors()
    ok("no console errors", not errors, "\n".join(errors)[:1500])

    print()
    failed = 0
    for name, passed, detail in checks:
        print(("  ok   " if passed else "  FAIL ") + name + ("" if passed else "  [" + detail + "]"))
        failed += 0 if passed else 1
    print("\n%d/%d e2e checks passed" % (len(checks) - failed, len(checks)))
    await ws.close()
    return 0 if failed == 0 else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9223)
    ap.add_argument("--shot", default="")
    args = ap.parse_args()
    sys.exit(asyncio.run(run(args.port, args.shot)))


if __name__ == "__main__":
    main()
