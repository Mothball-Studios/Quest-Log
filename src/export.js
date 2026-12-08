/**
 * Markdown sidecar export.
 *
 * The plugin keeps its truth in data.json; this writes a human-readable mirror into
 * the vault so the log is greppable, linkable and backed up like any other note.
 * Export is explicit (Settings -> Export), never on every mutation.
 */

const { normalizePath } = require("obsidian");

const FOLDER_KEYS = {
  quests: "questsFolderPath",
  habits: "habitsFolderPath",
  skills: "skillsFolderPath",
  completed: "completedFolderPath",
};

/** Quote a YAML scalar unless it is unambiguously plain. */
function yamlStr(value) {
  const s = String(value == null ? "" : value);
  if (s === "") return '""';
  if (/^[A-Za-z0-9 _./-]+$/.test(s) && !/^(true|false|null|yes|no|on|off|\d)/i.test(s)) return s;
  return JSON.stringify(s);
}

/** YAML frontmatter from [key, value] pairs. */
function frontmatter(fields) {
  const lines = ["---"];
  for (const [key, value] of fields) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      lines.push(key + ":");
      for (const item of value) lines.push("  - " + yamlStr(item));
    } else if (typeof value === "number" || typeof value === "boolean") {
      lines.push(key + ": " + value);
    } else {
      lines.push(key + ": " + yamlStr(value));
    }
  }
  lines.push("---");
  return lines.join("\n");
}

/** A filename that is safe on every OS, unique within `used`. */
function safeName(title, used) {
  const base =
    String(title || "Untitled")
      .replace(/[\\/:*?"<>|#^[\]]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "Untitled";
  let name = base;
  let n = 2;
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
    `| ${item.difficulty} | ${item.urgency} | ${item.impact} | ${item.xp || 0} |`
  );
}

function bodyBlock(item, skillNames, { type, done }) {
  const body = ["# " + item.title, ""];
  if (item.description) body.push(item.description, "");
  body.push(statLine(item), "");
  if (skillNames.length) body.push("Skills: " + skillNames.join(", "), "");
  if (done) body.push("Completed: " + item.completedAt);
  return body;
}

/** A quest or a habit: same shape, different type tag. */
function itemDoc(item, skillNames, type) {
  const done = type === "quest" && Boolean(item.completedAt);
  return (
    frontmatter([
      ["id", item.id],
      ["type", type],
      ["title", item.title],
      ["xp", item.xp || 0],
      ["difficulty", item.difficulty],
      ["urgency", item.urgency],
      ["impact", item.impact],
      ["created", item.created],
      ["completed", type === "quest" ? item.completedAt : undefined],
      ["skills", skillNames],
      ["tags", ["quest-log", done ? "quest-completed" : type]],
    ]) +
    "\n\n" +
    bodyBlock(item, skillNames, { type, done }).join("\n") +
    "\n"
  );
}

function skillDoc(skill) {
  const body = ["# " + skill.name, ""];
  if (skill.description) body.push(skill.description, "");
  body.push("XP: " + (skill.xp || 0));
  return (
    frontmatter([
      ["id", skill.id],
      ["type", "skill"],
      ["title", skill.name],
      ["xp", skill.xp || 0],
      ["tags", ["quest-log", "skill"]],
    ]) +
    "\n\n" +
    body.join("\n") +
    "\n"
  );
}

function profileDoc(settings, level) {
  return [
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
    `Level ${level} - ${settings.currentXp || 0} XP - ${settings.coins || 0} coins`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Quests completed | ${settings.questsCompleted || 0} |`,
    `| Active quests | ${(settings.quests || []).length} |`,
    `| Habits | ${(settings.habits || []).length} |`,
    `| Skills | ${(settings.skills || []).length} |`,
    "",
  ].join("\n");
}

async function ensureFolder(app, folder) {
  const path = normalizePath(folder);
  if (!path) return;
  if (app.vault.getAbstractFileByPath && app.vault.getAbstractFileByPath(path)) return;
  if (typeof app.vault.createFolder !== "function") return;
  try {
    await app.vault.createFolder(path);
  } catch (_e) {
    // folder already created by a concurrent write
  }
}

async function writeNote(app, folder, filename, content) {
  const path = normalizePath(folder ? folder + "/" + filename + ".md" : filename + ".md");
  const existing = app.vault.getAbstractFileByPath ? app.vault.getAbstractFileByPath(path) : null;
  if (existing) await app.vault.modify(existing, content);
  else await app.vault.create(path, content);
  return path;
}

async function exportMarkdown(plugin) {
  const app = plugin.app;
  const settings = plugin.settings || {};
  const skills = settings.skills || [];
  const skillName = new Map(skills.map((s) => [String(s.id), s.name]));
  const namesFor = (item) =>
    (Array.isArray(item.skillIds) ? item.skillIds : []).map(
      (id) => skillName.get(String(id)) || String(id)
    );

  const folders = {
    quests: settings[FOLDER_KEYS.quests],
    habits: settings[FOLDER_KEYS.habits],
    skills: settings[FOLDER_KEYS.skills],
    completed: settings[FOLDER_KEYS.completed],
    profile: settings.userProfileFolder,
  };
  for (const key of Object.keys(folders)) await ensureFolder(app, folders[key]);

  const written = [];
  const writeAll = async (items, folder, type, field) => {
    const used = new Set();
    for (const item of items) {
      const stem = safeName(item[field], used);
      written.push(await writeNote(app, folder, stem, itemDoc(item, namesFor(item), type)));
    }
  };

  await writeAll(settings.quests || [], folders.quests, "quest", "title");
  await writeAll(settings.habits || [], folders.habits, "habit", "title");
  await writeAll(settings.completedQuests || [], folders.completed, "quest", "title");
  {
    const used = new Set();
    for (const skill of skills) {
      const stem = safeName(skill.name, used);
      written.push(await writeNote(app, folders.skills, stem, skillDoc(skill)));
    }
  }
  const level = typeof plugin.getLevel === "function" ? plugin.getLevel() : 1;
  const profileName = settings.userProfileFileName || "User Profile";
  written.push(await writeNote(app, folders.profile, profileName, profileDoc(settings, level)));

  return { files: written.length, paths: written };
}

module.exports = { exportMarkdown, safeName, frontmatter, itemDoc, questDoc: (i, s) => itemDoc(i, s, "quest"), skillDoc };
