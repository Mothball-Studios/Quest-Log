/** Test entry: the plugin bundle plus the internal modules, for white-box asserts. */
module.exports = {
  plugin: require("../src/main.js"),
  storage: require("../src/storage.js"),
  sync: require("../src/sync.js"),
  quests: require("../src/quests.js"),
  habits: require("../src/habits.js"),
  skills: require("../src/skills.js"),
  profile: require("../src/profile.js"),
  settings: require("../src/settings.js"),
  overlay: require("../src/overlay.js"),
  render: require("../src/render.js"),
};
