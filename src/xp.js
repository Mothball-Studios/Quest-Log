/**
 * Quest Log — the XP numbers the UI shows, in one place.
 * No DOM, no Obsidian: safe to require from anywhere (and from tests).
 */

const profile = require("./profile");
const skills = require("./skills");

const DIFFICULTY_LABELS = ["Trivial", "Easy", "Medium", "Hard", "Legendary"];
const URGENCY_LABELS = ["Relaxed", "Soon", "Urgent", "Critical", "Immediate"];
const IMPACT_LABELS = ["Minor", "Notable", "Major", "Epic", "Legendary"];

/** Level names, five levels per band. */
const LEVEL_TITLES = [
  "Novice Adventurer", "Novice Adventurer", "Novice Adventurer", "Novice Adventurer",
  "Apprentice", "Apprentice", "Apprentice", "Apprentice", "Apprentice",
  "Journeyman", "Journeyman", "Journeyman", "Journeyman", "Journeyman",
  "Veteran", "Veteran", "Veteran", "Veteran", "Veteran",
  "Master", "Master", "Master", "Master", "Master",
  "Grandmaster", "Grandmaster", "Grandmaster", "Grandmaster", "Grandmaster",
  "Champion", "Champion", "Champion", "Champion", "Champion", "Champion", "Champion",
  "Champion", "Champion", "Champion",
  "Mythic", "Mythic", "Mythic", "Mythic", "Mythic", "Mythic", "Mythic", "Mythic", "Mythic", "Mythic",
  "Legendary",
];

function levelTitle(level) {
  return LEVEL_TITLES[Math.min(level, 50)] || "Legendary";
}

/**
 * Where total XP sits inside the current level's band.
 * The level is always derived from xp, never trusted from stored state: a stale
 * level pushes the bar past its band and shows the wrong "X / Y".
 */
function xpProgress(xp, difficulty = 10) {
  const level = profile.getLevel(xp, difficulty);
  const xpFromPrev = profile.getXpForLvl(level - 1, difficulty);
  const xpForNext = profile.getXpForLvl(level, difficulty);
  const xpNeeded = Math.max(0, xpForNext - xpFromPrev);
  const raw = (xp || 0) - xpFromPrev;
  const into = xpNeeded > 0 ? Math.min(xpNeeded, Math.max(0, raw)) : 0;
  // Continuous, not rounded: at high levels one percent is several thousand XP.
  const pct = xpNeeded > 0 ? Math.min(100, Math.max(0, (into / xpNeeded) * 100)) : 100;
  return { level, xpForNext, xpFromPrev, xpNeeded, into, pct };
}

/** Same band math on the skill curve. Heals a stale skill.level in place. */
function skillXpProgress(skill, difficulty = 10) {
  const xp = skill.xp || 0;
  const level = skills.getSkillLevel(xp, difficulty);
  if (skill.level !== level) skill.level = level;
  const xpForCurrent = skills.getSkillXpForLvl(level - 1, difficulty);
  const xpForNext = skills.getSkillXpForLvl(level, difficulty);
  const xpNeeded = Math.max(0, xpForNext - xpForCurrent);
  const progress = Math.min(xpNeeded, Math.max(0, xp - xpForCurrent));
  const pct = xpNeeded > 0 ? Math.min(100, Math.max(0, (progress / xpNeeded) * 100)) : 100;
  return { xp, level, xpForCurrent, xpForNext, xpNeeded, xpProgress: progress, pct };
}

module.exports = {
  DIFFICULTY_LABELS,
  URGENCY_LABELS,
  IMPACT_LABELS,
  levelTitle,
  xpProgress,
  skillXpProgress,
};
