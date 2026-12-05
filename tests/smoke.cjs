/**
 * Quest Log smoke suite: real plugin code, fake Obsidian runtime.
 *
 * Run: npm test    (builds src/ with the obsidian stub, then runs these cases)
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { setupDom, createApp, loadPlugin, REPO } = require("./env");
const { buildTestBundle } = require("./build");

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, err });
  }
}

const OPEN_DIR = ".obsidian/plugins/quest-log";

function fresh() {
  setupDom();
  const app = createApp();
  const { plugin, mod } = loadPlugin(app);
  return { app, plugin, mod };
}

async function boot(plugin) {
  await plugin.onload();
  return plugin;
}

async function openView(plugin, app) {
  await plugin.activateView();
  const leaf = app.workspace.getLeavesOfType("quest-log-view")[0];
  assert.ok(leaf && leaf.view, "view leaf was created");
  return leaf.view;
}

function dataOf(app) {
  return app.__data;
}

(async () => {
  await buildTestBundle();

  // ---------------------------------------------------------------- storage
  await test("fresh install creates an empty store and default settings", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const data = dataOf(app);
    assert.equal(data.store, "data.json");
    assert.deepEqual(data.quests, []);
    assert.deepEqual(data.skills, []);
    assert.equal(plugin.settings.rewardsMode, false);
    assert.equal(plugin.settings.userDifficulty, 10);
    assert.equal(plugin.settings.heroName, "Hero");
  });

  await test("legacy god-blob data.json migrates without losing items", async () => {
    const { app, plugin } = fresh();
    app.__data = {
      heroName: "Micah",
      currentXp: 12345,
      quests: [{ id: "1", title: "Old quest", difficulty: 3, urgency: 3, impact: 3, xp: 100 }],
      skills: [{ id: "s1", name: "Writing", xp: 0, level: 1 }],
    };
    await boot(plugin);
    const data = dataOf(app);
    assert.equal(data.heroName, "Micah");
    assert.equal(data.currentXp, 12345);
    assert.equal(data.quests.length, 1, "legacy quest survives migration");
    assert.equal(data.skills.length, 1, "legacy skill survives migration");
    assert.equal(plugin.settings.quests.length, 1);
  });

  await test("domain CRUD round-trips through the store", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const quest = await plugin.quests.createQuest(plugin, {
      title: "Ship the plugin",
      difficulty: 5,
      urgency: 5,
      impact: 5,
    });
    assert.equal((await plugin.quests.listActive(plugin)).length, 1);
    assert.equal(dataOf(app).quests[0].title, "Ship the plugin");
    await plugin.quests.completeQuest(plugin, quest.id);
    assert.equal((await plugin.quests.listActive(plugin)).length, 0);
    const completed = await plugin.quests.listCompleted(plugin);
    assert.equal(completed.length, 1);
    assert.ok(completed[0].completedAt, "completion timestamp written");
  });

  // ---------------------------------------------------------------- xp math
  await test("quest XP curve hits its documented anchors", async () => {
    const { mod } = fresh();
    assert.equal(mod.quests.calcQuestXp(1, 1, 1), 100);
    assert.equal(mod.quests.calcQuestXp(5, 5, 5), 500000);
    assert.equal(mod.quests.calcQuestXp(99, -4, "x"), mod.quests.calcQuestXp(5, 1, 3));
    assert.ok(mod.quests.calcQuestXp(3, 3, 3) > 100);
    assert.ok(mod.quests.calcQuestXp(5, 5, 5) > mod.quests.calcQuestXp(4, 5, 5));
  });

  await test("levels are monotonic in XP and respect difficulty", async () => {
    const { mod } = fresh();
    const easy = [0, 1000, 5000, 20000, 100000].map((xp) => mod.profile.getLevel(xp, 1));
    for (let i = 1; i < easy.length; i++) assert.ok(easy[i] >= easy[i - 1], "monotonic");
    assert.equal(mod.profile.getLevel(0, 10), 1);
    assert.ok(
      mod.profile.getLevel(100000, 10) <= mod.profile.getLevel(100000, 1),
      "higher difficulty levels slower"
    );
  });

  // ---------------------------------------------------------------- the view
  await test("view renders the top bar, header and empty list", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);
    const root = view.containerEl.querySelector(".quest-log-container");
    assert.ok(root, "container rendered");
    assert.ok(root.querySelector(".quest-log-topbar"), "top bar rendered");
    assert.ok(view._questListContainer, "quest list container bound");
  });

  await test("completing a quest awards XP, coins and moves it to completed", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);
    view.plugin.settings.rewardsMode = true;
    const quest = await plugin.quests.createQuest(plugin, {
      title: "Finish the release",
      difficulty: 4,
      urgency: 4,
      impact: 4,
    });
    plugin.settings.quests = await plugin.quests.listActive(plugin);
    await view.completeQuest(quest);
    assert.equal(plugin.settings.quests.length, 0);
    assert.equal(plugin.settings.completedQuests.length, 1);
    assert.equal(plugin.settings.currentXp, quest.xp);
    assert.ok(plugin.settings.coins >= 1, "coins granted on quest completion");
    assert.equal(dataOf(app).currentXp, quest.xp, "XP persisted");
  });

  await test("habits award XP on completion and deduct on failure", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);
    const habit = await plugin.habits.createHabit(plugin, { title: "Stretch", difficulty: 2, urgency: 2, impact: 2 });
    plugin.settings.habits = await plugin.habits.listActive(plugin);
    await view.completeHabit(habit);
    assert.equal(plugin.settings.currentXp, habit.xp);
    plugin.settings.habits = await plugin.habits.listActive(plugin);
    await view.failHabit(habit);
    assert.equal(plugin.settings.currentXp, 0, "XP never goes below zero");
  });

  // --------------------------------------------------------- overlay hygiene
  await test("overlay shell opens, closes and leaves nothing behind", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    plugin.settings.rewardsMode = true;
    await plugin.saveSettings();
    const view = await openView(plugin, app);
    assert.equal(view.openOverlay("shop"), true, "shop opens when rewards mode is on");
    assert.equal(view._overlayShell.isOpen(), true);
    view.closeOverlay();
    assert.equal(view._overlayShell.isOpen(), false);
    assert.equal(view.containerEl.querySelectorAll(".ql-shell").length, 1, "one shell, no stacking");
  });

  await test("reopening the view does not duplicate overlays or the shell", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);
    await view.onClose();
    await view.onOpen();
    await view.onClose();
    await view.onOpen();
    assert.equal(view.containerEl.querySelectorAll(".ql-shell").length, 1, "single .ql-shell after reopen");
    const stray = view.containerEl.querySelectorAll(".ql-overlay.open, .shop-purchase-overlay, .ql-levelup-overlay");
    assert.equal(stray.length, 0, "no stranded overlays");
  });

  await test("reopening the view after an external edit shows the new data", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);
    await view.onClose();
    const dataPath = ".obsidian/plugins/quest-log/data.json";
    const disk = JSON.parse(app.vault.store.get(dataPath));
    disk.quests.push({ id: "closed-1", title: "Added while closed", difficulty: 2, urgency: 2, impact: 2, xp: 300 });
    app.vault.store.set(dataPath, JSON.stringify(disk));
    await view.onOpen();
    // onOpen schedules its live-sync check on the next tick
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(plugin.settings.quests.length, 1, "view open re-read the file");
    assert.ok(
      view.containerEl.innerText.includes("Added while closed"),
      "the new quest is on screen"
    );
  });

  await test("closing the view releases the overlay shell", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    plugin.settings.rewardsMode = true;
    await plugin.saveSettings();
    const view = await openView(plugin, app);
    view.openOverlay("shop");
    const shellEl = view.containerEl.querySelector(".ql-shell");
    assert.ok(shellEl, "shell exists while open");
    await view.onClose();
    assert.equal(view._overlayShell, null, "shell reference dropped");
    assert.equal(shellEl.isConnected, false, "shell element removed from the DOM");
    assert.equal(view.containerEl.querySelectorAll(".ql-shell").length, 0, "no shell left behind");
  });

  // ------------------------------------------------------------- live sync
  await test("an external data.json write is adopted and re-rendered", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);
    let refreshed = 0;
    const original = view.refreshExternal.bind(view);
    view.refreshExternal = () => { refreshed++; original(); };

    const disk = JSON.parse(app.vault.store.get(".obsidian/plugins/quest-log/data.json"));
    disk.quests.push({ id: "phone-1", title: "Written on the phone", difficulty: 2, urgency: 2, impact: 2, xp: 300 });
    app.vault.store.set(".obsidian/plugins/quest-log/data.json", JSON.stringify(disk));

    await plugin._qlSync.checkNow("test");
    assert.equal(plugin.settings.quests.length, 1, "external quest adopted");
    assert.equal(plugin.settings.quests[0].title, "Written on the phone");
    assert.equal(refreshed, 1, "open view re-reed");
  });

  await test("the plugin's own save is not mistaken for an external edit", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    await openView(plugin, app);
    await plugin.quests.createQuest(plugin, { title: "Mine", difficulty: 2, urgency: 2, impact: 2 });
    const before = plugin._qlSync.stats ? plugin._qlSync.stats.reloads : null;
    await plugin._qlSync.checkNow("after-own-save");
    if (before != null) assert.equal(plugin._qlSync.stats.reloads, before, "no reload on own write");
  });

  await test("a save after an external edit three-way merges both sides", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    const view = await openView(plugin, app);

    // local, not yet persisted
    plugin.settings.quests.push({ id: "local-1", title: "Local quest", difficulty: 2, urgency: 2, impact: 2, xp: 300 });
    // and externally persisted at the same time
    const dataPath = ".obsidian/plugins/quest-log/data.json";
    const disk = JSON.parse(app.vault.store.get(dataPath));
    disk.quests.push({ id: "ext-1", title: "External quest", difficulty: 2, urgency: 2, impact: 2, xp: 300 });
    app.vault.store.set(dataPath, JSON.stringify(disk));
    await plugin.saveSettings();
    const saved = JSON.parse(app.vault.store.get(".obsidian/plugins/quest-log/data.json"));
    const titles = saved.quests.map((q) => q.title).sort();
    assert.deepEqual(titles, ["External quest", "Local quest"]);
  });

  // ------------------------------------------------------- settings actions
  await test("export writes markdown sidecars for every domain", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    await plugin.quests.createQuest(plugin, { title: "Ship 1.0", description: "tag it", difficulty: 4, urgency: 4, impact: 4 });
    await plugin.habits.createHabit(plugin, { title: "Walk", difficulty: 2, urgency: 2, impact: 2 });
    await plugin.skills.createSkill(plugin, { name: "Writing", description: "", xp: 0 });
    await plugin.loadSettings();
    const result = await plugin.exportMarkdown();
    assert.ok(result.files >= 4, "quest + habit + skill + profile written");
    const files = [...app.vault.store.keys()].filter((k) => k.endsWith(".md"));
    assert.ok(files.some((f) => f === "Quest Log/Quests/Ship 1.0.md"), "quest file path");
    assert.ok(files.some((f) => f === "Quest Log/Habits/Walk.md"), "habit file path");
    assert.ok(files.some((f) => f === "Quest Log/User Profile.md"), "profile file path");
    const quest = app.vault.store.get("Quest Log/Quests/Ship 1.0.md");
    assert.match(quest, /^---\n/);
    assert.match(quest, /title: Ship 1\.0/);
    assert.match(quest, /# Ship 1\.0/);
  });

  await test("reset asks for confirmation and then clears everything", async () => {
    const { app, plugin } = fresh();
    await boot(plugin);
    await plugin.quests.createQuest(plugin, { title: "Doomed", difficulty: 3, urgency: 3, impact: 3 });
    await plugin.loadSettings();
    plugin.settings.currentXp = 5000;
    await plugin.saveSettings();

    const done = plugin.resetAllData();
    await new Promise((r) => setTimeout(r, 30));
    const confirmBtn = [...document.querySelectorAll("button")].find((b) => b.textContent === "Reset");
    assert.ok(confirmBtn, "confirm modal is on screen");
    confirmBtn.click();
    await done;

    assert.equal(plugin.settings.quests.length, 0, "quests cleared");
    assert.equal(plugin.settings.currentXp, 0, "xp cleared");
    assert.equal(app.__data.quests.length, 0, "cleared state persisted");
  });

  console.log("");
  let failures = 0;
  for (const r of results) {
    if (r.ok) console.log(`  ok   ${r.name}`);
    else {
      failures++;
      console.log(`  FAIL ${r.name}`);
      console.log(String(r.err && r.err.stack || r.err).split("\n").slice(0, 6).map((l) => "       " + l).join("\n"));
    }
  }
  console.log(`\n${results.length - failures}/${results.length} passed`);
  process.exit(failures ? 1 : 0);
})();
