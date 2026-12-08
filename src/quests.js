/**
 * Quest Log — quests (active_quests / completed_quests slices of data.json).
 * Shape and XP live in src/records.js; this file only names the domain.
 */

const { makeStore, calcQuestXp } = require("./records");

const store = makeStore({
  active: "active_quests",
  completed: "completed_quests",
  repeatable: false,
});

module.exports = {
  ACTIVE: store.active,
  COMPLETED: store.completed,
  calcQuestXp,
  buildQuest: store.build,
  listActive: store.listActive,
  listCompleted: store.listCompleted,
  createQuest: store.create,
  saveActive: store.saveActive,
  saveCompleted: store.saveCompleted,
};
