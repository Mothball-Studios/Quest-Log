/**
 * Markdown sidecar export.
 *
 * The plugin keeps its truth in data.json; this writes a human-readable mirror
 * into the vault so the quest log is greppable, linkable and backed up like any
 * other note. Export is explicit (Settings -> Export), never on every mutation.
 */
var { normalizePath } = require("obsidian");

var FOLDER_KEYS = {
  quests: "questsFolderPath",
  habits: "habitsFolderPath",
  skills: "skillsFolderPath",
  completed: "completedFolderPath",
};

function yamlStr(value) {
  var s = String(value == null ? "" : value);
  if (s === "") return '""';
  if (/^[A-Za-z0-9 _./-]+$/.test(s) && !/^(true|false|null|yes|no|on|off|\d)/i.test(s)) return s;
  return JSON.stringify(s);
}

function frontmatter(fields) {
  var lines = ["---"];
  for (var i = 0; i < fields.length; i++) {
    var key = fields[i][0];
    var value = fields[i][1];
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      lines.push(key + ":");
      for (var j = 0; j < value.length; j++) lines.push("  - " + yamlStr(value[j]));
      continue;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      lines.push(key + ": " + value);
      continue;
    }
    lines.push(key + ": " + yamlStr(value));
  }
  lines.push("---");
  return lines.join("\n");
}

function safeName(title, used) {
  var base = String(title || "Untitled")
    .replace(/[\\/:*?"<>|#^[\]]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || "Untitled";
  var name = base;
  var n = 2;
  while (used.has(name.toLowerCase())) {
    name = base + " (" + n + ")";
    n += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function statLine(item) {
  return (
    "| Difficulty | Urgency | Impact | XP |\n" +
    "| --- | --- | --- | --- |\n" +
    "| " + item.difficulty + " | " + item.urgency + " | " + item.impact + " | " + (item.xp || 0) + " |"
  );
}

function questDoc(item, skillNames) {
  var body = [];
  body.push("# " + item.title);
  body.push("");
  if (item.description) {
    body.push(item.description);
    body.push("");
  }
  body.push(statLine(item));
  body.push("");
  if (skillNames.length) {
    body.push("Skills: " + skillNames.join(", "));
    body.push("");
  }
  if (item.completedAt) body.push("Completed: " + item.completedAt);
  return frontmatter([
    ["id", item.id],
    ["type", "quest"],
    ["title", item.title],
    ["xp", item.xp || 0],
    ["difficulty", item.difficulty],
    ["urgency", item.urgency],
    ["impact", item.impact],
    ["created", item.created],
    ["completed", item.completedAt],
    ["skills", skillNames],
    ["tags", ["quest-log", item.completedAt ? "quest-completed" : "quest"]],
  ]) + "\n\n" + body.join("\n") + "\n";
}

function habitDoc(item, skillNames) {
  var body = ["# " + item.title, ""];
  if (item.description) body.push(item.description, "");
  body.push(statLine(item), "");
  if (skillNames.length) body.push("Skills: " + skillNames.join(", "), "");
  return frontmatter([
    ["id", item.id],
    ["type", "habit"],
    ["title", item.title],
    ["xp", item.xp || 0],
    ["difficulty", item.difficulty],
    ["urgency", item.urgency],
    ["impact", item.impact],
    ["created", item.created],
    ["skills", skillNames],
    ["tags", ["quest-log", "habit"]],
  ]) + "\n\n" + body.join("\n") + "\n";
}

function skillDoc(skill) {
  var body = ["# " + skill.name, ""];
  if (skill.description) body.push(skill.description, "");
  body.push("XP: " + (skill.xp || 0));
  return frontmatter([
    ["id", skill.id],
    ["type", "skill"],
    ["title", skill.name],
    ["xp", skill.xp || 0],
    ["tags", ["quest-log", "skill"]],
  ]) + "\n\n" + body.join("\n") + "\n";
}

function profileDoc(settings, level) {
  var lines = [
    frontmatter([
      ["type", "quest-log-profile"],
      ["heroName", settings.heroName],
      ["level", level],
      ["currentXp", settings.currentXp || 0],
      ["coins", settings.coins || 0],
      ["questsCompleted", settings.questsCompleted || 0],
      ["tags", ["quest-log", "profile"]],
    ]),
    "",
    "# " + (settings.heroName || "Hero"),
    "",
    "Level " + level + " - " + (settings.currentXp || 0) + " XP - " + (settings.coins || 0) + " coins",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| Quests completed | " + (settings.questsCompleted || 0) + " |",
    "| Active quests | " + (settings.quests || []).length + " |",
    "| Habits | " + (settings.habits || []).length + " |",
    "| Skills | " + (settings.skills || []).length + " |",
    "",
  ];
  return lines.join("\n");
}

async function ensureFolder(app, folder) {
  var path = normalizePath(folder);
  if (!path) return;
  if (app.vault.getAbstractFileByPath && app.vault.getAbstractFileByPath(path)) return;
  if (typeof app.vault.createFolder === "function") {
    try {
      await app.vault.createFolder(path);
    } catch (e) {
      // folder already created by a concurrent write
    }
  }
}

async function writeNote(app, folder, filename, content) {
  var path = normalizePath(folder ? folder + "/" + filename + ".md" : filename + ".md");
  var existing = app.vault.getAbstractFileByPath ? app.vault.getAbstractFileByPath(path) : null;
  if (existing) {
    await app.vault.modify(existing, content);
  } else {
    await app.vault.create(path, content);
  }
  return path;
}

async function exportMarkdown(plugin) {
  var app = plugin.app;
  var settings = plugin.settings || {};
  var skillName = {};
  var skills = settings.skills || [];
  for (var i = 0; i < skills.length; i++) skillName[String(skills[i].id)] = skills[i].name;

  function namesFor(item) {
    var ids = Array.isArray(item.skillIds) ? item.skillIds : [];
    var out = [];
    for (var k = 0; k < ids.length; k++) out.push(skillName[String(ids[k])] || String(ids[k]));
    return out;
  }

  var folders = {
    quests: settings[FOLDER_KEYS.quests],
    habits: settings[FOLDER_KEYS.habits],
    skills: settings[FOLDER_KEYS.skills],
    completed: settings[FOLDER_KEYS.completed],
    profile: settings.userProfileFolder,
  };
  for (var key in folders) await ensureFolder(app, folders[key]);

  var written = [];
  var usedQuests = new Set();
  var quests = settings.quests || [];
  for (var q = 0; q < quests.length; q++) {
    var quest = quests[q];
    written.push(await writeNote(app, folders.quests, safeName(quest.title, usedQuests), questDoc(quest, namesFor(quest))));
  }

  var usedHabits = new Set();
  var habits = settings.habits || [];
  for (var h = 0; h < habits.length; h++) {
    var habit = habits[h];
    written.push(await writeNote(app, folders.habits, safeName(habit.title, usedHabits), habitDoc(habit, namesFor(habit))));
  }

  var usedSkills = new Set();
  for (var s = 0; s < skills.length; s++) {
    written.push(await writeNote(app, folders.skills, safeName(skills[s].name, usedSkills), skillDoc(skills[s])));
  }

  var usedCompleted = new Set();
  var completed = settings.completedQuests || [];
  for (var c = 0; c < completed.length; c++) {
    var done = completed[c];
    written.push(await writeNote(app, folders.completed, safeName(done.title, usedCompleted), questDoc(done, namesFor(done))));
  }

  var level = typeof plugin.getLevel === "function" ? plugin.getLevel() : 1;
  var profileName = settings.userProfileFileName || "User Profile";
  written.push(await writeNote(app, folders.profile, profileName, profileDoc(settings, level)));

  return { files: written.length, paths: written };
}

module.exports = { exportMarkdown, safeName, frontmatter, questDoc, habitDoc, skillDoc };
