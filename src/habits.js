/**
 * Quest Log — habits (habits / completed_habits slices of data.json).
 * Same record as a quest; completion logs a copy and the habit stays active.
 */

const { makeStore } = require("./records");

const store = makeStore({
  active: "habits",
  completed: "completed_habits",
  repeatable: true,
});

module.exports = {
  ACTIVE: store.active,
  COMPLETED: store.completed,
  buildHabit: store.build,
  listActive: store.listActive,
  listCompleted: store.listCompleted,
  createHabit: store.create,
  saveActive: store.saveActive,
  saveCompleted: store.saveCompleted,
};
