/**
 * Quest Log — quests and habits are the same record.
 *
 * One store shape (title, difficulty/urgency/impact, xp, skillIds) and one XP curve.
 * A habit's only difference is at completion time: a quest moves out of the active
 * list, a habit stays put and its completion is logged as a copy.
 *
 * Owns the active/completed slices of data.json through src/storage.js only.
 */

const { loadDomain, saveDomain } = require("./storage");

/** Clamp a difficulty/urgency/impact stat into 1..5. */
function clampStat(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 3;
  return Math.max(1, Math.min(5, Math.round(v)));
}

/**
 * Quest XP: 100 * 5000^((sum-3)/12), sum = d+u+i in 3..15.
 * A trivial errand is 100 XP; a maximum-effort quest is 500,000.
 */
function calcQuestXp(d, u, i) {
  const sum = clampStat(d) + clampStat(u) + clampStat(i);
  if (sum <= 3) return 100;
  if (sum >= 15) return 500000;
  return Math.round(100 * Math.pow(5000, (sum - 3) / 12));
}

/**
 * @param {{active:string, completed:string, repeatable:boolean}} spec
 *   active/completed: data.json domain names. repeatable: completion logs a copy
 *   instead of moving the item (habits).
 */
function makeStore(spec) {
  const { active, completed, repeatable } = spec;

  async function list(plugin, name) {
    const value = await loadDomain(plugin, name);
    return Array.isArray(value) ? value : [];
  }

  const listActive = (plugin) => list(plugin, active);
  const listCompleted = (plugin) => list(plugin, completed);
  const saveActive = (plugin, items) =>
    saveDomain(plugin, active, Array.isArray(items) ? items : []);
  const saveCompleted = (plugin, items) =>
    saveDomain(plugin, completed, Array.isArray(items) ? items : []);
  const getActive = async (plugin, id) =>
    (await listActive(plugin)).find((it) => it && it.id === id) || null;

  function build(input) {
    const title = String(input.title || "").trim();
    if (!title) throw new Error("A title is required");
    const difficulty = clampStat(input.difficulty ?? 3);
    const urgency = clampStat(input.urgency ?? 3);
    const impact = clampStat(input.impact ?? 3);
    return {
      id: input.id != null ? String(input.id) : Date.now().toString(),
      title,
      description: String(input.description || "").trim(),
      difficulty,
      urgency,
      impact,
      xp: calcQuestXp(difficulty, urgency, impact),
      created: input.created || new Date().toISOString(),
      skillIds: Array.isArray(input.skillIds) ? input.skillIds.map(String) : [],
    };
  }

  async function create(plugin, input) {
    const item = build(input);
    const items = await listActive(plugin);
    items.push(item);
    await saveActive(plugin, items);
    return item;
  }

  return {
    active,
    completed,
    calcQuestXp,
    clampStat,
    build,
    listActive,
    listCompleted,
    getActive,
    create,
    saveActive,
    saveCompleted,
  };
}

module.exports = { makeStore, calcQuestXp, clampStat };
