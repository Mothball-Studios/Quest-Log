/**
 * Quest Log — skills: a parallel XP track with its own curve.
 * Owns the `skills` slice of data.json via storage. No UI.
 */

const { loadDomain, saveDomain } = require("./storage");
const { getXpMultiplier, makeCurve } = require("./curve");

const DOMAIN = "skills";
const SKILL_MAX_LEVEL = 100;

/** Skill track: half the hero's prices, 1.15x a level, capped at 100. */
const curve = makeCurve({
  name: "skill",
  triBase: 100,
  expansionBase: 12000,
  growth: 1600,
  rate: 1.15,
  threshold: 15,
  maxLevel: SKILL_MAX_LEVEL,
});

const getSkillXpForLvl = curve.xpForLvl;
const getSkillLevel = curve.levelFor;

async function listSkills(plugin) {
  const list = await loadDomain(plugin, DOMAIN);
  return Array.isArray(list) ? list : [];
}

async function saveSkills(plugin, list) {
  await saveDomain(plugin, DOMAIN, Array.isArray(list) ? list : []);
}

module.exports = {
  DOMAIN,
  SKILL_MAX_LEVEL,
  getXpMultiplier,
  getSkillXpForLvl,
  getSkillLevel,
  listSkills,
  saveSkills,
};
